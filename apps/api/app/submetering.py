from collections import defaultdict
from datetime import datetime, timezone
from functools import lru_cache
from math import cos, pi
from statistics import median

from .simulation import INTERVAL_SECONDS, OFFSET_SECONDS, PRESETS, LoadEvent, room_load_components, room_reading

GROUPS = ("Cooling", "Lighting", "Computers & equipment", "Standby")
STEPS_PER_DAY = 86400 // INTERVAL_SECONDS
STEPS_PER_HOUR = 3600 // INTERVAL_SECONDS
TRAIN_DAYS = 14
TEST_DAYS = 7
EXCESS_FLOOR_KW = 0.35


def _local_day_slot(tick: int) -> tuple[int, int]:
    return divmod(tick + OFFSET_SECONDS // INTERVAL_SECONDS, STEPS_PER_DAY)


def _slot(tick: int) -> tuple[bool, int]:
    day, step = _local_day_slot(tick)
    return (day + 3) % 7 >= 5, step


def _campus_training_labels(tick: int) -> tuple[float, ...]:
    """Private labels for the clean demo run. Never called by live inference."""
    _, step = _local_day_slot(tick)
    cooling_modifier = 0.07 * cos((step / STEPS_PER_HOUR - 15) * pi / 12)
    cooling = lighting = equipment = standby = 0.0
    shares = {"classroom": (.57, .23), "lab": (.32, .15), "library": (.48, .32)}
    for room in PRESETS["education"][1]:
        base, active, _ = room_load_components("education", room, tick)
        cooling_share, lighting_share = shares[room.id]
        cooling_kw = active * (cooling_share + cooling_modifier)
        lighting_kw = active * lighting_share
        cooling += cooling_kw
        lighting += lighting_kw
        equipment += active - cooling_kw - lighting_kw
        standby += base
    return cooling, lighting, equipment, standby


def _estimate(examples, total_kw: float, previous_kw: float, tick: int) -> tuple[tuple[float, ...], float]:
    # Compare only like-for-like five-minute periods and weekday/weekend schedules.
    neighbors = sorted(examples[_slot(tick)], key=lambda item:
        abs(item[0] - total_kw) + 0.35 * abs(item[1] - previous_kw)
    )[:5]
    typical_loads = tuple(median(example[2][index] for example in neighbors)
                          for index in range(len(neighbors[0][2])))
    expected = sum(typical_loads)
    scale = min(1.0, total_kw / expected) if expected else 0.0
    loads = tuple(load * scale for load in typical_loads)
    return loads, max(0.0, total_kw - sum(loads))


@lru_cache(maxsize=4)
def _model(day_start: int):
    training_start = day_start - (TRAIN_DAYS + TEST_DAYS) * STEPS_PER_DAY
    test_start = day_start - TEST_DAYS * STEPS_PER_DAY
    examples = defaultdict(list)
    previous = sum(_campus_training_labels(training_start - 1))
    for tick in range(training_start, test_start):
        truth = _campus_training_labels(tick)
        total = sum(truth)
        examples[_slot(tick)].append((total, previous, truth))
        previous = total

    errors = [0.0] * (len(GROUPS) + 1)
    for tick in range(test_start, day_start):
        truth = _campus_training_labels(tick)
        total = sum(truth)
        predicted, unknown = _estimate(examples, total, previous, tick)
        for index, (estimate, actual) in enumerate(zip((*predicted, unknown), (*truth, 0))):
            errors[index] += abs(estimate - actual)
        previous = total
    test_count = TEST_DAYS * STEPS_PER_DAY
    return examples, tuple(error / test_count for error in errors)


def _normal(examples, tick: int) -> tuple[float, tuple[float, ...], float]:
    entries = examples[_slot(tick)]
    totals = sorted(item[0] for item in entries)
    typical = median(totals)
    groups = tuple(median(item[2][index] for item in entries) for index in range(len(GROUPS)))
    return typical, groups, max(totals[-1], typical + EXCESS_FLOOR_KW)


def analyze_campus(now: datetime, events: tuple[LoadEvent, ...]) -> dict:
    cutoff = int(now.timestamp()) // INTERVAL_SECONDS
    _, step = _local_day_slot(cutoff)
    examples, errors = _model(cutoff - step)
    rooms = PRESETS["education"][1]
    recent = []

    def total_at(tick: int) -> float:
        return sum(room_reading("education", room, tick, events).power_kw for room in rooms)

    previous = total_at(cutoff - STEPS_PER_HOUR - 1)
    for tick in range(cutoff - STEPS_PER_HOUR, cutoff):
        total = total_at(tick)
        loads, unknown = _estimate(examples, total, previous, tick)
        typical, normal_groups, upper = _normal(examples, tick)
        recent.append((tick, total, loads, unknown, typical, normal_groups, upper))
        previous = total

    streak = 0
    for point in reversed(recent):
        if point[1] <= point[6]:
            break
        streak += 1
    latest = recent[-1]

    def timestamp(tick: int) -> str:
        return datetime.fromtimestamp(tick * INTERVAL_SECONDS, timezone.utc).isoformat()

    latest_loads = (*latest[2], latest[3])
    labels = (*GROUPS, "Unknown")
    return {
        "starts_at": timestamp(latest[0]),
        "ends_at": timestamp(cutoff),
        "aggregate_kw": latest[1],
        "groups": [{
            "name": name,
            "estimated_kw": latest_loads[index],
            "held_out_mae_kw": errors[index],
        } for index, name in enumerate(labels)],
        "holdout_samples": TEST_DAYS * STEPS_PER_DAY,
        "training_days": TRAIN_DAYS,
        "fingerprint": {
            "recent_avg_kw": sum(point[1] for point in recent) / STEPS_PER_HOUR,
            "normal_avg_kw": sum(point[4] for point in recent) / STEPS_PER_HOUR,
            "above_normal_minutes": streak * INTERVAL_SECONDS // 60,
            "groups": [{
                "name": name,
                "recent_avg_kw": sum(point[2][index] for point in recent) / STEPS_PER_HOUR,
                "normal_avg_kw": sum(point[5][index] for point in recent) / STEPS_PER_HOUR,
            } for index, name in enumerate(GROUPS)],
            "intervals": [{
                "starts_at": timestamp(point[0]),
                "observed_kw": point[1],
                "normal_kw": point[4],
                "upper_reference_kw": point[6],
            } for point in recent],
        },
    }
