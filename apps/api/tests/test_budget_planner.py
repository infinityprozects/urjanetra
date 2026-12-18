from unittest import TestCase
from unittest.mock import patch
from uuid import UUID

from fastapi import HTTPException

from app.account_runs import BudgetPlanRequest, budget_plan
from app.site_setup import Site


class BudgetPlannerTests(TestCase):
    def setUp(self):
        self.rooms = [UUID(int=i) for i in (1, 2, 3)]
        self.site = Site(name="Plant", location="Pune", sector="industrial", rooms=[
            dict(id=room, name=str(room), operating_windows=[["08:00", "10:00"]],
                 equipment=[dict(name="Motor", standby_kw=0.3, additional_kw=8)])
            for room in self.rooms
        ], tariff=dict(regular_paise=900, reduced_paise=200, reduced_start_min=600,
                       reduced_end_min=720, reduced_enabled=True))
        self.run = dict(id=str(UUID(int=10)), revision=1, virtual_ts="2026-12-18T00:00:00+00:00",
                        events=[], config=self.site.model_dump(mode="json"))
        self.limits = dict.fromkeys(self.rooms[:2], 1800000000)
        loader = patch("app.account_runs._load_run", return_value=(self.run, self.site))
        loader.start()
        self.addCleanup(loader.stop)

    def preview(self, target, limits=None, proposal_id=None):
        return budget_plan(BudgetPlanRequest(budget_paise=target, deadlines=limits or self.limits,
                                             proposal_id=proposal_id), None)

    def test_flexibility_shortfall_and_atomic_approval(self):
        low = self.preview(0)
        self.assertEqual({c["room_id"] for c in low["changes"]}, set(map(str, self.rooms[:2])))
        self.assertEqual(low["projected_inr"], low["shortfall_inr"])
        target = round(low["projected_inr"] * 100)
        for key, deadline in self.limits.items():
            self.assertGreater(self.preview(target, {key: deadline})["shortfall_inr"], 0)
        achievable = self.preview(target)
        self.assertEqual(achievable["shortfall_inr"], 0)
        with patch("app.account_runs.save_approvals") as save:
            self.preview(target, proposal_id=achievable["proposal_id"])
            self.assertEqual(len(save.call_args.args[2]), 2)
            save.assert_called_once()
            self.run["revision"] += 1
            with self.assertRaises(HTTPException) as stale:
                self.preview(target, proposal_id=achievable["proposal_id"])
            self.assertEqual(stale.exception.status_code, 409)
            save.assert_called_once()

    def test_small_target_prefers_five_minutes_over_largest_saving(self):
        baseline = self.preview(1000000000)
        target = round(baseline["before_inr"] * 100) - 1
        result = self.preview(target)
        self.assertEqual(result["shortfall_inr"], 0)
        self.assertEqual(result["total_delay_minutes"], 5)
        self.assertEqual(len(result["changes"]), 1)
        self.assertGreater(self.preview(0)["total_delay_minutes"], 5)

    def test_two_windows_of_one_room_can_both_move(self):
        from app.budget_search import room_choices
        from app.billing import Tariff
        from app.simulation import Room
        from datetime import datetime
        cutoff = int(datetime.fromisoformat(self.run["virtual_ts"]).timestamp())
        room = Room("r", "Pump", .1, 8, ((8,9),(10,11)))
        options = room_choices(room, "industrial", cutoff, cutoff+86400, cutoff+86400,
                               Tariff(900,100,690,900,True), (), [])
        best = max(options.values(), key=lambda p:p.saving)
        self.assertEqual(len(best.moves), 2)
        a,b = best.moves
        self.assertLessEqual(a.end+a.delay,b.start+b.delay)

    def test_search_matches_exhaustive_combinations_at_every_paise(self):
        from itertools import product
        from app.budget_search import Plan, choose_plan
        rooms = [{0: Plan(), 5: Plan(3.4), 10: Plan(15.9)}, {0: Plan(), 5: Plan(9.2), 15: Plan(20.6)}]
        cost = lambda saving: 100 + round(.45 - saving)
        for target in range(55, 105):
            expected = min((max(0,cost(a.saving+b.saving)-target),i+j,-(a.saving+b.saving))
                           for (i,a),(j,b) in product(*[r.items() for r in rooms]))
            self.assertAlmostEqual(choose_plan(rooms,cost,target).saving,-expected[2])

    def test_already_affordable_and_expired_deadlines_leave_schedule_alone(self):
        for plan in (self.preview(1000000000), self.preview(0, dict.fromkeys(self.rooms, 1))):
            self.assertEqual(plan["changes"], [])
            self.assertIsNone(plan["proposal_id"])
            self.assertEqual(plan["before_inr"], plan["projected_inr"])
