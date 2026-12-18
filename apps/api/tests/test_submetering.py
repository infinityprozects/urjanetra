from datetime import datetime, timezone
import unittest

from app.simulation import LoadEvent, snapshot
from app.submetering import analyze_campus


class CampusSubmeteringTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 18, 17, 30, tzinfo=timezone.utc)
        cutoff = int(self.now.timestamp())
        self.event = LoadEvent("classroom", cutoff - 1800, cutoff, 4)

    def test_groups_and_unknown_reconcile_to_aggregate_meter(self):
        response = analyze_campus(self.now, (self.event,))
        self.assertAlmostEqual(sum(item["estimated_kw"] for item in response["groups"]), response["aggregate_kw"])
        self.assertTrue(all(item["estimated_kw"] >= 0 for item in response["groups"]))
        start = datetime.fromisoformat(response["starts_at"])
        self.assertAlmostEqual(response["aggregate_kw"], snapshot("education", start, (self.event,))["totals"]["power_kw"])
        self.assertEqual(response["ends_at"], self.now.isoformat())

    def test_unfamiliar_load_increases_unknown_without_changing_normal(self):
        ordinary = analyze_campus(self.now, ())
        changed = analyze_campus(self.now, (self.event,))
        self.assertGreater(changed["groups"][-1]["estimated_kw"], 3.5)
        self.assertLess(ordinary["groups"][-1]["estimated_kw"], 0.2)
        self.assertEqual(changed["fingerprint"]["above_normal_minutes"], 30)
        self.assertEqual(ordinary["fingerprint"]["above_normal_minutes"], 0)
        self.assertEqual(changed["fingerprint"]["normal_avg_kw"], ordinary["fingerprint"]["normal_avg_kw"])
        self.assertEqual(len(changed["fingerprint"]["intervals"]), 12)
        self.assertEqual(changed["holdout_samples"], 2016)
        self.assertTrue(all(0 <= group["held_out_mae_kw"] < 1 for group in changed["groups"]))
