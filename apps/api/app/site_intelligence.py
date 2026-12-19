"""Room and site intelligence over completed intervals of the signed-in simulation."""
from collections import defaultdict
from datetime import datetime, timezone
from functools import lru_cache
from math import ceil
from pathlib import Path
from statistics import median
import json

from .forecast import HOUR, calendar_slot, hour_start
from .room_forecast import room_calendar_profile, room_forecast_evaluation, room_forecast
from .schedule_preview import apply_approved_forecast
from .simulation import INTERVAL_SECONDS, room_load_components, room_reading, shift_affects
from .submetering import STEPS_PER_DAY as DAY, TEST_DAYS, TRAIN_DAYS, _estimate, _local_day_slot, _slot

HOUSEHOLD = json.loads(Path(__file__).with_name("household_evaluation.json").read_text(encoding="utf-8"))


def timestamp(tick):
    return datetime.fromtimestamp(tick * INTERVAL_SECONDS, timezone.utc).isoformat()


def percentile(values, fraction):
    return sorted(values)[max(0, ceil(len(values) * fraction) - 1)]


def _labels(sector, specs, tick, size):
    """Synthetic calibration labels from device ratings; used only before the live comparison."""
    groups = [0.] * size
    for room, equipment in specs:
        standby, work, _ = room_load_components(sector, room, tick)
        for index, base_fraction, active_fraction in equipment:
            groups[index] += standby * base_fraction + work * active_fraction
    return tuple(groups)


