from datetime import datetime, timezone
from unittest import TestCase
from unittest.mock import patch
from pydantic import ValidationError

from app.account_runs import RunChange, _comparison, _schedule, _view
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

    def test_floor_layout_is_frozen_at_scheduling(self):
        config = self.site.model_dump(mode="json")
        footprint = {"floor": 2, "x": 3, "z": 1, "width": 5, "depth": 4}
        config["rooms"][0]["footprint"] = footprint
        site = Site.model_validate(config)
        run = {**self.run, "owner_id": ROOM, "config": config}
        change = RunChange(revision=1, action="after_hours_load", room_id=ROOM)
        with patch("app.account_runs._load_run", return_value=(run, site)), patch(
            "app.account_runs._rpc", return_value="scheduled"
        ) as rpc:
            _schedule(None, change)
        self.run["events"][0]["meter_context"] = rpc.call_args.args[1]["meter_context"]
        config["rooms"][0]["footprint"] = {**footprint, "floor": 3}
        edited = Site.model_validate(config)
        live_room, = _view(self.run, edited)["snapshot"]["rooms"]
        replay = _comparison(self.run, edited, EVENT)
        self.assertEqual(live_room["footprint"]["floor"], 3)
        self.assertEqual(replay["room_id"], ROOM)
        self.assertEqual(replay["floor_rooms"], [{"id": ROOM, "name": "Office", "footprint": footprint}])

    def test_floor_placements_validate_bounds_and_overlap(self):
        config = self.site.model_dump(mode="json")
        f = {"floor": 1, "x": 0, "z": 0, "width": 4, "depth": 3}
        config["rooms"][0]["footprint"] = f
        other = {**config["rooms"][0], "id": EVENT, "footprint": dict(f)}
        config["rooms"].append(other)
        with self.assertRaisesRegex(ValidationError, "overlaps"):
            Site.model_validate(config)
        for valid in ({**f, "x": 4}, {**f, "floor": 2}):
            other["footprint"] = valid
            Site.model_validate(config)
        for invalid in ({**f, "width": 0}, {**f, "floor": 100}, {**f, "z": 1.5}):
            other["footprint"] = invalid
            with self.assertRaises(ValidationError):
                Site.model_validate(config)

    def test_unobserved_or_unavailable_event_cannot_be_replayed(self):
        self.run["virtual_ts"] = "2026-12-18T18:34:59Z"
        self.assertIsNone(_comparison(self.run, self.site, EVENT))
        self.assertIsNone(_comparison(self.run, self.site, "unknown-event"))
