from datetime import datetime, timezone

from .alerts import STANDBY_MARGIN_KW
from .billing import Tariff
from .simulation import INTERVAL_SECONDS, OFFSET_SECONDS, PRESETS, LoadEvent, Room, room_reading


def _compare_window(sector, room, event, start_s, end_s, rate_at, threshold_kw=None):
    if threshold_kw is None:
        threshold_kw = room.base_kw + STANDBY_MARGIN_KW
    hours = INTERVAL_SECONDS / 3600
    readings = []
    for stamp in range(start_s, end_s, INTERVAL_SECONDS):
        tick = stamp // INTERVAL_SECONDS
        readings.append({
            "starts_at": datetime.fromtimestamp(stamp, timezone.utc).isoformat(),
            "original_kw": room_reading(sector, room, tick, (event,)).power_kw,
            "corrected_kw": room_reading(sector, room, tick).power_kw,
            "rate_inr_per_kwh": rate_at(stamp),
        })

    def metrics(column):
        powers = [reading[column] for reading in readings]
        return {
            "energy_kwh": sum(powers) * hours,
            "peak_kw": max(powers),
            "cost_inr": sum(point[column] * point["rate_inr_per_kwh"] * hours for point in readings),
            "above_threshold_minutes": sum(power > threshold_kw for power in powers) * INTERVAL_SECONDS // 60,
        }

    original = metrics("original_kw")
    corrected = metrics("corrected_kw")
    return {
        "room_name": room.name,
        "threshold_kw": threshold_kw,
        "standby_kw": room.base_kw,
        "original": original,
        "corrected": corrected,
        "avoided_kwh": original["energy_kwh"] - corrected["energy_kwh"],
        "avoided_inr": original["cost_inr"] - corrected["cost_inr"],
        "readings": readings,
    }


def compare_correction(sector: str, event: LoadEvent, start_s: int, end_s: int, rate: float) -> dict:
    room = next(room for room in PRESETS[sector][1] if room.id == event.room_id)
    return {**_compare_window(sector, room, event, start_s, end_s, lambda _: rate), "rate_inr_per_kwh": rate}


def compare_site_correction(sector: str, room: Room, event: LoadEvent, start_s: int, end_s: int,
                            tariff: Tariff, threshold_kw=None) -> dict:
    def rate_at(stamp):
        local_minute = (stamp + OFFSET_SECONDS) % 86400 // 60
        return tariff.rate_paise(local_minute) / 100

    return _compare_window(sector, room, event, start_s, end_s, rate_at, threshold_kw)
