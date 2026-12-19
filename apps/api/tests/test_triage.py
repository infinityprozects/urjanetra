import unittest

from app.triage import group_occurrences, grouped_alerts


def alert(identifier, date, room="classroom", kind="after_hours"):
    return {"id": identifier, "room_id": room, "kind": kind,
            "detected_ts": f"2026-12-{date:02d}T14:00:00+00:00"}


class TriageTests(unittest.TestCase):
    def test_repeats_keep_one_anchor_per_room_and_kind(self):
        groups = group_occurrences([
            (alert("repeat", 19), {}),
            (alert("first", 18), {"version": 2, "status": "assigned"}),
            (alert("lab", 19, "lab"), {}),
            (alert("drift", 19, kind="rising_demand"), {}),
        ])
        cards = {item["id"]: item for item in grouped_alerts(groups)}
        self.assertEqual(set(cards), {"first", "lab", "drift"})
        self.assertEqual(cards["first"]["occurrence_count"], 2)
        self.assertEqual(cards["first"]["latest_detected_ts"], alert("repeat", 19)["detected_ts"])

    def test_recurrence_after_closure_gets_a_new_case(self):
        closed = {"version": 4, "status": "verified", "history": [
            {"status": "verified", "virtual_ts": "2026-12-19T15:00:00+00:00"},
        ]}
        groups = group_occurrences([
            (alert("first", 18), closed), (alert("repeat-before-closure", 19), {}),
            (alert("recurrence", 20), {}),
        ])
        current, previous = groups
        self.assertEqual(current["previous_id"], "first")
        self.assertEqual([item["id"] for item in previous["occurrences"]], ["first", "repeat-before-closure"])
        self.assertEqual([item["id"] for item in grouped_alerts(groups)], ["recurrence"])
