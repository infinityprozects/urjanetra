from datetime import datetime, timezone
from unittest import TestCase

from app.simulation import Room, room_reading, snapshot
from app.site_setup import ApprovedShift
from app.forecast import hour_start
from app.room_forecast import room_forecast
from app.schedule_preview import apply_approved_forecast, schedule_preview
from app.billing import Tariff


class ScheduleApprovalTests(TestCase):
    def test_overlapping_shift_moves_only_work_and_preserves_energy(self):
        room = Room("10000000-0000-4000-8000-000000000001", "Work", 1, 8, ((8, 9),))
        start = int(datetime(2026, 12, 18, 2, 30, tzinfo=timezone.utc).timestamp())
        shift = ApprovedShift(id="0"*64, run_id=room.id, room_id=room.id, name=room.name,
                              start=start, end=start+3600, delay=1800, active_kw=8, sector="commercial", scales=[1])
        def loads(stamp, shifts=()):
            return room_reading("commercial", room, stamp//300, shifts=shifts).power_kw
        self.assertLess(loads(start, (shift,)), 2)
        self.assertGreater(loads(start+3600, (shift,)), 2)
        stamps = range(start-300, start+5700, 300)
        self.assertAlmostEqual(sum(loads(s) for s in stamps), sum(loads(s, (shift,)) for s in stamps))
        self.assertEqual(loads(start+86400), loads(start+86400, (shift,)))
        end = datetime.fromtimestamp(start+5400, timezone.utc)
        a = snapshot("commercial", end, site=("Test",(room,)))
        b = snapshot("commercial", end, site=("Test",(room,)), shifts=(shift,))
        self.assertAlmostEqual(a["totals"]["energy_today_kwh"], b["totals"]["energy_today_kwh"])

    def test_shifted_forecast_reconciles_and_is_not_approved_twice(self):
        room = Room("10000000-0000-4000-8000-000000000001", "Work", 1, 8, ((8, 9),))
        start = int(datetime(2026, 12, 18, 2, 30, tzinfo=timezone.utc).timestamp())
        now = datetime.fromtimestamp(start-7200,timezone.utc)
        shift = ApprovedShift(id="1"*64, run_id=room.id, room_id=room.id, name=room.name, start=start,
                              end=start+3600, delay=3600, active_kw=8, sector="commercial", scales=[1])
        f = room_forecast("Test","commercial",(room,),now)
        apply_approved_forecast(f,"commercial",(room,),[shift])
        index = (start-hour_start(now.timestamp()))//3600-1
        self.assertLess(f["hours"][index]["total_kw"],2)
        self.assertGreater(f["hours"][index+1]["total_kw"],2)
        fresh = room_forecast("Test","commercial",(room,),now)
        plan = schedule_preview(fresh,"commercial",(room,),room,2,"cost",Tariff(),[shift])
        self.assertIsNone(plan["change"])
        self.assertEqual(plan["forecast"],f)
