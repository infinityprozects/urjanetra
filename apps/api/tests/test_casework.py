from datetime import datetime, timezone
from unittest import TestCase
from unittest.mock import patch
from uuid import UUID

from fastapi import HTTPException

from app.account_runs import _case_evidence, read_cases, update_case
from app.casework import CaseUpdate, advance_case
from app.investigations import detect_rising_demand, matched_reference
from app.simulation import LoadEvent, Room, RoomReading, room_reading


ROOM, EVENT, RUN = (str(UUID(int=i)) for i in (1, 2, 3))


class EvidenceTests(TestCase):
    def test_rising_demand_needs_contiguous_scheduled_observations_and_a_trend(self):
        def check(power, scheduled=True, gap=False):
            readings = [RoomReading(ROOM, i * 300 + (300 if gap and i >= 3 else 0), p, scheduled, 1)
                        for i, p in enumerate(power)]
            return detect_rising_demand(readings, [8] * len(readings))
        self.assertEqual(check([8.3, 8.8, 9.1, 9.8, 10.5, 11.3])["kind"], "rising_demand")
        for power in ([8.1, 8.2, 8.1, 8.4, 8.5, 8.2], [11] * 6, [8, 8, 8, 8, 8, 13], [8, 9, 10, 11, 12]):
            self.assertIsNone(check(power))
        self.assertIsNone(check([8, 9, 10, 11, 12, 13], gap=True))
        self.assertIsNone(check([8, 9, 10, 11, 12, 13], scheduled=False))


    def test_paired_synthetic_windows_in_all_four_sectors(self):
        start = int(datetime(2026, 12, 1, tzinfo=timezone.utc).timestamp()) // 300
        positives = false_alarms = total = 0
        for sector in ("education", "commercial", "residential", "industrial"):
            for day in range(21):
                for kw in (2, 8, 40):
                    first = start + 288 * day + 12 * (day % 8)
                    room = Room(f"test-{day}-{kw}", "Test room", .7, kw, ((0, 24),))
                    event = LoadEvent(room.id, first * 300, (first + 6) * 300, max(3, .85 * (kw + .7)), rising=True)
                    ticks = range(first, first + 6)
                    normal = [room_reading(sector, room, t) for t in ticks]
                    references = [matched_reference(sector, room, r) for r in normal]
                    exposed = [room_reading(sector, room, t, (event,)) for t in ticks]
                    false_alarms += detect_rising_demand(normal, references) is not None
                    positives += detect_rising_demand(exposed, references) is not None
                    total += 1
        self.assertEqual(false_alarms, 0)
        self.assertGreaterEqual(positives / total, .95)


