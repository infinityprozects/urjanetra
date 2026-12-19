"""Reconstruct paired, five-minute meter intervals with the same conditions in both branches."""
from dataclasses import dataclass, replace
import json

from .billing import Tariff, month_bounds
from .simulation import INTERVAL_SECONDS as STEP, OFFSET_SECONDS, room_reading, shift_affects
from .site_setup import SavedTariff, Site, configured_rooms

HOUR = 3600
DAY = 86400
PROFILE_KEYS = ("name", "sector", "location", "tariff")


def history_window(now, start, end):
    latest = int(now) // STEP * STEP
    earliest = month_bounds(latest)[0]
    right = latest if end is None else end
    left = max(earliest, right - HOUR) if start is None else start
    if (left % STEP or right % STEP or not earliest <= left <= right <= latest
            or right - left > DAY or (left == right and not earliest == latest == right)):
        raise ValueError("Choose completed five-minute intervals within the simulation month, up to 24 hours at a time.")
    return earliest, latest, left, right


def profile(config):
    return {**{k: config.get(k) for k in PROFILE_KEYS}, "rooms": config["rooms"]}


def _reverse_patch(old, new):
    before = {k: old.get(k) for k in PROFILE_KEYS if old.get(k) != new.get(k)}
    old_rooms = {r["id"]: r for r in old["rooms"]}
    new_rooms = {r["id"]: r for r in new["rooms"]}
    rooms = {key: old_rooms.get(key) for key in old_rooms.keys() | new_rooms.keys()
             if old_rooms.get(key) != new_rooms.get(key)}
    patch = {"fields": before, "rooms": rooms}
    if list(old_rooms) != list(new_rooms):
        patch["order"] = list(old_rooms)
    return patch


def previous_profile(current, patch):
    rooms = {r["id"]: r for r in current["rooms"]}
    for key, value in patch["rooms"].items():
        if value is None:
            rooms.pop(key, None)
        else:
            rooms[key] = value
    return {**current, **patch["fields"], "rooms": [rooms[k] for k in patch.get("order", rooms)]}


def versioned_update(current, proposed, run_id, now):
    """Keep reverse changes, never duplicating the approval ledger or user-supplied history."""
    new = {**current, **profile(proposed)}
    tick = int(now) // STEP * STEP
    month = month_bounds(tick)[0]
    history = current.get("twin_history", {})
    if history.get("run_id") != run_id:
        history = {}
    changes = [c for c in history.get("changes", []) if c["at"] > month]
    prior = profile(current)
    if prior == profile(new):
        return current
    if changes and changes[-1]["at"] == tick:
        prior = previous_profile(prior, changes.pop())
    patch = _reverse_patch(prior, new)
    if patch["fields"] or patch["rooms"] or "order" in patch:
        changes.append({"at": tick, **patch})
    journal = {"run_id": run_id, "tracked_from": max(month, history.get("tracked_from", tick)),
               "changes": changes, "oldest": max(month, history.get("oldest", month))}
    new["twin_history"] = journal
    return fit_history(new)


def fit_history(config):
    """Leave space in the 64 KB site row when either settings or the approval ledger grows."""
    journal = config.get("twin_history")
    if not journal or len(json.dumps(config, ensure_ascii=False).encode()) <= 62000:
        return config
    journal = {**journal, "changes": list(journal["changes"])}
    updated = {**config, "twin_history": journal}
    while journal["changes"] and len(json.dumps(updated, ensure_ascii=False).encode()) > 62000:
        journal["oldest"] = journal["changes"].pop(0)["at"]
    return updated


@dataclass
class Period:
    first: int
    name: str
    sector: str
    rooms: tuple
    metadata: list
    tariff: Tariff


def site_periods(config, run_id, start, end):
    journal = config.get("twin_history", {})
    if journal.get("run_id") != run_id:
        journal = {}
    if start < journal.get("oldest", 0):
        raise ValueError("The site configuration for this window has expired. Choose a later start.")
    current = profile(config)
    versions = []
    for change in reversed(journal.get("changes", [])):
        if change["at"] <= start:
            break
        if change["at"] < end:
            versions.append((change["at"], current))
        current = previous_profile(current, change)
    versions.append((start, current))
    periods = []
    for first, raw in reversed(versions):
        site = Site.model_validate(raw)
        meta = [{"id": str(r.id), "name": r.name, "building": r.building,
                 "floor": r.footprint.floor if r.footprint else r.meter_floor, "footprint": r.footprint.model_dump(exclude_none=True) if r.footprint else None,
                 "equipment": [e.model_dump() for e in r.equipment]} for r in site.rooms]
        periods.append(Period(first, site.name, site.sector, configured_rooms(site), meta,
                              Tariff(**(site.tariff or SavedTariff()).model_dump())))
    return periods, journal.get("tracked_from")


def preset_history(sector, bounds, events, tariff):
    from .simulation import PRESETS
    from .site_setup import presets
    earliest, latest, left, right = bounds
    name, rooms = PRESETS[sector]
    meta = [{"id": r["schedule_from"], "name": r["name"], "equipment": r["equipment"]}
            for r in presets()[sector]["rooms"]]
    period = Period(left, name, sector, rooms, meta, tariff)
    return {**compare_periods([period], left, right, events, (), "events"), "earliest": earliest,
            "latest": latest, "tracked_from": earliest}


def compare_periods(periods, start, end, events, shifts, mode):
    frames = []
    totals = [{"kwh": 0., "cost_inr": 0., "peak_kw": 0., "scheduled_room_minutes": 0} for _ in range(2)]
    for version, period in enumerate(periods):
        stop = periods[version + 1].first if version + 1 < len(periods) else end
        inputs = [(r, tuple(e for e in events if e.room_id == r.id),
                   tuple(s for s in shifts if shift_affects(s, r.id))) for r in period.rooms]
        inputs = [(r, loads, tuple(replace(e, extra_kw=0) for e in loads), moves) for r, loads, moves in inputs]
        for stamp in range(period.first, stop, STEP):
            tick = stamp // STEP
            rate = period.tariff.rate_paise((stamp + OFFSET_SECONDS) % DAY // 60) / 100
            original, actual = [], []
            for room, loads, suppressed, moves in inputs:
                run = room_reading(period.sector, room, tick, loads, moves)
                if mode == "schedule":
                    base = room_reading(period.sector, room, tick, loads) if moves else run
                else:
                    base = room_reading(period.sector, room, tick, suppressed, moves) if loads else run
                for side, point, values in zip(totals, (base, run), (original, actual)):
                    values.append(point.power_kw)
                    side["scheduled_room_minutes"] += 5 * int(point.scheduled)
            for side, values in zip(totals, (original, actual)):
                power = sum(values)
                side["peak_kw"] = max(side["peak_kw"], power)
                side["kwh"] += power / 12
                side["cost_inr"] += power * rate / 12
            frames.append({"start": stamp, "version": version, "base": original, "actual": actual, "rate": rate})
    return {"start": start, "end": end, "mode": mode, "frames": frames, "baseline": totals[0], "actual": totals[1],
            "versions": [{"start": p.first, "name": p.name, "rooms": p.metadata} for p in periods],
            "moves": [{"source": s.name, "destination": s.destination_name or s.name, "start": s.start,
                       "end": s.end, "delay": s.delay} for s in shifts if s.start < end and s.end + s.delay > start]}
