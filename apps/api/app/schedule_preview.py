"""Compare moving one complete room operating window within a forecast day."""
from copy import deepcopy
from datetime import datetime, timezone
from itertools import groupby
from functools import lru_cache

from .forecast import HOUR
from .simulation import INTERVAL_SECONDS, OFFSET_SECONDS, shift_affects, is_scheduled, room_load_components, shifted_work

STEPS = HOUR // INTERVAL_SECONDS


@lru_cache(maxsize=8192)
def forecast_hour_parts(room, sector, stamp, predicted_kw):
    first = stamp // INTERVAL_SECONDS
    parts = [room_load_components(sector, room, first + i) for i in range(STEPS)]
    total = sum(base + work for base, work, _ in parts)
    scale = predicted_kw * STEPS / total if total else 0
    return tuple((base * scale, work * scale) for base, work, _ in parts)


def _interval_loads(room, sector, forecast, start):
    standby, active = [], []
    for hour_index, hour in enumerate(forecast["hours"]):
        parts = forecast_hour_parts(room, sector, start + hour_index * HOUR, hour["rooms_kw"][room.id])
        standby.extend(base for base, _ in parts)
        active.extend(work for _, work in parts)
    return standby, active


def _hourly(loads):
    return [sum(loads[i:i + STEPS]) / STEPS for i in range(0, len(loads), STEPS)]


def apply_approved_forecast(forecast, sector, rooms, shifts):
    """Reconcile room and site forecasts to dated exceptions while retaining intrahour work."""
    start = int(datetime.fromisoformat(forecast["hours"][0]["starts_at"]).timestamp())
    profiles = {}
    for room in rooms:
        standby, active = _interval_loads(room, sector, forecast, start)
        matching = [s for s in shifts if shift_affects(s, room.id) and s.end + s.delay > start and s.start < start + 86400]
        if matching:
            active = [shifted_work(sector, room, start // INTERVAL_SECONDS + i, work, matching, forecast=True)
                      for i, work in enumerate(active)]
            for h, kw in zip(forecast["hours"], _hourly([a + b for a, b in zip(active, standby)])):
                h["rooms_kw"][room.id] = kw
                h["total_kw"] = sum(h["rooms_kw"].values())
        profiles[room.id] = standby, active
    return profiles


def schedule_rank(metrics, delay, objective, target_peak_kw=None):
    peak, cost = round(metrics["peak_kw"], 6), round(metrics["cost_inr"], 2)
    if target_peak_kw is not None:
        if metrics["peak_kw"] <= target_peak_kw:
            return (0, delay, peak, cost)
        return (1, peak, delay, cost)
    return (cost, peak, delay) if objective == "cost" else (peak, cost, delay)


def find_schedule(forecast, sector, rooms, max_delay, objective, tariff,
                  shifts=(), *, blocked=(), target_peak_kw=None):
    plans = (schedule_preview(deepcopy(forecast) if shifts else forecast, sector, rooms, room,
                              max_delay, objective, tariff, shifts, blocked=blocked,
                              target_peak_kw=target_peak_kw) for room in rooms)
    result = min(plans, key=lambda plan: schedule_rank(
        plan["proposed"], (plan["change"] or {}).get("delay_minutes", 0), objective, target_peak_kw))
    return {**result, "rooms_considered": len(rooms)}


def schedule_preview(forecast, sector, rooms, selected, max_delay, objective, tariff, shifts=(), *, deadline=None, blocked=(), target_peak_kw=None):
    start = int(datetime.fromisoformat(forecast["hours"][0]["starts_at"]).timestamp())
    count = len(forecast["hours"]) * STEPS
    stamps = [start + i * INTERVAL_SECONDS for i in range(count)]
    rates = [tariff.rate_paise((s + OFFSET_SECONDS) % 86400 // 60) / 100 for s in stamps]
    total = [0.0] * count
    profiles = apply_approved_forecast(forecast, sector, rooms, shifts)
    for room in rooms:
        standby, active = profiles[room.id]
        total = [previous + base + work for previous, base, work in zip(total, standby, active)]
        if room.id == selected.id:
            flexible = active

    def metrics(loads):
        return {"energy_kwh": sum(loads) / STEPS, "peak_kw": max(_hourly(loads)),
                "cost_inr": sum(load * rate for load, rate in zip(loads, rates)) / STEPS}

    base = metrics(total)
    best_rank = schedule_rank(base, 0, objective, target_peak_kw)
    proposed, change, best_delta = base, None, [0.0] * count
    occupied = [is_scheduled(selected, stamp) for stamp in stamps]
    reserved = [any(shift_affects(s, selected.id) and s.start <= stamp < s.end + s.delay for s in shifts)
                for stamp in stamps]
    for i, stamp in enumerate(stamps):
        if any(left < stamp + INTERVAL_SECONDS and right > stamp for left, right in blocked):
            reserved[i] = True

    def iso(index):
        return datetime.fromtimestamp(start + index * INTERVAL_SECONDS, timezone.utc).isoformat()

    for operating, indices in groupby(range(count), key=occupied.__getitem__):
        block = list(indices)
        if not operating or any(reserved[i] for i in block) or not any(flexible[i] for i in block):
            continue
        first, end = block[0], block[-1] + 1
        if first == 0 and is_scheduled(selected, start - INTERVAL_SECONDS):
            continue
        if end == count and is_scheduled(selected, start + count * INTERVAL_SECONDS):
            continue
        for delay in range(1, min(max_delay * STEPS, count - end) + 1):
            if deadline is not None and start + (end + delay) * INTERVAL_SECONDS > deadline:
                break
            if occupied[end + delay - 1] or reserved[end + delay - 1]:
                break
            delta = [0.0] * count
            for i in block:
                delta[i] -= flexible[i]
                delta[i + delay] += flexible[i]
            result = metrics([load + diff for load, diff in zip(total, delta)])
            score = schedule_rank(result, delay, objective, target_peak_kw)
            if score < best_rank:
                best_rank, proposed, best_delta = score, result, delta
                change = {"from_start": iso(first), "from_end": iso(end),
                          "to_start": iso(first + delay), "to_end": iso(end + delay),
                          "delay_minutes": delay * INTERVAL_SECONDS // 60}

    return {"forecast": forecast, "room_id": selected.id, "change": change, "baseline": base,
            "proposed": proposed, "hourly_delta_kw": _hourly(best_delta)}
