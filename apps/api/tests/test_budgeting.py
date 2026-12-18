from datetime import datetime
import unittest

from app.billing import BillInputs, Charge, IST, Tariff, bill_inputs, month_bounds
from app.budgeting import monthly_bill, plan_monthly_budget
from app.simulation import snapshot


class ReverseBudgetTests(unittest.TestCase):
    def setUp(self):
        stamp = int(datetime(2026, 12, 18, 20, tzinfo=IST).timestamp())
        start, end = month_bounds(stamp)
        self.inputs = BillInputs(start, end, stamp, Charge(500, 400000), Charge(250, 200000))
        self.tariff = Tariff()

    def test_relocation_and_tariff_shift_meet_target(self):
        plan = plan_monthly_budget(self.inputs, self.tariff, 618500)
        self.assertTrue(plan["feasible"])
        self.assertEqual(plan["workdays"], 9)
        self.assertEqual(plan["baseline_cost_inr"], 6270)
        self.assertEqual(plan["proposed_cost_inr"], 6181.80)
        self.assertEqual([item["change"] for item in plan["schedule"]], ["move", "shift", "none"])
        self.assertEqual(plan["schedule"][1]["proposed"]["start_min"], 45)
        self.assertAlmostEqual(plan["baseline_kwh"] - plan["proposed_kwh"], 9)
        for item in plan["schedule"]:
            self.assertLessEqual(item["proposed"]["end_min"], item["proposed"]["deadline_min"])
            self.assertGreaterEqual(item["proposed"]["room_capacity"], item["baseline"]["people"])

    def test_tariff_only_shift_preserves_energy_and_saves_money(self):
        plan = plan_monthly_budget(self.inputs, self.tariff, 624000)
        self.assertTrue(plan["feasible"])
        self.assertEqual([item["change"] for item in plan["schedule"]], ["none", "shift", "none"])
        self.assertEqual(plan["baseline_kwh"], plan["proposed_kwh"])
        self.assertEqual(plan["savings_inr"], 32.4)

    def test_above_baseline_requires_no_change(self):
        plan = plan_monthly_budget(self.inputs, self.tariff, 630000)
        self.assertTrue(plan["feasible"])
        self.assertTrue(all(item["change"] == "none" for item in plan["schedule"]))
        self.assertEqual(plan["proposed_cost_inr"], plan["baseline_cost_inr"])

    def test_explains_minimum_and_shortfall_in_both_infeasible_cases(self):
        low = plan_monthly_budget(self.inputs, self.tariff, 390000)
        marginal = plan_monthly_budget(self.inputs, self.tariff, 610000)
        exact = plan_monthly_budget(self.inputs, self.tariff, 616560)
        self.assertTrue(exact["feasible"])
        self.assertFalse(low["feasible"])
        self.assertFalse(marginal["feasible"])
        self.assertIn("already incurred", low["reason"])
        self.assertIn("remaining required activities", marginal["reason"])
        self.assertEqual(low["minimum_cost_inr"], 6165.60)
        self.assertEqual(low["proposed_cost_inr"], low["minimum_cost_inr"])

    def test_bill_and_budget_reconcile_under_edited_tariff(self):
        stamp = int(datetime(2026, 12, 1, 6, 10, tzinfo=IST).timestamp())
        tariff = Tariff(regular_paise=925, reduced_paise=450, reduced_start_min=1320, reduced_end_min=360)
        self.assertEqual(tariff.rate_paise(30), 450)
        self.assertEqual(tariff.rate_paise(360), 925)
        inputs = bill_inputs("education", stamp, tariff, ())
        self.assertAlmostEqual(inputs.month_to_date.kwh, snapshot("education", datetime.fromtimestamp(stamp, IST))["totals"]["energy_today_kwh"])
        bill = monthly_bill(inputs, tariff)
        budget = plan_monthly_budget(inputs, tariff, 10000000)
        self.assertEqual(bill["month_end"]["cost_inr"], budget["baseline_cost_inr"])
        self.assertAlmostEqual(bill["month_end"]["kwh"], budget["baseline_kwh"])
        self.assertAlmostEqual(bill["month_end"]["cost_inr"], sum(bill[key]["cost_inr"] for key in ("month_to_date", "forecast_meter", "planned_activities")))
        old_bill = monthly_bill(bill_inputs("education", stamp, Tariff(), ()), Tariff())
        self.assertNotEqual(old_bill["month_end"]["cost_inr"], bill["month_end"]["cost_inr"])
