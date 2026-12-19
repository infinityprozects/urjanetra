from datetime import datetime, timezone
from unittest import TestCase
from unittest.mock import patch
from uuid import UUID

from fastapi import HTTPException

from app.account_runs import _shared_monitor, site_monitor
from app.site_setup import Site, read_site
from app.twin_history import versioned_update
from app.meter_monitor import preset_report
from app.billing import Tariff
from app.simulation import LoadEvent


class MonitorTests(TestCase):
    def setUp(self):
        ids = [str(UUID(int=i)) for i in (1, 2, 3)]
        self.config = {"name":"Mill", "location":"Pune", "sector":"industrial", "tariff":{
            "regular_paise":1200, "reduced_paise":600, "reduced_enabled":True, "reduced_start_min":0, "reduced_end_min":360},
            "rooms":[{"id":i,"name":name,"building":building,"meter_floor":floor,"operating_windows":[["08:00","09:00"]],
                      "equipment":[{"name":"Motor","standby_kw":.2,"additional_kw":kw}]}
                     for i,name,building,floor,kw in zip(ids,["Workshop","Annex","Critical"],["North","South","North"],[1,1,2],[9,2,4])]}
        self.now = datetime(2026,12,18,3,15,tzinfo=timezone.utc)
        self.run = {"id":str(UUID(int=9)), "owner_id":str(UUID(int=10)), "virtual_ts":self.now.isoformat(),
                    "events":[], "revision":0, "running":False, "speed":1, "config":self.config}

    def monitor(self, days=1):
        with patch("app.account_runs._load_run",return_value=(self.run,Site.model_validate(self.run["config"]))):
            return site_monitor(days=days,credentials=None)

    def test_hierarchical_reconciliation_and_tariff(self):
        result=self.monitor()
        locations={g["id"]:g for g in result["locations"]}
        total=locations["site"]
        rooms=[g for g in locations.values() if g["kind"]=="room"]
        buildings=[g for g in locations.values() if g["kind"]=="building"]
        floors=[g for g in locations.values() if g["kind"]=="floor"]
        for field in ("current_kw","energy_kwh","cost_inr"):
            for grouping in (rooms,buildings,floors):
                self.assertAlmostEqual(total[field],sum(g[field] for g in grouping))
        today=read_site(Site.model_validate(self.config),self.now)["totals"]
        self.assertAlmostEqual(total["cost_inr"],today["cost_today_inr"])
        self.assertAlmostEqual(total["energy_kwh"],today["energy_today_kwh"])
        self.assertAlmostEqual(total["current_kw"],today["power_kw"])
        self.assertAlmostEqual(total["energy_kwh"],sum(x["energy_kwh"] for x in total["series"]))
        self.assertGreater(total["forecast_peak_kw"],0)
        self.assertEqual(len(total["forecast"]),24)
        multi=self.monitor(7)
        self.assertEqual(multi["bucket_seconds"],86400)
        self.assertEqual(len(next(g["series"] for g in multi["locations"] if g["id"]=="site")),7)

    def test_historical_building_move_preserves_meter_identity(self):
        changed={**self.config,"rooms":[{**self.config["rooms"][0],"building":"West"},*self.config["rooms"][1:]]}
        self.run["config"]=versioned_update(self.config,changed,self.run["id"],self.now.timestamp()-1800)
        locations={g["id"]:g for g in self.monitor()["locations"]}
        self.assertGreater(locations["building:North"]["energy_kwh"],0)
        self.assertGreater(locations["building:West"]["energy_kwh"],0)
        self.assertAlmostEqual(locations["site"]["energy_kwh"],sum(g["energy_kwh"] for g in locations.values() if g["kind"]=="building"))
        self.assertEqual(len([g for g in locations.values() if g["kind"]=="room"]),3)

    def test_preset_report_measures_only_event_related_excess(self):
        at = int(self.now.timestamp())
        load = LoadEvent("classroom", at-1800, at, 2)
        report = preset_report("education", self.now, 1, None, None, Tariff(), (load,))
        groups = {g["id"]:g for g in report["locations"]}
        self.assertGreater(groups["room:classroom"]["avoidable_kwh"], 0)
        self.assertEqual(groups["room:lab"]["avoidable_kwh"], 0)
        self.assertAlmostEqual(groups["site"]["avoidable_kwh"],groups["room:classroom"]["avoidable_kwh"])
        self.assertEqual(groups["site"]["avoidable_kwh"], groups["building:Main building"]["avoidable_kwh"])

    def test_ungranted_shared_monitor_does_not_read_run(self):
        with patch("app.account_runs.auth_account",return_value=str(UUID(int=20))), patch("app.demo_runs._store",return_value=[{"config":self.config}]) as store:
            with self.assertRaises(HTTPException) as error:
                _shared_monitor(None,self.run["owner_id"])
            self.assertEqual(error.exception.status_code,404)
            self.assertEqual(store.call_count,1)
