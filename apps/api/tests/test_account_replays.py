from datetime import datetime, timezone
from unittest import TestCase

from app.account_runs import _comparison, _view
from app.site_setup import Site


ROOM = "55f90064-b8a5-4cd8-b799-42979cc01202"
EVENT = "1a21a283-1b5f-4269-a913-61eab2054df2"


class AccountReplayTests(TestCase):
    def setUp(self):
        self.site = Site.model_validate({
            "name": "Test site", "location": "Pune", "sector": "education",
            "rooms": [{"id": ROOM, "name": "Office", "operating_windows": [],
                       "equipment": [{"name": "Standby", "standby_kw": 1, "additional_kw": 0}]}],
            "tariff": {"regular_paise": 900, "reduced_paise": 400,
                       "reduced_start_min": 1425, "reduced_end_min": 0, "reduced_enabled": True},
        })
        self.run = {
            "id": "site-run", "revision": 1, "speed": 1, "running": False,
            "virtual_ts": datetime(2026, 12, 18, 18, 35, tzinfo=timezone.utc).isoformat(),
            "events": [{
                "id": EVENT, "room_id": ROOM, "starts_at": "2026-12-18T18:20:00Z",
                "ends_at": "2026-12-18T18:50:00Z", "extra_kw": 3.07,
                "meter_context": {"sector": "education", "rate": 8, "room": {
                    "id": ROOM, "name": "Office", "base_kw": 1.0, "active_kw": 0.0, "windows": [],
                }},
            }],
        }

    def test_saved_tariff_prices_each_matched_interval_across_india_midnight(self):
        alert, = _view(self.run, self.site)["alerts"]
        comparison = _comparison(self.run, self.site, EVENT)
        readings = comparison["readings"]
        self.assertEqual([reading["rate_inr_per_kwh"] for reading in readings], [4, 4, 9])
        self.assertEqual([reading["original_kw"] for reading in readings],
                         [reading["power_kw"] for reading in alert["readings"]])
        self.assertGreater(min(reading["corrected_kw"] for reading in readings), 0)
        self.assertAlmostEqual(comparison["avoided_kwh"], sum(
            (reading["original_kw"] - reading["corrected_kw"]) / 12 for reading in readings
        ))
        self.assertAlmostEqual(comparison["avoided_inr"], sum(
            (reading["original_kw"] - reading["corrected_kw"]) * reading["rate_inr_per_kwh"] / 12
            for reading in readings
        ))
        self.assertEqual(comparison["tariff"], self.site.tariff.model_dump())
        self.assertEqual(comparison["corrected"]["above_threshold_minutes"], 0)

    def test_unobserved_or_unavailable_event_cannot_be_replayed(self):
        self.run["virtual_ts"] = "2026-12-18T18:34:59Z"
        self.assertIsNone(_comparison(self.run, self.site, EVENT))
        self.assertIsNone(_comparison(self.run, self.site, "unknown-event"))