class WorkflowTests(TestCase):
    def setUp(self):
        self.event = {"id": EVENT, "room_id": ROOM, "starts_at": "2026-12-18T18:20:00+00:00",
                      "ends_at": "2026-12-18T18:50:00+00:00", "extra_kw": 4,
                      "meter_context": {"rate": 8, "sector": "industrial",
                          "tariff": dict(regular_paise=900, reduced_paise=200, reduced_start_min=0,
                                         reduced_end_min=60, reduced_enabled=True),
                          "room": dict(id=ROOM, name="Studio", base_kw=1, active_kw=0, windows=[])}}
        self.run = {"id": RUN, "events": [self.event], "revision": 4, "virtual_ts": "2026-12-18T18:50:00+00:00"}

    def test_cost_uses_captured_tariff_across_midnight(self):
        now = datetime(2026, 12, 18, 18, 50, tzinfo=timezone.utc).timestamp()
        ev = _case_evidence(self.event, now)
        expected = sum((p["power_kw"] - 2) * rate / 12 for p, rate in zip(ev["readings"], (9, 9, 2)))
        self.assertAlmostEqual(ev["excess_inr"], expected)
        self.assertAlmostEqual(ev["investigation"]["preview"]["estimated_avoided_inr"], expected)

    def test_transition_guards_and_reopen_history(self):
        def update(status, version, replay=None, **fields):
            change = CaseUpdate(case_id=EVENT, status=status, version=version, note="Checked meter", **fields)
            self.event["meter_context"]["casework"] = advance_case(self.event, change, self.run["virtual_ts"], replay)
        update("investigating", 0)
        with self.assertRaises(HTTPException): update("assigned", 0, assignee="Technician")
        with self.assertRaises(HTTPException): update("assigned", 1, assignee=" ")
        update("assigned", 1, assignee="Technician")
        with self.assertRaises(HTTPException): update("applied", 2)
        replay = dict(id=EVENT, alert_id=EVENT, avoided_kwh=1, avoided_inr=9)
        with self.assertRaises(HTTPException): update("applied", 2, {**replay, "alert_id": ROOM})
        update("applied", 2, replay)
        with self.assertRaises(HTTPException): update("verified", 3, replay)
        update("verified", 3, replay, finding="confirmed", hypothesis="primary")
        update("investigating", 4)
        update("inconclusive", 5, finding="ruled_out")
        entries = self.event["meter_context"]["casework"]["history"]
        self.assertEqual(entries[3]["simulated_inr"], 9)
        self.assertEqual(entries[3]["hypothesis"], "primary")
        self.assertEqual(len(entries), 6)

    def test_verification_requires_confirmed_findings_from_current_assignee(self):
        state = {"status":"applied","version":4,"account_id":ROOM,"assignee":"Technician","history":[
            {"status":"assigned"}, {"status":"assigned","actor_id":EVENT,"activity":"submitted","finding":"confirmed"}]}
        self.event["meter_context"]["casework"] = state
        change = CaseUpdate(case_id=EVENT, version=4, status="verified", finding="confirmed", note="Checked evidence")
        replay = dict(id=EVENT, alert_id=EVENT, avoided_kwh=1, avoided_inr=9)
        with self.assertRaises(HTTPException):
            advance_case(self.event, change, self.run["virtual_ts"], replay)
        state["history"].append({"status":"assigned","actor_id":ROOM,"activity":"submitted","finding":"confirmed"})
        self.assertEqual(advance_case(self.event, change, self.run["virtual_ts"], replay)["status"], "verified")
        state["history"].append({"status":"assigned","actor_id":ROOM,"activity":"submitted","finding":"ruled_out"})
        with self.assertRaises(HTTPException):
            advance_case(self.event, change, self.run["virtual_ts"], replay)

    def test_unavailable_event_and_concurrent_storage_update(self):
        with patch("app.account_runs._load_run", return_value=(self.run, None)), patch("app.demo_runs._store", return_value=[]) as store:
            with self.assertRaises(HTTPException) as denied:
                update_case(CaseUpdate(case_id=ROOM, version=0, status="investigating", note="Check"), None)
            self.assertEqual(denied.exception.status_code, 404)
            store.assert_not_called()
            with self.assertRaises(HTTPException) as conflict:
                update_case(CaseUpdate(case_id=EVENT, version=0, status="investigating", note="Check"), None)
            self.assertEqual(conflict.exception.status_code, 409)
            self.assertEqual(store.call_args.args[1]["run_id"], "eq." + RUN)

    def test_index_includes_old_occurrences_and_links_previous_incident(self):
        earlier = {**self.event, "id": str(UUID(int=4)), "starts_at": "2026-12-17T18:20:00Z",
                   "ends_at": "2026-12-17T18:50:00Z"}
        earlier["meter_context"] = {**earlier["meter_context"], "casework": {
            "status": "inconclusive", "version": 1, "assignee": "",
            "history": [{"status": "inconclusive", "virtual_ts": "2026-12-17T19:00:00Z"}],
        }}
        run = {**self.run, "events": [self.event] * 30}
        with patch("app.account_runs._load_run", return_value=(run, None)), patch("app.demo_runs._store", return_value=[self.event, earlier]) as store:
            result = read_cases(None, None)
            self.assertEqual([c["id"] for c in result["cases"]], [EVENT, earlier["id"]])
            self.assertEqual(result["cases"][0]["previous_id"], earlier["id"])
            self.assertEqual(store.call_args.args[1]["run_id"], "eq." + RUN)


    def test_repeat_link_opens_root_workflow_and_replay(self):
        repeat_id = str(UUID(int=5))
        repeat = {**self.event, "id": repeat_id, "starts_at": "2026-12-18T20:00:00Z",
                  "ends_at": "2026-12-18T20:30:00Z"}
        run = {**self.run, "events": [repeat, self.event], "virtual_ts": "2026-12-18T20:30:00Z"}
        with patch("app.account_runs._load_run", return_value=(run, None)), \
             patch("app.account_runs._saved_replays", return_value=[]) as saved, \
             patch("app.account_runs._comparison", return_value={"id": EVENT}) as preview:
            result = read_cases(UUID(repeat_id), None)
        case, = result["cases"]
        self.assertEqual(case["id"], EVENT)
        self.assertEqual(case["occurrence_count"], 2)
        self.assertEqual([entry["id"] for entry in result["selected"]["occurrences"]], [EVENT, repeat_id])
        saved.assert_called_once_with(None, EVENT)
        self.assertEqual(preview.call_args.args[-1], EVENT)
