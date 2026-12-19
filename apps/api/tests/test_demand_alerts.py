from unittest import TestCase
from app.demand_alerts import observed_windows, forecast_windows
from app.site_setup import DemandPolicy


class DemandAlertTests(TestCase):
    policy = DemandPolicy(limit_kw=10, consecutive=2)

    def observed(self, values):
        frames = [{"start": i * 300, "actual": [value / 2, value / 2]} for i, value in enumerate(values)]
        return observed_windows(frames, self.policy, len(values) * 300)

    def test_persistence_deduplication_recovery_and_recurrence(self):
        self.assertEqual(self.observed([11, 10, 12]), [])
        active, = self.observed([11, 10, 12, 13])
        self.assertEqual((active["status"], active["severity"]), ("Active", "High"))
        again, prior = self.observed([11, 10, 12, 13, 10, 11, 11])
        self.assertEqual((prior["status"], prior["id"]), ("Recovered", active["id"]))
        self.assertNotEqual(again["id"], prior["id"])
        self.assertEqual(again["severity"], "Warning")
        self.assertEqual(len(again["samples"]), 2)

    def test_forecast_groups_contiguous_hours_and_uses_site_total(self):
        hours = [{"starts_at": f"2026-12-18T{h:02}:00:00+00:00", "ends_at": f"2026-12-18T{h+1:02}:00:00+00:00",
                  "total_kw": kw} for h, kw in enumerate([10, 11, 13, 9, 12])]
        groups = forecast_windows(hours, self.policy)
        self.assertEqual([len(a["samples"]) for a in groups], [2, 1])
        self.assertEqual([a["peak_kw"] for a in groups], [13, 12])
        self.assertEqual([a["status"] for a in groups], ["Predicted", "Predicted"])
