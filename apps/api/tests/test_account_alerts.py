from datetime import datetime, timezone
from unittest import TestCase

from app.account_runs import _view
from app.site_setup import Site


ROOM = "55f90064-b8a5-4cd8-b799-42979cc01202"
EVENT = "1a21a283-1b5f-4269-a913-61eab2054df2"


class AccountAlertTests(TestCase):
    def setUp(self):
        self.site = Site.model_validate({
            "name": "Test site", "location": "Pune", "sector": "education",
            "rooms": [{"id": ROOM, "name": "Edited room", "operating_windows": [["05:00", "12:00"]],
                       "equipment": [{"name": "Standby", "standby_kw": 4, "additional_kw": 2}]}],
        })
        self.run = {
            "id": "site-run", "revision": 1, "speed": 1, "running": False,
            "events": [{
                "id": EVENT, "room_id": ROOM, "starts_at": "2026-12-18T01:00:00Z",
                "ends_at": "2026-12-18T01:30:00Z", "extra_kw": 3.07,
                "meter_context": {"sector": "education", "rate": 9.5, "room": {
                    "id": ROOM, "name": "Original room", "base_kw": 1.0, "active_kw": 2.0, "windows": [],
                }},
            }],
        }

    def read(self, minute):
        virtual_ts = datetime(2026, 12, 18, 1, minute, tzinfo=timezone.utc).isoformat()
        return _view({**self.run, "virtual_ts": virtual_ts}, self.site)

    def test_alert_requires_three_completed_readings_and_uses_same_meter_as_overview(self):
        self.assertEqual(self.read(14)["alerts"], [])
        alert, = self.read(15)["alerts"]
        self.assertEqual(alert["id"], EVENT)
        self.assertEqual(len(alert["readings"]), 3)
        self.assertEqual(alert["readings"][0]["standby_kw"], 1.0)
        self.assertEqual(alert["investigation"]["preview"]["rate_inr_per_kwh"], 9.5)
        self.assertEqual(self.read(35)["alerts"], [alert])
        with_event = self.read(15)["snapshot"]["history_today"]
        self.run["events"] = []
        self.assertNotEqual(self.read(15)["snapshot"]["history_today"], with_event)

    def test_injection_below_threshold_does_not_create_an_alert(self):
        self.run["events"][0]["extra_kw"] = 0.1
        self.assertEqual(self.read(30)["alerts"], [])
