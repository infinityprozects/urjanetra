from datetime import datetime, timezone
from unittest import TestCase

from app.chaos import Exercise, evaluate, preset_source


class ChaosTests(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.site = preset_source("education")
        cls.room = cls.site["rooms"][0]["id"]
        cls.lab = cls.site["rooms"][1]["id"]

    def exercise(self, kind, magnitude, start_hour=3, minute=30, **kw):
        stamp = int(datetime(2026,12,18,start_hour,minute,tzinfo=timezone.utc).timestamp())
        settings = dict(site=self.site,seed=42,start=stamp,lead_min=15,duration_min=60,
                        kind=kind,room_id=self.room,magnitude=magnitude,flexible=[],delay_min=60,allow_repair=True)
        return evaluate(Exercise(**{**settings,**kw}))

    def test_seed_and_repair_after_detection(self):
        result = self.exercise("left_on",3,start_hour=14,minute=30)
        self.assertEqual(result,self.exercise("left_on",3,start_hour=14,minute=30))
        changed = self.exercise("left_on",3,start_hour=14,minute=30,seed=43)
        self.assertNotEqual(result["frames"][0]["baseline"],changed["frames"][0]["baseline"])
        metrics=result["metrics"]
        self.assertGreater(metrics["stressed"]["energy_kwh"],metrics["optimized"]["energy_kwh"])
        self.assertEqual(result["evaluation"]["detection"]["latency_min"],15)
        self.assertEqual(result["actions"][0]["from"],result["event_start"]+900)
        first = next(f for f in result["frames"] if f["at"]==result["event_start"])
        self.assertEqual(first["stressed"],first["optimized"])
        self.assertGreater(first["stressed"],first["baseline"])
        no_repair=self.exercise("left_on",3,start_hour=14,minute=30,allow_repair=False)
        self.assertEqual(no_repair["metrics"]["stressed"],no_repair["metrics"]["optimized"])

    def test_failure_and_degradation(self):
        failure=self.exercise("failure",80)
        self.assertGreater(failure["metrics"]["stressed"]["lost_service_equivalent_min"],0)
        self.assertLess(failure["metrics"]["optimized"]["lost_service_equivalent_min"],failure["metrics"]["stressed"]["lost_service_equivalent_min"])
        self.assertGreater(failure["metrics"]["optimized"]["energy_kwh"],failure["metrics"]["stressed"]["energy_kwh"])
        degradation=self.exercise("degradation",100)
        self.assertGreater(degradation["metrics"]["stressed"]["energy_kwh"],degradation["metrics"]["baseline"]["energy_kwh"])
        self.assertLess(degradation["metrics"]["optimized"]["energy_kwh"],degradation["metrics"]["stressed"]["energy_kwh"])

    def test_exogenous_loads_protect_service(self):
        for kind, size in (("occupancy",3),("heatwave",50),("expansion",4)):
            with self.subTest(kind=kind):
                result=self.exercise(kind,size)
                self.assertGreater(result["metrics"]["stressed"]["energy_kwh"],result["metrics"]["baseline"]["energy_kwh"])
                self.assertEqual(result["metrics"]["optimized"],result["metrics"]["stressed"])
                self.assertEqual(result["actions"],[])

    def test_capacity_feasible_infeasible_and_workload_target(self):
        settings=dict(start_hour=11,minute=0,lead_min=0,duration_min=30,delay_min=90,flexible=[self.lab])
        feasible=self.exercise("capacity_loss",10,**settings)
        self.assertTrue(feasible["allocation"]["feasible"])
        self.assertTrue(feasible["actions"])
        self.assertEqual(feasible["metrics"]["optimized"]["limit_shortfall_kw"],0)
        self.assertAlmostEqual(feasible["metrics"]["optimized"]["energy_kwh"],feasible["metrics"]["stressed"]["energy_kwh"])
        failed=self.exercise("capacity_loss",0.1,**settings)
        self.assertFalse(failed["allocation"]["feasible"])
        self.assertGreater(failed["metrics"]["optimized"]["limit_shortfall_kw"],0)
        self.assertEqual(failed["actions"],[])
        target=self.exercise("workload_shift",100,**settings)
        self.assertTrue(target["allocation"]["feasible"])
        self.assertEqual(target["actions"],[])

    def test_capacity_relocation_preserves_activity_and_protected_room(self):
        from test_site_rationing import SiteRationingTests
        fixture=SiteRationingTests()
        fixture.setUp()
        source,destination,protected=fixture.ids
        result=evaluate(Exercise(site=fixture.site,seed=42,start=fixture.start,lead_min=0,duration_min=60,
                                kind="capacity_loss",magnitude=8,flexible=[source],delay_min=0,
                                destination=destination,headcount=3,seats=4))
        self.assertTrue(result["allocation"]["feasible"])
        self.assertEqual(result["actions"][0]["destination"],destination)
        self.assertEqual(result["allocation"]["work_minutes"],60)
        self.assertEqual(result["metrics"]["optimized"]["limit_shortfall_kw"],0)
        for frame in result["frames"]:
            room=next(r for r in frame["rooms"] if r["id"]==protected)
            self.assertEqual(room["stressed"],room["optimized"])

    def test_signed_in_source_captures_approved_schedule_without_private_ledgers(self):
        from unittest.mock import patch
        from app.account_runs import scenario_source
        from app.site_setup import ApprovedShift
        from test_site_rationing import SiteRationingTests
        fixture=SiteRationingTests()
        fixture.setUp()
        shift=ApprovedShift(id="a"*64,run_id=fixture.run["id"],room_id=fixture.ids[0],name="Workshop",
                            start=fixture.start,end=fixture.start+3600,delay=1800,active_kw=9,sector="industrial",scales=[1])
        fixture.site.approved_shifts.append(shift)
        with patch("app.account_runs._load_run",return_value=(fixture.run,fixture.site)):
            captured=scenario_source(None)
        self.assertEqual(len(captured["approved_shifts"]),1)
        self.assertNotIn("supply_allocations",captured)
        report=evaluate(Exercise(site=captured,seed=42,start=fixture.start,lead_min=0,duration_min=60,
                                 kind="occupancy",magnitude=1,room_id=fixture.ids[2],delay_min=0))
        first=next(r for r in report["frames"][0]["rooms"] if r["id"]==fixture.ids[0])
        self.assertLess(first["baseline"],1)
        self.assertGreater(report["evaluation"]["forecast"]["hours"],0)

    def test_tariff_and_budget_comparisons_preserve_work(self):
        settings=dict(start_hour=11,minute=0,lead_min=0,duration_min=30,delay_min=120,flexible=[self.lab])
        hike=self.exercise("tariff_hike",100,**settings)
        self.assertGreater(hike["metrics"]["stressed"]["cost_inr"],hike["metrics"]["baseline"]["cost_inr"])
        self.assertLess(hike["metrics"]["optimized"]["cost_inr"],hike["metrics"]["stressed"]["cost_inr"])
        self.assertAlmostEqual(hike["metrics"]["optimized"]["energy_kwh"],hike["metrics"]["stressed"]["energy_kwh"])
        budget=self.exercise("budget_cut",0,**settings)
        self.assertGreater(budget["metrics"]["optimized"]["budget_shortfall_inr"],0)
        self.assertEqual(budget["metrics"]["optimized"]["cost_inr"],budget["metrics"]["optimized"]["budget_shortfall_inr"])
        self.assertGreater(budget["evaluation"]["forecast"]["hours"],0)
        self.assertFalse(budget["evaluation"]["detection"]["physical"])