@lru_cache(maxsize=3)
def calibration(sector, specs, size, end):
    train_start = end - (TRAIN_DAYS + TEST_DAYS) * DAY
    split = end - TEST_DAYS * DAY
    examples = defaultdict(list)
    previous = sum(_labels(sector, specs, train_start - 1, size))
    for tick in range(train_start, split):
        truth = _labels(sector, specs, tick, size)
        total = sum(truth)
        examples[_slot(tick)].append((total, previous, truth))
        previous = total
    references = {}
    for key, rows in examples.items():
        powers = [r[0] for r in rows]
        typical = median(powers)
        references[key] = (typical, max(max(powers), typical + max(.35, typical * .10)),
                           tuple(median(g) for g in zip(*(r[2] for r in rows))))
    errors = [[] for _ in range(size + 1)]
    tp = fp = fn = normal_streak = test_streak = 0
    for tick in range(split, end):
        truth = _labels(sector, specs, tick, size)
        total = sum(truth)
        known, residual = _estimate(examples, total, previous, tick)
        for bucket, actual, predicted in zip(errors, (*truth, 0), (*known, residual)):
            bucket.append(abs(actual - predicted))
        # Separate stress evaluation. Score complete 15-minute blocks and keep
        # injected labels outside both the detector and load estimator.
        offset = tick - split
        if offset % 3 == 0:
            normal_streak = test_streak = 0
        injected = (offset // 3) % 13 == 0
        reference, upper, _ = references[_slot(tick)]
        stress = total + (max(.8, .20 * reference) if injected else 0)
        normal_streak = normal_streak + 1 if total > upper else 0
        test_streak = test_streak + 1 if stress > upper else 0
        if offset % 3 == 2:
            fp += int(normal_streak == 3) + int(test_streak == 3 and not injected)
            tp += int(test_streak == 3 and injected)
            fn += int(test_streak != 3 and injected)
        previous = total
    return examples, references, [(sum(e) / len(e), percentile(e, .90)) for e in errors], {
        "tp": tp, "fp": fp, "fn": fn, "precision": tp / (tp + fp) if tp + fp else None,
        "recall": tp / (tp + fn) if tp + fn else None}


def pattern(values, threshold):
    """Count observed starts; exclude partial edge cycles from duration and startup shape."""
    active = [v > threshold for v in values]
    starts = [i for i in range(1, len(values)) if active[i] and not active[i - 1]]
    durations, shapes = [], [[], [], []]
    for s in starts:
        end = s + 1
        while end < len(values) and active[end]:
            end += 1
        if end < len(values):
            durations.append((end - s) * 5)
        for k in range(min(3, end - s)):
            shapes[k].append(values[s + k] - values[s - 1])
    operating = [v for v, on in zip(values, active) if on]
    return {"starts": len(starts), "active_min": len(operating) * 5,
            "duration_min": median(durations) if durations else None,
            "startup_kw": [median(points) if points else None for points in shapes],
            "intensity_kw": sum(operating) / len(operating) if operating else None}


def demand_outlook(name, sector, rooms, now, shifts):
    hourly = room_forecast(name, sector, rooms, now)
    cutoff = hour_start(now.timestamp())
    profiles = {r.id: room_calendar_profile(sector, r, cutoff) for r in rooms}
    daily = []
    for day in range(30):
        first = cutoff + HOUR + day * 24 * HOUR
        if day == 0:
            block = hourly
        else:
            points = []
            for stamp in range(first, first + 24 * HOUR, HOUR):
                slot = calendar_slot(stamp)
                powers = {key: profile[slot] for key, profile in profiles.items()}
                points.append({"starts_at": datetime.fromtimestamp(stamp, timezone.utc).isoformat(),
                               "rooms_kw": powers, "total_kw": sum(powers.values())})
            block = {"hours": points}
        if any(s.start < first + 24 * HOUR and s.end + s.delay > first for s in shifts):
            apply_approved_forecast(block, sector, rooms, shifts)
        values = [h["total_kw"] for h in block["hours"]]
        daily.append({"start": block["hours"][0]["starts_at"], "energy_kwh": sum(values), "peak_kw": max(values)})
    return [{"start": h["starts_at"], "kw": h["total_kw"]} for h in hourly["hours"]], daily


def analyze(name, sector, inventory, rooms, now, events, shifts):
    cutoff = int(now.timestamp()) // INTERVAL_SECONDS
    # The 48-hour consumption comparison must be entirely after the holdout.
    fit_end = cutoff - _local_day_slot(cutoff)[1] - 2 * DAY
    names = sorted({e.name for r in rooms for e in inventory[r.id][1]})
    index = {name: i for i, name in enumerate(names)}
    specs = tuple((r, tuple((index[e.name], e.standby_kw / r.base_kw if r.base_kw else 0.,
                             e.additional_kw / r.active_kw if r.active_kw else 0.) for e in inventory[r.id][1])) for r in rooms)
    examples, refs, errors, detection = calibration(sector, specs, len(names), fit_end)
    inputs = [(r, tuple(e for e in events if e.room_id == r.id), tuple(s for s in shifts if shift_affects(s, r.id))) for r in rooms]
    history = []
    for tick in range(cutoff - 2 * DAY - 1, cutoff):
        total = sum(room_reading(sector, r, tick, loads, moves).power_kw for r, loads, moves in inputs)
        history.append(total)
    previous_estimates = []
    for i, tick in enumerate(range(cutoff - 2 * DAY, cutoff - DAY)):
        known, residual = _estimate(examples, history[i + 1], history[i], tick)
        previous_estimates.append((*known, residual))
    recent = history[-DAY:]
    estimated, normal, typical, limits = [], [], [], []
    for i, tick in enumerate(range(cutoff - DAY, cutoff)):
        known, residual = _estimate(examples, recent[i], history[DAY + i], tick)
        estimated.append((*known, residual))
        baseline, upper, labels = refs[_slot(tick)]
        # Adjust the comparison envelope for documented moves only. The load
        # split itself still receives just two aggregate readings and the slot.
        delta = sum(room_reading(sector, r, tick, shifts=moves).power_kw - room_reading(sector, r, tick).power_kw
                    for r, _, moves in inputs if moves)
        typical.append(max(0., baseline + delta))
        limits.append(max(0., upper + delta))
        normal.append((*labels, 0.))
    groups = []
    for i, group_name in enumerate([*names, "Unknown residual"]):
        values = [g[i] for g in estimated]
        norm = [g[i] for g in normal]
        devices = [e for r in rooms for e in inventory[r.id][1] if i < len(names) and e.name == names[i]]
        threshold = sum(e.standby_kw for e in devices) * 1.08 + max(.05, sum(e.additional_kw for e in devices) * .12)
        previous = [v[i] for v in previous_estimates]
        groups.append({"name": group_name, "previous": pattern(previous, threshold), "previous_kwh": sum(previous) / 12, "kw": values[-1], "mae": errors[i][0], "p90": errors[i][1],
                       "latest_normal_kw": norm[-1],
                       "profile": [{"start": timestamp(cutoff - DAY + j),
                                    "kw": sum(values[j:j + 12]) / 12,
                                    "normal_kw": sum(norm[j:j + 12]) / 12,
                                    "previous_kw": sum(previous[j:j + 12]) / 12}
                                   for j in range(0, DAY, 12)],
                       "energy_kwh": sum(values) / 12, "normal_kwh": sum(norm) / 12,
                       "threshold_kw": threshold, "observed": pattern(values, threshold), "normal": pattern(norm, threshold)})
    streak = longest = 0
    episodes = []
    for i, (kw, upper) in enumerate(zip(recent, limits)):
        streak = streak + 1 if kw > upper else 0
        longest = max(streak, longest)
        if streak >= 3 and (i + 1 == DAY or recent[i + 1] <= limits[i + 1]):
            episodes.append({"start": timestamp(cutoff - DAY + i - streak + 1), "minutes": streak * 5})
    forecast, outlook = demand_outlook(name, sector, rooms, now, shifts)
    scores = [{"name": r.name, **room_forecast_evaluation(sector, r, hour_start(now.timestamp()))} for r in rooms]
    matched = [row[0] for row in examples[_slot(cutoff - 1)]]
    support = {"samples": len(matched), "neighbors": min(5, len(matched)), "min_kw": min(matched),
               "max_kw": max(matched), "in_range": min(matched) <= recent[-1] <= max(matched)}
    return {"site": name, "support": support, "as_of": timestamp(cutoff), "interval_start": timestamp(cutoff - 1),
            "rooms": [{"id": key, "name": room_name} for key, (room_name, _) in inventory.items()], "aggregate_kw": recent[-1], "groups": groups,
            "energy_kwh": sum(recent) / 12, "previous_kwh": sum(history[1:DAY + 1]) / 12, "peak_kw": max(recent),
            "daily": [{"start": timestamp(cutoff - DAY + i), "kw": sum(recent[i:i+12]) / 12,
                       "previous_kw": sum(history[i+1:i+13]) / 12, "normal_kw": sum(typical[i:i+12]) / 12}
                      for i in range(0, DAY, 12)],
            "fingerprint": {"streak_min": streak * 5, "longest_min": longest * 5, "episodes": episodes,
                            "normal_kwh": sum(typical) / 12, "known_shifts": sum(1 for s in shifts if s.start < cutoff * 300
                               and s.end + s.delay > (cutoff - DAY) * 300 and any(shift_affects(s, r.id) for r in rooms))},
            "performance": {"test_samples": TEST_DAYS * DAY, "test_start": timestamp(fit_end - TEST_DAYS * DAY),
                            "test_end": timestamp(fit_end), "training_days": TRAIN_DAYS, "detection": detection,
                            "household": HOUSEHOLD, "forecasts": scores},
            "forecast": forecast, "outlook": outlook}
