def investigate_after_hours(alert: dict, rate_inr_per_kwh: float) -> dict:
    """Explain a confirmed meter excursion and estimate a conditional control action."""
    ceiling_kw = alert["threshold_kw"]
    intervals = [
        (point["power_kw"], min(point["power_kw"], ceiling_kw), point["duration_s"] / 3600)
        for point in alert["readings"]
    ]
    observed_kwh = sum(power * hours for power, _, hours in intervals)
    projected_kwh = sum(power * hours for _, power, hours in intervals)
    return {
        "causes": [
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
