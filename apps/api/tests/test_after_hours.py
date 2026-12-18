import unittest
from datetime import datetime, timezone

from app.alerts import after_hours_alerts
from app.corrections import compare_correction
from app.investigations import investigate_after_hours
from app.simulation import INTERVAL_SECONDS, PRESETS, LoadEvent, room_reading, snapshot


class AfterHoursTests(unittest.TestCase):
    def setUp(self):
        self.room = PRESETS["education"][1][0]
        self.start = datetime(2026, 12, 18, 12, 30, tzinfo=timezone.utc)
        self.start_s = int(self.start.timestamp())
        self.tick = self.start_s // INTERVAL_SECONDS
        self.event = LoadEvent(self.room.id, self.start_s, self.start_s + 1800, 4)

    def readings(self, intervals, events=(), shift=0):
        return [
            room_reading("education", self.room, self.tick + step + shift, events)
            for step in intervals
        ]

    def test_synthetic_meter_excess_triggers_only_after_three_closed_intervals(self):
        samples = self.readings(range(3), (self.event,))
        self.assertEqual(list(after_hours_alerts(samples[:2])), [])
        alert, = after_hours_alerts(samples)
        self.assertEqual(alert["room_id"], self.room.id)
        self.assertEqual(alert["duration_min"], 15)
        self.assertAlmostEqual(alert["observed_avg_kw"], sum(point.power_kw for point in samples) / 3)
        self.assertGreater(alert["observed_avg_kw"], alert["threshold_kw"])
        extended, = after_hours_alerts(self.readings(range(6), (self.event,)))
        self.assertEqual(extended["id"], alert["id"])

    def test_no_false_alert_from_standby_scheduled_load_or_missing_interval(self):
        self.assertEqual(list(after_hours_alerts(self.readings(range(6)))), [])
        self.assertEqual(list(after_hours_alerts(self.readings(range(6), shift=-48))), [])
        gap = self.readings([0, 1, 3], (self.event,))
        self.assertEqual(list(after_hours_alerts(gap)), [])

    def test_injected_power_changes_only_target_in_branch(self):
        original = snapshot("education", self.start)
        affected = snapshot("education", self.start, (self.event,))
        self.assertGreater(affected["rooms"][0]["power_kw"], original["rooms"][0]["power_kw"])
        self.assertEqual(original["rooms"][1:], affected["rooms"][1:])
        self.assertEqual(snapshot("education", self.start), original)

    def test_investigation_keeps_detection_evidence_and_reconciles_preview(self):
        samples = self.readings(range(6), (self.event,))
        alert, = after_hours_alerts(samples)
        self.assertEqual(len(alert["readings"]), 3)
        self.assertEqual([point["power_kw"] for point in alert["readings"]], [sample.power_kw for sample in samples[:3]])
        self.assertTrue(all(not point["scheduled"] for point in alert["readings"]))

        preview = investigate_after_hours(alert, rate_inr_per_kwh=8)["preview"]
        self.assertAlmostEqual(preview["observed_kwh"], sum(sample.power_kw for sample in samples[:3]) / 12)
        self.assertAlmostEqual(preview["projected_kwh"], alert["threshold_kw"] / 4)
        self.assertAlmostEqual(preview["estimated_avoided_kwh"], preview["observed_kwh"] - preview["projected_kwh"])
        self.assertAlmostEqual(preview["estimated_avoided_inr"], preview["estimated_avoided_kwh"] * 8)
        self.assertLess(preview["projected_peak_kw"], preview["observed_peak_kw"])

    def test_second_excursion_keeps_first_alert_available(self):
        later = LoadEvent(self.room.id, self.start_s + 3600, self.start_s + 5400, 4)
        first, second = after_hours_alerts(self.readings(range(18), (self.event, later)))
        self.assertNotEqual(first["id"], second["id"])
        self.assertLess(first["detected_ts"], second["detected_ts"])

    def test_corrected_replay_preserves_original_readings_and_standby(self):
        comparison = compare_correction("education", self.event, self.start_s, self.start_s + 900, 8)
        baseline = self.readings(range(3), (self.event,))
        standby = self.readings(range(3))
        self.assertEqual([point["original_kw"] for point in comparison["readings"]], [r.power_kw for r in baseline])
        self.assertEqual([point["corrected_kw"] for point in comparison["readings"]], [r.power_kw for r in standby])
        self.assertTrue(all(r.power_kw > 0 for r in standby))
        self.assertEqual(comparison["original"]["above_threshold_minutes"], 15)
        self.assertEqual(comparison["corrected"]["above_threshold_minutes"], 0)
        self.assertAlmostEqual(comparison["avoided_inr"], comparison["avoided_kwh"] * 8)
