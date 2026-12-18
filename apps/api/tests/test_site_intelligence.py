from datetime import datetime, timezone
from unittest import TestCase
from uuid import UUID

from app.site_intelligence import analyze, pattern
from app.site_setup import ApprovedShift, Equipment
from app.simulation import LoadEvent, Room, room_reading
from app.room_forecast import room_forecast
from app.schedule_preview import apply_approved_forecast


class SiteIntelligenceTests(TestCase):
    sector = "industrial"
    now = datetime(2026, 12, 18, 15, 1, tzinfo=timezone.utc)
    room = Room(str(UUID(int=1)), "Machine shop", 1, 8, ((8, 18),))
    inventory = {room.id: (room.name, [Equipment(name="Press", standby_kw=1, additional_kw=8)])}

    def analyze(self, events=(), shifts=()):
        return analyze("Factory", self.sector, self.inventory, (self.room,), self.now, events, shifts)

    def test_excess_load_reconciles_to_meter_and_does_not_become_a_device_label(self):
        end = int(self.now.timestamp()) // 300 * 300
        event = LoadEvent(self.room.id, end - 3600, end, 4)
        out = self.analyze((event,))
        self.assertEqual(out["site"], "Factory")
        self.assertEqual(out["as_of"], datetime.fromtimestamp(end, timezone.utc).isoformat())
        observed = room_reading(self.sector, self.room, end // 300 - 1, (event,)).power_kw
        self.assertAlmostEqual(observed, out["aggregate_kw"])
        groups = out["groups"]
        self.assertAlmostEqual(sum(g["kw"] for g in groups), observed)
        self.assertAlmostEqual(sum(g["energy_kwh"] for g in groups), out["energy_kwh"])
        self.assertAlmostEqual(sum(g["previous_kwh"] for g in groups), out["previous_kwh"])
        self.assertGreater(groups[-1]["kw"], 3)
        self.assertFalse(out["support"]["in_range"])
        self.assertGreater(out["aggregate_kw"], out["support"]["max_kw"])
        self.assertGreaterEqual(out["fingerprint"]["streak_min"], 60)
        self.assertEqual(out["performance"]["test_samples"], 2016)
        self.assertLess(datetime.fromisoformat(out["performance"]["test_end"]).timestamp(), end - 2 * 86400 + 1)

    def test_future_events_do_not_change_history_and_forecast_matches_approved_twin(self):
        start = int(datetime(2026, 12, 19, 2, 30, tzinfo=timezone.utc).timestamp())
        shift = ApprovedShift(id="a"*64, room_id=self.room.id, run_id=UUID(int=7), name=self.room.name,
                              start=start, end=start+3600, delay=7200, sector=self.sector, active_kw=8, scales=[1])
        result = self.analyze((LoadEvent(self.room.id, start, start+1800, 100),), (shift,))
        self.assertAlmostEqual(result["energy_kwh"], self.analyze()["energy_kwh"])
        self.assertAlmostEqual(result["outlook"][0]["energy_kwh"], sum(h["kw"] for h in result["forecast"]))
        forecast = room_forecast("Factory", self.sector, (self.room,), self.now)
        apply_approved_forecast(forecast, self.sector, (self.room,), (shift,))
        self.assertEqual([h["kw"] for h in result["forecast"]], [h["total_kw"] for h in forecast["hours"]])

    def test_cycle_edges_and_startup_shape(self):
        p = pattern([3, 0, 2, 4, 3, 0, 4], 1)
        self.assertEqual(p["starts"], 2)
        self.assertEqual(p["duration_min"], 15)
        self.assertEqual(p["startup_kw"], [3, 4, 3])
        self.assertEqual(p["active_min"], 25)
        self.assertIsNone(pattern([4, 4, 4], 1)["duration_min"])
        self.assertIsNone(pattern([0, 0], 1)["intensity_kw"])

    def test_empty_inventory_is_represented_without_division_by_zero(self):
        empty = Room(str(UUID(int=2)), "Empty", 0, 0, ())
        result = analyze("Factory", self.sector, {empty.id: (empty.name, [])}, (empty,), self.now, (), ())
        self.assertEqual(result["aggregate_kw"], 0)
        self.assertEqual([g["name"] for g in result["groups"]], ["Unknown residual"])
        self.assertEqual(result["forecast"][0]["kw"], 0)
        self.assertEqual(len(result["outlook"]), 30)
        self.assertEqual(result["outlook"][-1]["energy_kwh"], 0)
