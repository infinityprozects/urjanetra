from datetime import datetime, timezone
from unittest import TestCase

from app.billing import Tariff
from app.room_forecast import room_forecast
from app.schedule_preview import find_schedule, schedule_preview
from app.simulation import Room


class SchedulePreviewTests(TestCase):
    def setUp(self):
        self.rooms = tuple(Room(k, k, 1, 8, ((8, 9),)) for k in ("A", "B"))
        # Next full IST hour is midnight, so the 08:00 block is inside the horizon.
        self.now = datetime(2026, 12, 17, 18, 20, tzinfo=timezone.utc)
        self.tariff = Tariff(900, 200, 9 * 60 + 15, 10 * 60 + 15)

    def preview(self, delay=2, objective="peak"):
        forecast = room_forecast("Site", "commercial", self.rooms, self.now)
        return schedule_preview(forecast, "commercial", self.rooms, self.rooms[0], delay, objective, self.tariff)

    def test_quarter_hour_tariff_and_matched_site_totals(self):
        plan = self.preview(objective="cost")
        self.assertEqual(plan["change"]["delay_minutes"], 75)
        base, proposed = plan["baseline"], plan["proposed"]
        self.assertLess(proposed["cost_inr"], base["cost_inr"])
        self.assertLess(proposed["peak_kw"], base["peak_kw"])
        self.assertAlmostEqual(base["energy_kwh"], proposed["energy_kwh"])
        hours, delta = plan["forecast"]["hours"], plan["hourly_delta_kw"]
        self.assertAlmostEqual(base["energy_kwh"], sum(h["total_kw"] for h in hours))
        self.assertAlmostEqual(proposed["peak_kw"], max(h["total_kw"] + d for h, d in zip(hours, delta)))
        self.assertTrue(all(h["rooms_kw"]["A"] + d > 0 for h, d in zip(hours, delta)))

    def test_no_shift_is_valid_and_standby_is_preserved(self):
        plan = self.preview(delay=0)
        self.assertIsNone(plan["change"])
        self.assertEqual(plan["baseline"], plan["proposed"])
        self.rooms = (Room("standby", "standby", 2, 0, ()),)
        self.assertIsNone(self.preview()["change"])

    def test_partial_window_crossing_horizon_cannot_be_moved(self):
        self.rooms = (Room("A", "A", 1, 8, ((0, 24),)),)
        self.assertIsNone(self.preview()["change"])

    def test_find_plan_selects_feasible_room_with_shortest_delay(self):
        rooms = (Room("fixed", "Fixed", 3, 0, ()), *self.rooms)
        forecast = room_forecast("Site", "commercial", rooms, self.now)
        baseline = find_schedule(forecast, "commercial", rooms, 0, "peak", self.tariff)
        best = find_schedule(forecast, "commercial", rooms, 2, "peak", self.tariff)
        target = (baseline["baseline"]["peak_kw"] + best["proposed"]["peak_kw"]) / 2
        plan = find_schedule(forecast, "commercial", rooms, 2, "peak", self.tariff, target_peak_kw=target)
        self.assertEqual(plan["rooms_considered"], 3)
        self.assertIn(plan["room_id"], {"A", "B"})
        self.assertLessEqual(plan["proposed"]["peak_kw"], target)
        self.assertLessEqual(plan["change"]["delay_minutes"], best["change"]["delay_minutes"])
        self.assertAlmostEqual(plan["baseline"]["energy_kwh"], plan["proposed"]["energy_kwh"])
        for hour in forecast["hours"]:
            self.assertGreater(hour["rooms_kw"]["fixed"], 0)
        chosen = next(room for room in rooms if room.id == plan["room_id"])
        self.assertEqual(plan["change"], schedule_preview(
            forecast, "commercial", rooms, chosen, 2, "peak", self.tariff, target_peak_kw=target
        )["change"])

    def test_find_plan_preserves_valid_schedule_or_reports_best_effort(self):
        forecast = room_forecast("Site", "commercial", self.rooms, self.now)
        already_met = find_schedule(forecast, "commercial", self.rooms, 2, "peak", self.tariff, target_peak_kw=100)
        self.assertIsNone(already_met["change"])
        shortfall = find_schedule(forecast, "commercial", self.rooms, 2, "peak", self.tariff, target_peak_kw=0)
        self.assertGreater(shortfall["proposed"]["peak_kw"], 0)
        self.assertLess(shortfall["proposed"]["peak_kw"], shortfall["baseline"]["peak_kw"])
