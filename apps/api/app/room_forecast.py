"""Hourly demand under the current operating schedule, using synthetic room history."""
from functools import lru_cache

from .forecast import HISTORY_HOURS, HOUR, TEST_HOURS, fit_intraday, fit_forecast, hour_start
from .simulation import INTERVAL_SECONDS, Room, room_reading


@lru_cache(maxsize=256)
def _room_models(sector: str, room: Room, cutoff: int, seed=None):
    intervals = HOUR // INTERVAL_SECONDS
    history = []
    for start in range(cutoff - HISTORY_HOURS * HOUR, cutoff, HOUR):
        first = start // INTERVAL_SECONDS
        mean_kw = sum(room_reading(sector, room, tick, seed=seed).power_kw
                      for tick in range(first, first + intervals)) / intervals
        history.append((start, mean_kw))
    return fit_forecast(history, cutoff + HOUR), fit_intraday(history)


def room_forecast_evaluation(sector, room, cutoff):
    return _room_models(sector, room, cutoff)[0]["evaluation"]


def room_calendar_profile(sector, room, cutoff):
    return _room_models(sector, room, cutoff)[1]


def room_forecast(name, sector, rooms, now, footprints=None):
    cutoff = hour_start(now.timestamp())
    metadata, hours = [], []
    for room in rooms:
        result, _ = _room_models(sector, room, cutoff)
        scores = result["evaluation"]
        item = {"id": room.id, "name": room.name, "mae_kw": scores["model"]["mae_kw"],
                "baseline_mae_kw": scores["baseline"]["mae_kw"]}
        if footprints and room.id in footprints:
            item["footprint"] = footprints[room.id]
        metadata.append(item)
        if not hours:
            hours = [{"starts_at": h["starts_at"], "ends_at": h["ends_at"], "rooms_kw": {}, "total_kw": 0.0}
                     for h in result["hours"]]
        for hour, prediction in zip(hours, result["hours"]):
            kw = prediction["predicted_kw"]
            hour["rooms_kw"][room.id] = kw
            hour["total_kw"] += kw
    return {"site_name": name, "virtual_ts": now.isoformat(), "rooms": metadata,
            "hours": hours, "test_hours": TEST_HOURS}
