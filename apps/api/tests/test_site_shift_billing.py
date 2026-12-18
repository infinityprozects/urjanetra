from datetime import datetime, timezone
from unittest import TestCase

from app.billing import Tariff
from app.simulation import Room, room_reading
from app.site_billing import monthly_site_bill
from app.site_setup import ApprovedShift


class ShiftBillingTests(TestCase):
    def test_work_moved_across_ist_month_end_is_priced_in_its_new_month(self):
        room = Room("10000000-0000-4000-8000-000000000001", "Studio", 1, 8, ((23, 24),))
        midnight = int(datetime(2027, 12, 31, 18, 30, tzinfo=timezone.utc).timestamp())
        start = midnight - 3600
        shift = ApprovedShift(id="a" * 64, run_id=room.id, room_id=room.id, name=room.name,
                              sector="commercial", active_kw=8, start=start, end=midnight,
                              delay=3600, scales=[1])
        tariff = Tariff(regular_paise=900, reduced_paise=200, reduced_start_min=0, reduced_end_min=60)
        moved_kwh = sum(
            room_reading("commercial", room, tick).power_kw
            - room_reading("commercial", room, tick, shifts=(shift,)).power_kw
            for tick in range(start // 300, midnight // 300)
        ) / 12
        self.assertGreater(moved_kwh, 0)
        for cutoff in (midnight, midnight + 1800, midnight + 3600):
            result = monthly_site_bill("Test", "commercial", (room,), cutoff, tariff, shifts=(shift,))
            self.assertAlmostEqual(result["month_end"]["kwh"] - result["before_approvals"]["kwh"], moved_kwh)
            self.assertAlmostEqual(result["schedule_savings_inr"], -2 * moved_kwh, delta=0.011)
