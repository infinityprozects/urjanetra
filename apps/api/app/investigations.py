from datetime import datetime, timezone
from statistics import median

from .simulation import INTERVAL_SECONDS, room_reading


def detect_rising_demand(readings, references):
    """Compare six consecutive in-use meter intervals with matched weekly reference readings."""
    if len(readings) != 6 or len(references) != len(readings) or not all(r.scheduled for r in readings):
        return None
    if any(b.start_s - a.start_s != INTERVAL_SECONDS for a, b in zip(readings, readings[1:])):
        return None
    excess = [r.power_kw - expected for r, expected in zip(readings, references)]
    tolerance = max(0.25, median(references) * 0.14)
    if (min(excess[-3:]) <= tolerance or median(excess[-2:]) - median(excess[:2]) <= tolerance
            or sum(b > a for a, b in zip(excess, excess[1:])) < 4):
        return None
    def stamp(seconds):
        return datetime.fromtimestamp(seconds, timezone.utc).isoformat()
    return {"kind": "rising_demand", "room_id": readings[0].room_id,
            "first_observed_ts": stamp(readings[0].start_s), "detected_ts": stamp(readings[-1].start_s + INTERVAL_SECONDS),
            "duration_min": 30, "observed_avg_kw": sum(r.power_kw for r in readings) / len(readings),
            "threshold_kw": median(references) + tolerance,
            "readings": [{"start_ts": stamp(r.start_s), "duration_s": INTERVAL_SECONDS, "scheduled": True,
                          "power_kw": r.power_kw, "standby_kw": r.standby_kw, "expected_kw": expected}
                         for r, expected in zip(readings, references)]}


def matched_reference(sector, room, reading):
    tick = reading.start_s // INTERVAL_SECONDS
    week = 7 * 86400 // INTERVAL_SECONDS
    return median(room_reading(sector, room, tick - week * n).power_kw for n in range(1, 5))


def investigate_after_hours(alert: dict, rate_inr_per_kwh: float) -> dict:
    """Explain a confirmed meter excursion and estimate a conditional control action."""
    ceiling_kw = alert["threshold_kw"]
    intervals = [
        (point["power_kw"], min(point["power_kw"], point.get("expected_kw", ceiling_kw)), point["duration_s"] / 3600)
        for point in alert["readings"]
    ]
    observed_kwh = sum(power * hours for power, _, hours in intervals)
    projected_kwh = sum(power * hours for _, power, hours in intervals)
    rising = alert.get("kind") == "rising_demand"
    return {
        "causes": [
            {"title": "Equipment requiring progressively more power", "evidence": "Demand rose relative to four matching weekly time slots while scheduled use continued.", "check": "Inspect controls, filters and maintenance logs for the active equipment."},
            {"title": "Increasing workload or occupancy", "evidence": "The room meter cannot distinguish equipment losses from increased service demand.", "check": "Compare throughput and occupancy before changing controls."},
        ] if rising else [
            {
                "title": "Equipment left running after use",
                "evidence": "The room drew sustained power above its standby allowance across three unscheduled intervals.",
                "check": "Check the room and equipment controls for an active timer, manual override, or device left running.",
            },
            {
                "title": "Room use missing from the schedule",
                "evidence": "The schedule marks this window as closed. The room meter cannot establish whether anyone was present.",
                "check": "Confirm bookings and occupancy with the room owner before changing controls.",
            },
        ],
        "preview": {
            "target_kw": ceiling_kw,
            "observed_peak_kw": max(power for power, _, _ in intervals),
            "projected_peak_kw": max(power for _, power, _ in intervals),
            "observed_kwh": observed_kwh,
            "projected_kwh": projected_kwh,
            "estimated_avoided_kwh": observed_kwh - projected_kwh,
            "estimated_avoided_inr": (observed_kwh - projected_kwh) * rate_inr_per_kwh,
            "rate_inr_per_kwh": rate_inr_per_kwh,
        },
    }
