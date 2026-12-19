"""Hierarchical meter reporting over the same interval engine as the live Twin."""
from datetime import datetime, timedelta
from dataclasses import replace
from collections import defaultdict
from math import ceil
import json

from .billing import IST, month_bounds
from .simulation import INTERVAL_SECONDS as STEP, OFFSET_SECONDS, room_reading, shift_affects


def bounds(now, days, first=None, last=None, oldest=0):
    current = now.astimezone(IST).date()
    month = month_bounds(int(now.timestamp()))[0]
    first = first or (current - timedelta(days=days-1))
    last = last or current
    if first > last or last > current or (last - first).days >= 31:
        raise ValueError("Choose up to 31 days inside the available simulation month.")
    left = int(datetime.combine(first, datetime.min.time(), IST).timestamp())
    right = min(now.timestamp(), datetime.combine(last + timedelta(days=1), datetime.min.time(), IST).timestamp())
    if right < max(month, oldest):
        raise ValueError("Choose up to 31 days inside the available simulation month.")
    return max(left, month, oldest), right


def groups(meta):
    building = meta.get("building", "Main building")
    floor = meta.get("floor", 1)
    return [
        ("site", "Entire site", "site"),
        ("building:" + building, building, "building"),
        ("floor:" + json.dumps([building, floor], ensure_ascii=False), f"{building} · Floor {floor}", "floor"),
        ("room:" + meta["id"], f'{meta["name"]} · {building} · Floor {floor}', "room"),
    ]


def report(periods, start, end, current, now, tariff, events, shifts, forecast, projected, tracked=None):
    step = 3600 if end - start <= 86400 else 86400
    totals = {}
    def register(key, label, kind):
        if key not in totals:
            totals[key] = {"id": key, "name": label, "kind": kind, "current_kw": 0., "energy_kwh": 0.,
                           "cost_inr": 0., "peak_kw": 0., "avoidable_kwh": 0., "series": {}, "forecast_peak_kw": 0., "forecast": []}
        totals[key]["name"] = label

    def prepare(period):
        metadata = {r["id"]: r for r in period.metadata}
        inputs = []
        for room in period.rooms:
            keys = groups(metadata[room.id])
            for key, label, kind in keys:
                register(key, label, kind)
            loads = tuple(e for e in events if e.room_id == room.id)
            quiet = tuple(replace(e, extra_kw=0) for e in loads)
            moves = tuple(s for s in shifts if shift_affects(s, room.id))
            inputs.append((room, [k for k, _, _ in keys], loads, quiet, moves))
        return inputs

    for i, period in enumerate(periods):
        stop = min(end, periods[i+1].first if i+1 < len(periods) else end)
        inputs = prepare(period)
        for stamp in range(period.first, ceil(stop / STEP) * STEP, STEP):
            duration = min(STEP, stop - stamp)
            if duration <= 0:
                break
            tick = stamp // STEP
            slot = (stamp + OFFSET_SECONDS) // step * step - OFFSET_SECONDS
            price = tariff.rate_paise((stamp + OFFSET_SECONDS) % 86400 // 60) / 100
            sums = defaultdict(lambda: [0., 0.])
            for room, keys, loads, quiet, moves in inputs:
                kw = room_reading(period.sector, room, tick, loads, moves).power_kw
                baseline = room_reading(period.sector, room, tick, quiet, moves).power_kw if loads else kw
                for key in keys:
                    sums[key][0] += kw
                    sums[key][1] += max(0., kw - baseline)
            for key, (kw, extra) in sums.items():
                item = totals[key]
                energy = kw * duration / 3600
                item["energy_kwh"] += energy
                item["cost_inr"] += energy * price
                item["peak_kw"] = max(item["peak_kw"], kw)
                item["avoidable_kwh"] += extra * duration / 3600
                point = item["series"].setdefault(slot, {"start": slot, "energy_kwh": 0., "duration_s": 0.})
                point["energy_kwh"] += energy
                # Each scope has one concurrent aggregate for this interval.
                point["duration_s"] += duration
    current_inputs = prepare(current)
    tick = int(now.timestamp()) // STEP
    for room, keys, loads, _, moves in current_inputs:
        kw = room_reading(current.sector, room, tick, loads, moves).power_kw
        for key in keys:
            totals[key]["current_kw"] += kw
    for hour in forecast:
        sums = defaultdict(float)
        for room, keys, *_ in current_inputs:
            for key in keys:
                sums[key] += hour["rooms_kw"][room.id]
        for key, kw in sums.items():
            item = totals[key]
            item["forecast"].append({"start": int(datetime.fromisoformat(hour["starts_at"]).timestamp()), "kw": kw})
            if kw > item["forecast_peak_kw"]:
                item["forecast_peak_kw"] = kw
                item["forecast_peak_at"] = hour["starts_at"]
    for item in totals.values():
        item["series"] = list(item["series"].values())
        for point in item["series"]:
            point["avg_kw"] = point["energy_kwh"] * 3600 / point["duration_s"]
    return {"site": current.name, "virtual_ts": now.isoformat(), "start": start, "end": end,
            "earliest": month_bounds(int(now.timestamp()))[0], "tracked_from": tracked,
            "bucket_seconds": step, "tariff": tariff.view(), "projected_month": projected,
            "locations": list(totals.values())}


def preset_report(sector, now, days, first, last, tariff, events=(), projected=None):
    from .simulation import PRESETS
    from .room_forecast import room_forecast
    from .twin_history import Period
    from .site_billing import monthly_site_bill
    start, end = bounds(now, days, first, last)
    name, rooms = PRESETS[sector]
    metadata = [{"id": r.id, "name": r.name} for r in rooms]
    period = Period(start, name, sector, rooms, metadata, tariff)
    forecast = room_forecast(name, sector, rooms, now)
    if projected is None:
        projected = monthly_site_bill(name, sector, rooms, int(now.timestamp()) // STEP * STEP,
                                      tariff, events=events)["month_end"]
    return report([period], start, end, period, now, tariff, events, (), forecast["hours"], projected)
