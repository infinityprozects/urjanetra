from datetime import datetime, timezone
from typing import Iterable

from .simulation import INTERVAL_SECONDS, RoomReading

REQUIRED_INTERVALS = 3
STANDBY_MARGIN_KW = 1.0


def after_hours_alerts(readings: Iterable[RoomReading]):
    """Yield one alert per sustained excursion from completed readings for a room."""
    streak = []
    for reading in readings:
        if reading.scheduled or reading.power_kw <= reading.standby_kw + STANDBY_MARGIN_KW:
            streak.clear()
            continue
        if streak and reading.start_s != streak[-1].start_s + INTERVAL_SECONDS:
            streak.clear()
        streak.append(reading)
        if len(streak) != REQUIRED_INTERVALS:
            continue
        first = streak[0]
        evidence_end = first.start_s + REQUIRED_INTERVALS * INTERVAL_SECONDS
        yield {
            "id": f"after-hours:{first.room_id}:{first.start_s}",
            "room_id": first.room_id,
            "first_observed_ts": datetime.fromtimestamp(first.start_s, timezone.utc).isoformat(),
            "detected_ts": datetime.fromtimestamp(evidence_end, timezone.utc).isoformat(),
            "observed_avg_kw": sum(point.power_kw for point in streak[:REQUIRED_INTERVALS]) / REQUIRED_INTERVALS,
            "threshold_kw": first.standby_kw + STANDBY_MARGIN_KW,
            "duration_min": REQUIRED_INTERVALS * INTERVAL_SECONDS // 60,
            "readings": [{
                "start_ts": datetime.fromtimestamp(point.start_s, timezone.utc).isoformat(),
                "duration_s": INTERVAL_SECONDS,
                "power_kw": point.power_kw,
                "standby_kw": point.standby_kw,
                "scheduled": point.scheduled,
            } for point in streak],
        }
