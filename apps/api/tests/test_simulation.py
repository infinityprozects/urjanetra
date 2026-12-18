import unittest
from datetime import datetime, timedelta, timezone

from app.simulation import PRESETS, snapshot


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 18, 5, 0, tzinfo=timezone.utc)

    def test_sector_readings_are_deterministic_and_totals_reconcile(self):
        for sector in PRESETS:
            with self.subTest(sector=sector):
                reading = snapshot(sector, self.now)
                self.assertEqual(reading, snapshot(sector, self.now))
                self.assertEqual(reading["source"], "synthetic")
                totals = reading["totals"]
                for key in ("power_kw", "energy_today_kwh"):
                    self.assertAlmostEqual(totals[key], sum(room[key] for room in reading["rooms"]))
                self.assertGreaterEqual(totals["peak_today_kw"], totals["power_kw"])
                self.assertAlmostEqual(totals["cost_today_inr"], totals["energy_today_kwh"] * reading["rate_inr_per_kwh"])

    def test_elapsed_energy_integrates_power_inside_interval(self):
        first = snapshot("education", self.now)["totals"]
        later = snapshot("education", self.now + timedelta(minutes=2))["totals"]
        self.assertAlmostEqual(later["energy_today_kwh"] - first["energy_today_kwh"], first["power_kw"] / 30)

    def test_energy_resets_at_india_midnight(self):
        midnight = datetime(2026, 12, 18, 18, 30, tzinfo=timezone.utc)
        self.assertEqual(snapshot("industrial", midnight)["totals"]["energy_today_kwh"], 0)
        self.assertEqual(snapshot("industrial", midnight)["history_today"], [])
        self.assertGreater(snapshot("industrial", midnight - timedelta(seconds=1))["totals"]["energy_today_kwh"], 0)

    def test_hourly_history_reconciles_including_partial_interval(self):
        now = self.now + timedelta(minutes=2)
        for sector in PRESETS:
            with self.subTest(sector=sector):
                reading = snapshot(sector, now)
                history = reading["history_today"]
                self.assertEqual(history[-1]["duration_s"], 32 * 60)
                self.assertTrue(all(hour["duration_s"] == 3600 for hour in history[:-1]))
                self.assertAlmostEqual(sum(hour["energy_kwh"] for hour in history), reading["totals"]["energy_today_kwh"])
                for hour in history:
                    self.assertAlmostEqual(hour["avg_kw"] * hour["duration_s"] / 3600, hour["energy_kwh"])
