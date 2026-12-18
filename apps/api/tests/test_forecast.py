import unittest
from datetime import datetime, timedelta, timezone

from app.forecast import HISTORY_HOURS, HOUR, TEST_HOURS, _meter_hour, fit_forecast, hour_start, predicted_breaches
from app.simulation import snapshot


class DemandForecastTests(unittest.TestCase):
    def test_hourly_observation_matches_dashboard_rollup(self):
        now = datetime(2026, 12, 18, 10, 42, tzinfo=timezone.utc)
        start = hour_start(now.timestamp()) - HOUR
        hour_iso = datetime.fromtimestamp(start, timezone.utc).isoformat()
        expected = next(hour["avg_kw"] for hour in snapshot("education", now)["history_today"]
                        if hour["start_ts"] == hour_iso)
        self.assertAlmostEqual(_meter_hour("education", start, ()), expected)
        self.assertEqual(datetime.fromtimestamp(start, timezone.utc).minute, 30)

    def test_forecast_is_24_hourly_points_and_held_out_errors_exclude_future_training(self):
        cutoff = hour_start(datetime(2026, 12, 18, 11, tzinfo=timezone.utc).timestamp())
        start = cutoff - HISTORY_HOURS * HOUR
        history = [(start + index * HOUR, 2.0 if index < HISTORY_HOURS - TEST_HOURS else 10.0)
                   for index in range(HISTORY_HOURS)]
        result = fit_forecast(history, cutoff + HOUR)
        evaluation = result["evaluation"]
        self.assertEqual(evaluation["test_hours"], 168)
        for method in ("model", "baseline"):
            self.assertEqual(evaluation[method], {"mae_kw": 8, "rmse_kw": 8, "wape_pct": 80})
        hours = result["hours"]
        self.assertEqual(len(hours), 24)
        self.assertEqual(datetime.fromisoformat(hours[0]["starts_at"]).timestamp(), cutoff + HOUR)
        self.assertEqual(datetime.fromisoformat(hours[-1]["ends_at"]) - datetime.fromisoformat(hours[0]["starts_at"]), timedelta(hours=24))
        self.assertEqual(result["peak"]["predicted_kw"], 2)
        self.assertEqual(hours[0]["baseline_kw"], 10)

    def test_limit_alert_groups_contiguous_hours_and_ignores_equality(self):
        rows = [{"starts_at": str(i), "ends_at": str(i + 1), "predicted_kw": value}
                for i, value in enumerate([11, 13, 10, 14, 9])]
        alerts = predicted_breaches(rows, 10)
        self.assertEqual([(item["starts_at"], item["ends_at"], item["peak_kw"]) for item in alerts],
                         [("0", "2", 13), ("3", "4", 14)])
        self.assertEqual(predicted_breaches(rows, 14), [])
