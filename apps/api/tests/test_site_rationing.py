from datetime import datetime, timezone
from unittest import TestCase
from unittest.mock import patch
from uuid import UUID

from fastapi import HTTPException

from app.account_runs import site_supply_plan, read_supply_plans
from app.simulation import INTERVAL_SECONDS, snapshot
from app.site_rationing import SupplyRequest, plan_supply
from app.site_setup import ApprovedShift, SupplyAllocation, Site, configured_rooms


class SiteRationingTests(TestCase):
    def setUp(self):
        self.ids = [str(UUID(int=n)) for n in range(1, 4)]
        self.site = Site(name="Mill", sector="industrial", location="Pune", rooms=[
            dict(id=key, name=name, operating_windows=[window], equipment=[
                dict(name="Lathe", standby_kw=0.2, additional_kw=kw)])
            for key, name, window, kw in zip(self.ids, ("Workshop", "Annex", "Critical"),
                                              (("08:00", "09:00"), ("14:00", "15:00"), ("08:00", "09:00")),
                                              (9, 2, 4))])
        self.start = int(datetime(2026, 12, 18, 2, 30, tzinfo=timezone.utc).timestamp())
        self.rule = dict(people=3, max_delay_min=0, destinations=[self.ids[1]])
        self.inputs = dict(start=self.start, duration_min=60, capacity_kw=8,
                           flexible={self.ids[0]: self.rule}, seats={self.ids[1]: 4})
        self.run = dict(id=str(UUID(int=10)), revision=1, config=self.site.model_dump(mode="json"),
                        events=[], virtual_ts="2026-12-18T01:00:00+00:00")

    def plan(self, **kw):
        return plan_supply(self.site, SupplyRequest(**{**self.inputs, **kw}), (), ())

    def test_constraints_and_protected_demand(self):
        p = self.plan()
        self.assertTrue(p["feasible"])
        self.assertEqual(p["schedule"][0]["destination"], self.ids[1])
        self.assertEqual(p["work_minutes"], 60)
        self.assertLess(p["proposed"]["peak_kw"], 8)
        self.assertEqual(p["baseline_rooms"][self.ids[2]], p["proposed_rooms"][self.ids[2]])
        self.assertGreater(self.plan(capacity_kw=0)["shortfall_kw"], 0)
        self.assertFalse(self.plan(seats={self.ids[1]: 2})["feasible"])
        self.site.rooms[1].equipment[0].name = "Fan"
        self.assertFalse(self.plan()["feasible"])
        self.site.rooms[1].equipment[0].name = "Lathe"
        self.site.rooms[1].operating_windows = [("08:00", "09:00")]
        self.assertFalse(self.plan()["feasible"])

    def test_deferral_and_service_deadline(self):
        no_move = dict(people=3, max_delay_min=60, destinations=[])
        p = self.plan(flexible={self.ids[0]: no_move})
        self.assertTrue(p["feasible"])
        self.assertEqual(p["schedule"][0]["delay"], 3600)
        no_move["max_delay_min"] = 55
        self.assertFalse(self.plan(flexible={self.ids[0]: no_move})["feasible"])

    def test_priority_and_exclusive_destination(self):
        # Both jobs require the same annex. Only one can use it during the cut.
        # The lower-priority job can wait until normal supply returns.
        source, annex, other = self.ids
        self.site.rooms[2].equipment[0].additional_kw = 9
        rules = {key: dict(self.rule, priority=priority, max_delay_min=60)
                 for key, priority in [(source, 5), (other, 1)]}
        p = self.plan(capacity_kw=4, flexible=rules)
        self.assertTrue(p["feasible"])
        moves = {m["source"]: m for m in p["schedule"]}
        self.assertEqual((moves[other]["destination"], moves[other]["delay"]), (annex, 0))
        self.assertEqual(moves[source]["delay"], 3600)
        self.assertEqual(p["work_minutes"], 120)
        for rule in rules.values():
            rule["max_delay_min"] = 0
        failed = self.plan(capacity_kw=4, flexible=rules)
        self.assertFalse(failed["feasible"])
        self.assertGreater(failed["minimum_service_kw"], 4)
        self.assertTrue(self.plan(capacity_kw=failed["minimum_service_kw"], flexible=rules)["feasible"])

    def test_atomic_approval_matches_every_meter_interval_and_rejects_stale(self):
        request = SupplyRequest(**self.inputs)
        with patch("app.account_runs._load_run", return_value=(self.run, self.site)), patch("app.account_runs.save_approvals") as save:
            p = site_supply_plan(request, None)
            request.proposal_id = p["proposal_id"]
            site_supply_plan(request, None)
            entries = save.call_args.args[2]
            self.assertEqual(len(entries), 1)
            shifts = tuple(map(ApprovedShift.model_validate, entries))
            for i in range(12):
                instant = datetime.fromtimestamp(self.start + i * INTERVAL_SECONDS, timezone.utc)
                view = snapshot(self.site.sector, instant, site=(self.site.name, configured_rooms(self.site)), shifts=shifts)
                for room in view["rooms"]:
                    self.assertAlmostEqual(room["power_kw"], p["proposed_rooms"][room["id"]][i])
            self.run["revision"] += 1
            with self.assertRaises(HTTPException) as error:
                site_supply_plan(request, None)
            self.assertEqual(error.exception.status_code, 409)
            save.assert_called_once()
            self.site.supply_allocations.append(SupplyAllocation.model_validate(save.call_args.args[-1]))
            approved = read_supply_plans(None, request.proposal_id)["plan"]
            for key in self.ids:
                for i in range(12):
                    self.assertAlmostEqual(approved["proposed_rooms"][key][i], p["proposed_rooms"][key][i])
                    self.assertAlmostEqual(approved["baseline_rooms"][key][i], p["baseline_rooms"][key][i])
            self.assertNotEqual(approved["baseline_rooms"][self.ids[0]], approved["proposed_rooms"][self.ids[0]])
            self.assertEqual(approved["baseline_rooms"][self.ids[2]], approved["proposed_rooms"][self.ids[2]])
            self.assertGreater(approved["capacity_kw"] - approved["proposed"]["peak_kw"], 0)
            self.assertTrue(read_supply_plans(None)["allocations"][0]["has_comparison"])
