from datetime import datetime, timezone

from .alerts import STANDBY_MARGIN_KW
from .simulation import INTERVAL_SECONDS, PRESETS, LoadEvent, room_reading


def compare_correction(sector: str, event: LoadEvent, start_s: int, end_s: int, rate: float) -> dict:
    room = next(room for room in PRESETS[sector][1] if room.id == event.room_id)
    threshold_kw = room.base_kw + STANDBY_MARGIN_KW
    intervals = [
        (room_reading(sector, room, tick, (event,)), room_reading(sector, room, tick))
        for tick in range(start_s // INTERVAL_SECONDS, end_s // INTERVAL_SECONDS)
    ]

    def metrics(readings):
        powers = [reading.power_kw for reading in readings]
        kwh = sum(powers) * INTERVAL_SECONDS / 3600
        return {
            "energy_kwh": kwh,
            "peak_kw": max(powers),
            "cost_inr": kwh * rate,
            "above_threshold_minutes": sum(power > threshold_kw for power in powers) * INTERVAL_SECONDS // 60,
        }

    original = metrics(point for point, _ in intervals)
    corrected = metrics(point for _, point in intervals)
    return {
        "room_name": room.name,
        "threshold_kw": threshold_kw,
        "standby_kw": room.base_kw,
        "rate_inr_per_kwh": rate,
        "original": original,
        "corrected": corrected,
        "avoided_kwh": original["energy_kwh"] - corrected["energy_kwh"],
        "avoided_inr": original["cost_inr"] - corrected["cost_inr"],
        "readings": [{
            "starts_at": datetime.fromtimestamp(original_point.start_s, timezone.utc).isoformat(),
            "original_kw": original_point.power_kw,
            "corrected_kw": corrected_point.power_kw,
        } for original_point, corrected_point in intervals],
    }
