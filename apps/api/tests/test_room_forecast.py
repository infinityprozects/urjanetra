from datetime import datetime, timezone
from unittest import TestCase

from app.forecast import HOUR, hour_start
from app.room_forecast import room_forecast
from app.simulation import Room


class RoomForecastTests(TestCase):
    def test_configured_rooms_reconcile_and_keep_identity_at_local_midnight(self):
        now = datetime(2026, 12, 18, 18, 29, tzinfo=timezone.utc)
        rooms = (Room("r1", "Custom", 1, 10, ((8, 18),)), Room("r2", "Custom", 0, 0, ()))
        layout = {"r1": {"floor": 2, "x": 0, "z": 0, "width": 6, "depth": 4}}
        data = room_forecast("Site", "commercial", rooms, now, layout)
        self.assertEqual(data["test_hours"], 168)
        self.assertEqual(len(data["hours"]), 24)
        self.assertEqual(data["rooms"][0]["footprint"], layout["r1"])
        self.assertNotIn("footprint", data["rooms"][1])
        self.assertEqual(data["rooms"][1]["mae_kw"], 0)
        for i, h in enumerate(data["hours"], 1):
            self.assertEqual(datetime.fromisoformat(h["starts_at"]).timestamp(), hour_start(now.timestamp()) + i * HOUR)
            self.assertEqual(set(h["rooms_kw"]), {"r1", "r2"})
            self.assertEqual(h["rooms_kw"]["r2"], 0)
            self.assertEqual(h["total_kw"], sum(h["rooms_kw"].values()))
        self.assertGreater(max(h["total_kw"] for h in data["hours"]), 2 * min(h["total_kw"] for h in data["hours"]))
