import unittest

from app.rationing import plan_supply_cut


class SupplyCutTests(unittest.TestCase):
    def test_four_kw_relocates_workshop_and_obeys_room_and_power_limits(self):
        plan = plan_supply_cut(4000)
        self.assertTrue(plan["feasible"])
        self.assertEqual(plan["baseline"][0]["room_id"], "lab")
        self.assertEqual(plan["proposed"][0]["room_id"], "classroom")
        self.assertEqual(plan["completed_during_cut"], 3)
        for slot in plan["proposed_slots_kw"]:
            self.assertLessEqual(slot, plan["capacity_kw"])
            self.assertGreaterEqual(slot, plan["protected_kw"])
        for activity in plan["proposed"]:
            self.assertGreaterEqual(activity["room_capacity"], activity["people"])
            self.assertLessEqual(activity["end_min"], activity["deadline_min"])

    def test_lower_limit_defers_only_flexible_editing(self):
        plan = plan_supply_cut(3800)
        self.assertTrue(plan["feasible"])
        self.assertEqual(plan["completed_during_cut"], 2)
        self.assertEqual(plan["proposed"][1]["room_id"], "lab")
        self.assertEqual(plan["proposed"][1]["start_min"], plan["restoration_min"])
        self.assertEqual(plan["proposed"][2], plan["baseline"][2])

    def test_infeasibility_distinguishes_essential_and_service_shortfalls(self):
        essential = plan_supply_cut(800)
        self.assertFalse(essential["feasible"])
        self.assertAlmostEqual(essential["essential_shortfall_kw"], 0.3)
        service = plan_supply_cut(3500)
        self.assertFalse(service["feasible"])
        self.assertEqual(service["essential_shortfall_kw"], 0)
        self.assertAlmostEqual(service["minimum_service_peak_kw"], 3.75)
