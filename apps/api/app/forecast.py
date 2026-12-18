from collections import defaultdict
from datetime import datetime, timezone
from functools import lru_cache
from math import sqrt
from statistics import median
from typing import Sequence

from .simulation import INTERVAL_SECONDS, OFFSET_SECONDS, PRESETS, LoadEvent, room_reading

HOUR = 3600
HORIZON = 24
TRAIN_HOURS = 28 * HORIZON
TEST_HOURS = 7 * HORIZON
HISTORY_HOURS = TRAIN_HOURS + TEST_HOURS
WEEK_HOURS = 7 * HORIZON
DEFAULT_LIMIT_KW = 14


def hour_start(timestamp: float) -> int:
    return int((timestamp + OFFSET_SECONDS) // HOUR) * HOUR - OFFSET_SECONDS


def _iso(seconds: int) -> str:
    return datetime.fromtimestamp(seconds, timezone.utc).isoformat()


def calendar_slot(start: int):
    day, second = divmod(start + OFFSET_SECONDS, 86400)
    return ((day + 3) % 7 >= 5, second // HOUR)


@lru_cache(maxsize=4096)
def _normal_hour(sector: str, start: int) -> float:
    return _meter_hour(sector, start, ())


def _meter_hour(sector: str, start: int, events: tuple[LoadEvent, ...]) -> float:
    rooms = PRESETS[sector][1]
    interval_count = HOUR // INTERVAL_SECONDS
    first_tick = start // INTERVAL_SECONDS
    return sum(
        room_reading(sector, room, tick, events).power_kw
        for tick in range(first_tick, first_tick + interval_count)
        for room in rooms
    ) / interval_count


def meter_history(sector: str, cutoff: int, events: tuple[LoadEvent, ...]) -> list[tuple[int, float]]:
    history = []
    for start in range(cutoff - HISTORY_HOURS * HOUR, cutoff, HOUR):
        relevant = tuple(event for event in events if event.start_s < start + HOUR and event.end_s > start)
        kw = _meter_hour(sector, start, relevant) if relevant else _normal_hour(sector, start)
        history.append((start, kw))
    return history


def fit_intraday(history: Sequence[tuple[int, float]]):
    bins = defaultdict(list)
    for start, kw in history:
        bins[calendar_slot(start)].append(kw)
    return {slot: median(values) for slot, values in bins.items()}


def _accuracy(actual: Sequence[float], predicted: Sequence[float]) -> dict:
    errors = [abs(value - prediction) for value, prediction in zip(actual, predicted)]
    total = sum(actual)
    return {
        "mae_kw": sum(errors) / len(errors),
        "rmse_kw": sqrt(sum(error ** 2 for error in errors) / len(errors)),
        "wape_pct": 100 * sum(errors) / total if total > 0 else None,
    }


def fit_forecast(history: Sequence[tuple[int, float]], starts_at: int) -> dict:
    training = history[:-TEST_HOURS]
    test = history[-TEST_HOURS:]
    held_out_model = fit_intraday(training)
    prior_week = dict(training)
    actual = [kw for _, kw in test]
    model_test = [held_out_model[calendar_slot(start)] for start, _ in test]
    baseline_test = [prior_week[start - WEEK_HOURS * HOUR] for start, _ in test]
    model = fit_intraday(history)
    observed = dict(history)
    hours = [{
        "starts_at": _iso(start),
        "ends_at": _iso(start + HOUR),
        "predicted_kw": model[calendar_slot(start)],
        "baseline_kw": observed[start - WEEK_HOURS * HOUR],
    } for start in range(starts_at, starts_at + HORIZON * HOUR, HOUR)]
    return {
        "hours": hours,
        "peak": max(hours, key=lambda hour: hour["predicted_kw"]),
        "evaluation": {
            "train_hours": len(training),
            "test_hours": len(test),
            "test_starts_at": _iso(test[0][0]),
            "test_ends_at": _iso(test[-1][0] + HOUR),
            "model": _accuracy(actual, model_test),
            "baseline": _accuracy(actual, baseline_test),
        },
    }


def predicted_breaches(hours: Sequence[dict], limit_kw: float) -> list[dict]:
    alerts = []
    current = None
    for hour in hours:
        if hour["predicted_kw"] <= limit_kw:
            current = None
            continue
        if current is not None and current["ends_at"] == hour["starts_at"]:
            current["ends_at"] = hour["ends_at"]
            current["peak_kw"] = max(current["peak_kw"], hour["predicted_kw"])
        else:
            current = {
                "id": f'forecast-limit:{hour["starts_at"]}',
                "starts_at": hour["starts_at"],
                "ends_at": hour["ends_at"],
                "peak_kw": hour["predicted_kw"],
            }
            alerts.append(current)
    return alerts
