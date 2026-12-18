from datetime import datetime, timezone
from unittest import TestCase
from uuid import uuid4

from pydantic import ValidationError

from app.simulation import PRESETS
from app.billing import IST, Tariff
from app.site_billing import monthly_site_bill
from app.site_setup import Site, configured_rooms, presets, read_site


class SiteSetupTests(TestCase):
    def test_saved_site_bill_matches_budget_with_same_tariff_and_cutoff(self):
        now = datetime(2026, 12, 1, 12, tzinfo=IST)
        cutoff = int(now.timestamp())
        site = Site.model_validate({
            "name": "Factory test", "location": "Pune", "sector": "industrial",
            "rooms": [{"id": uuid4(), "name": "Shop", "operating_windows": [["10:05", "11:00"]],
                       "equipment": [{"name": "Machine", "standby_kw": 1, "additional_kw": 4}]}],
            "tariff": {"regular_paise": 900, "reduced_paise": 350, "reduced_start_min": 1320,
                       "reduced_end_min": 360, "reduced_enabled": True},
        })
        rooms = configured_rooms(site)
        tariff = Tariff(**site.tariff.model_dump())
        bill = monthly_site_bill(site.name, site.sector, rooms, cutoff, tariff)
        budget = monthly_site_bill(site.name, site.sector, rooms, cutoff, tariff, 0)
        self.assertEqual(bill["month_end"], budget["month_end"])
        self.assertEqual(budget["budget"]["balance_inr"], -bill["month_end"]["cost_inr"])
        self.assertAlmostEqual(bill["month_to_date"]["kwh"], read_site(site, now)["totals"]["energy_today_kwh"])
        self.assertAlmostEqual(bill["month_end"]["cost_inr"], bill["month_to_date"]["cost_inr"] + bill["forecast_meter"]["cost_inr"])
        flat = monthly_site_bill(site.name, site.sector, rooms, cutoff, Tariff(regular_paise=900, reduced_enabled=False))
        self.assertGreater(flat["month_end"]["cost_inr"], bill["month_end"]["cost_inr"])

    def test_custom_hours_override_preset_and_reject_overlap(self):
        now = datetime(2026, 12, 18, 5, tzinfo=timezone.utc)
        room = {"id": uuid4(), "name": "Office", "schedule_from": "classroom",
                "operating_windows": [["18:00", "24:00"]],
                "equipment": [{"name": "Tools", "standby_kw": 1, "additional_kw": 3}]}
        config = {"name": "Edited site", "location": "Mumbai", "sector": "education", "rooms": [room]}
        closed = read_site(Site.model_validate(config), now)
        room["operating_windows"] = [["10:30", "11:00"]]
        opened = read_site(Site.model_validate(config), now)
        self.assertLess(closed["totals"]["power_kw"], 1.1)
        self.assertGreater(opened["totals"]["power_kw"], 3.5)
        room["operating_windows"] = [["09:00", "11:00"], ["10:00", "12:00"]]
        with self.assertRaises(ValidationError):
            Site.model_validate(config)

    def test_all_sector_drafts_preserve_meter_loads(self):
        for sector, preset in presets().items():
            with self.subTest(sector=sector):
                for source, room in zip(preset["rooms"], PRESETS[sector][1]):
                    self.assertAlmostEqual(sum(item["standby_kw"] for item in source["equipment"]), room.base_kw)
                    self.assertAlmostEqual(sum(item["additional_kw"] for item in source["equipment"]), room.active_kw)

    def test_custom_site_changes_simulated_meter_totals(self):
        room_id = uuid4()
        config = {
            "name": "Edited site", "location": "Mumbai", "sector": "education",
            "rooms": [{"id": room_id, "name": "Workshop", "equipment": [
                {"name": "Machinery", "standby_kw": 1, "additional_kw": 3},
            ]}],
        }
        now = datetime(2026, 12, 18, 5, tzinfo=timezone.utc)
        reading = read_site(Site.model_validate(config), now)
        self.assertEqual(reading["name"], "Edited site")
        self.assertEqual(reading["location"], "Mumbai")
        self.assertEqual(reading["rooms"][0]["name"], "Workshop")
        config["rooms"][0]["equipment"][0]["additional_kw"] = 6
        higher = read_site(Site.model_validate(config), now)
        self.assertGreater(higher["totals"]["power_kw"], reading["totals"]["power_kw"])
        self.assertGreater(higher["totals"]["energy_today_kwh"], reading["totals"]["energy_today_kwh"])
        self.assertAlmostEqual(higher["totals"]["power_kw"], sum(room["power_kw"] for room in higher["rooms"]))

    def test_unknown_schedule_is_rejected(self):
        with self.assertRaises(ValidationError):
            Site.model_validate({
                "name": "Site", "location": "Mumbai", "sector": "education",
                "rooms": [{"id": uuid4(), "name": "Room", "schedule_from": "line", "equipment": []}],
            })
