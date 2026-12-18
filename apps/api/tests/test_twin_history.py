from copy import deepcopy
from unittest import TestCase
from uuid import uuid4

from app.billing import Tariff
from app.simulation import LoadEvent, Room, room_reading
from app.twin_history import Period, compare_periods, history_window, site_periods, versioned_update


class TwinHistoryTests(TestCase):
    def setUp(self):
        self.t = 1781859600 // 300 * 300
        self.room = {"id": str(uuid4()), "name": "Press", "schedule_from": None, "equipment": []}
        self.site = {"name": "Mill", "location": "Pune", "sector": "industrial", "rooms": [self.room]}

    def test_only_completed_aligned_intervals(self):
        earliest, latest, left, right = history_window(self.t + 123, None, None)
        self.assertEqual((latest, left, right), (self.t, self.t-3600, self.t))
        for start, end in [(earliest-300,left), (left,right+300), (left+1,right), (right,left), (right-86700,right)]:
            with self.assertRaises(ValueError):
                history_window(latest, start, end)

    def test_versions_recover_deleted_rooms_order_and_same_tick_edits(self):
        second = {**self.room, "id": str(uuid4()), "name": "Fan"}
        expanded = {**self.site, "rooms": [second, self.room]}
        initial = {**self.site, "approved_shifts": ["retained"]}
        config = versioned_update(initial, expanded, "run", self.t)
        config = versioned_update(config, {**expanded, "name": "Works"}, "run", self.t+1)
        config = versioned_update(config, {**expanded, "rooms": [second]}, "run", self.t+300)
        periods, tracked = site_periods(config, "run", self.t-300, self.t+600)
        self.assertEqual(tracked, self.t)
        self.assertEqual([p.name for p in periods], ["Mill","Works","Mill"])
        self.assertEqual([[r.name for r in p.rooms] for p in periods], [["Press"],["Fan","Press"],["Fan"]])
        self.assertEqual(config["approved_shifts"], ["retained"])
        self.assertEqual(site_periods(config,"new-run",self.t-300,self.t)[1],None)
        expired = deepcopy(config)
        expired["twin_history"]["oldest"] = self.t
        with self.assertRaises(ValueError):
            site_periods(expired,"run",self.t-300,self.t)

    def test_event_counterfactual_keeps_frozen_meter(self):
        old = Room("a","Press",2,0,())
        edited = Room("a","Press",5,0,())
        period = Period(self.t,"Mill","industrial",(edited,),[],Tariff())
        event = LoadEvent("a",self.t,self.t+600,3,old,"commercial")
        history = compare_periods([period],self.t,self.t+600,(event,),(),"events")
        for f in history["frames"]:
            tick = f["start"]//300
            self.assertEqual(f["base"], [room_reading("commercial",old,tick).power_kw])
            self.assertEqual(f["actual"], [room_reading("industrial",edited,tick,(event,)).power_kw])
        self.assertAlmostEqual(history["actual"]["cost_inr"], sum(f["actual"][0]*f["rate"]/12 for f in history["frames"]))
