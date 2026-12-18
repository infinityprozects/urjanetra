import unittest
from datetime import datetime, timedelta, timezone

from app.clock import RunClock, StaleRevision, parse_timestamp


class RunClockTests(unittest.TestCase):
    def test_supabase_timestamps_allow_variable_fractional_precision(self):
        expected = datetime(2026, 12, 18, 12, 40, 13, 68060, tzinfo=timezone.utc)
        self.assertEqual(parse_timestamp("2026-12-18T12:40:13.06806+00:00"), expected)
        self.assertEqual(parse_timestamp("2026-12-18T12:40:13.068060Z"), expected)
        self.assertEqual(parse_timestamp("2026-12-18T12:40:13Z"), expected.replace(microsecond=0))

    def setUp(self):
        self.start = datetime(2026, 12, 18, tzinfo=timezone.utc)
        self.clock = RunClock(self.start, self.start)

    def test_speed_pause_and_resume_preserve_virtual_time(self):
        change_at = self.start + timedelta(seconds=10)
        accelerated = self.clock.transition(change_at, expected_revision=0, speed=60)
        self.assertEqual(accelerated.virtual_time(change_at), change_at)

        pause_at = change_at + timedelta(seconds=5)
        paused = accelerated.transition(pause_at, expected_revision=1, running=False)
        expected = change_at + timedelta(minutes=5)
        self.assertEqual(paused.virtual_time(pause_at), expected)

        resume_at = pause_at + timedelta(hours=1)
        self.assertEqual(paused.virtual_time(resume_at), expected)
        resumed = paused.transition(resume_at, expected_revision=2, running=True)
        self.assertEqual(resumed.virtual_time(resume_at + timedelta(seconds=1)), expected + timedelta(minutes=1))

    def test_stale_revision_is_rejected(self):
        with self.assertRaises(StaleRevision):
            self.clock.transition(self.start, expected_revision=1, running=False)

    def test_unsupported_speed_is_rejected(self):
        with self.assertRaises(ValueError):
            self.clock.transition(self.start, expected_revision=0, speed=2)

    def test_wall_time_before_anchor_does_not_reverse_clock(self):
        earlier = self.start - timedelta(seconds=1)
        changed = self.clock.transition(earlier, expected_revision=0, speed=10)
        self.assertEqual(changed.virtual_time(self.start), self.start)
