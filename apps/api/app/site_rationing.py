"""Capacity-constrained scheduling of a site's operating work during a simulated cut."""
from dataclasses import dataclass, replace
from itertools import groupby
from math import ceil, floor
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, Field

from .billing import Tariff
from .simulation import INTERVAL_SECONDS as STEP, OFFSET_SECONDS, is_scheduled, room_load_components, room_reading, shift_affects
from .site_setup import SavedTariff, configured_rooms


class Flexibility(BaseModel):
    priority: int = Field(default=3, ge=1, le=5)
    people: int = Field(ge=1, le=10000)
    max_delay_min: int = Field(ge=0, le=360, multiple_of=5)
    destinations: set[UUID] = Field(default_factory=set, max_length=16)


class SupplyRequest(BaseModel):
    start: int = Field(ge=0, multiple_of=STEP)
    duration_min: int = Field(ge=5, le=360, multiple_of=5)
    capacity_kw: float = Field(ge=0, le=1000000, allow_inf_nan=False)
    flexible: dict[UUID, Flexibility] = Field(default_factory=dict, max_length=16)
    seats: dict[UUID, int] = Field(default_factory=dict, max_length=16)
    proposal_id: Optional[str] = Field(default=None, pattern="^[0-9a-f]{64}$")


@dataclass(frozen=True)
class Work:
    source: str
    first: int
    last: int
    priority: int


@dataclass(frozen=True)
class Choice:
    room: str
    first: int
    power: tuple
    mask: int


class SearchLimit(Exception):
    pass


def allocate(jobs, protected, cut_length, capacity):
    """Backtrack over compatible, continuous placements; track shared bookings and power."""
    booked, selected = {}, {}
    visited = 0
    loads = protected.copy()

    def search(index):
        nonlocal visited
        if index == len(jobs):
            return True
        job, options = jobs[index]
        for option in options:
            visited += 1
            if visited > 150000:
                raise SearchLimit
            occupied = booked.get(option.room, 0)
            if occupied & option.mask:
                continue
            end = option.first + len(option.power)
            if any(loads[i] + option.power[i - option.first] > capacity + 1e-9
                   for i in range(option.first, min(end, cut_length))):
                continue
            booked[option.room] = occupied | option.mask
            for i, power in enumerate(option.power, option.first):
                loads[i] += power
            selected[job] = option
            if search(index + 1):
                return True
            del selected[job]
            booked[option.room] = occupied
            for i, power in enumerate(option.power, option.first):
                loads[i] -= power
        return False

    jobs.sort(key=lambda pair: (pair[0].priority, len(pair[1]), pair[0].first, pair[0].source))
    return selected if search(0) else None


def plan_supply(site, request, existing, events, *, seed=None):
    rooms = {r.id: r for r in configured_rooms(site)}
    inventory = {str(r.id): {e.name.casefold() for e in r.equipment if e.additional_kw > 0} for r in site.rooms}
    flex = {str(key): value for key, value in request.flexible.items()}
    seats = {str(key): value for key, value in request.seats.items()}
    ids = set(flex) | set(seats) | {str(d) for f in flex.values() for d in f.destinations}
    if ids - rooms.keys():
        raise ValueError("Choose rooms from this site.")
    cut = request.duration_min // 5
    horizon = cut + max((f.max_delay_min // 5 for f in flex.values()), default=0)
    ticks = range(request.start // STEP, request.start // STEP + horizon)
    baseline, blocked, movable, standby = {}, {}, {}, {}
    jobs = []
    for key, room in rooms.items():
        shifts = tuple(s for s in existing if shift_affects(s, key))
        loads = tuple(e for e in events if e.room_id == key)
        baseline[key] = [room_reading(site.sector, room, tick, loads, shifts, seed=seed).power_kw for tick in ticks]
        standby[key] = [room_load_components(site.sector, room, tick, seed=seed)[0] for tick in ticks]
        reserved = [any(s.start <= tick * STEP < s.end + s.delay for s in shifts)
                    or any(e.start_s <= tick * STEP < e.end_s for e in loads) for tick in ticks]
        scheduled = [is_scheduled(room, tick * STEP) for tick in ticks]
        movable[key] = [key in flex and room.active_kw > 0 and i < cut and scheduled[i] and not reserved[i]
                        for i in range(horizon)]
        blocked[key] = [reserved[i] or scheduled[i] for i in range(horizon)]
        for active, slots in groupby(range(cut), key=movable[key].__getitem__):
            if active:
                span = list(slots)
                jobs.append(Work(key, span[0], span[-1] + 1, flex[key].priority))

    def power_profile(key, job):
        captured = replace(rooms[key], windows=((0, 24),))
        return tuple(room_load_components(site.sector, captured, ticks[i], seed=seed)[1] for i in range(job.first, job.last))

    fixed = {key: values.copy() for key, values in baseline.items()}
    for job in jobs:
        for i, power in enumerate(power_profile(job.source, job), job.first):
            fixed[job.source][i] -= power
    protected = list(map(sum, zip(*fixed.values())))
    tariff = Tariff(**(site.tariff or SavedTariff()).model_dump())

    def metrics(series):
        totals = list(map(sum, zip(*series.values())))
        cost = sum(kw * tariff.rate_paise((tick * STEP + OFFSET_SECONDS) % 86400 // 60)
                   for kw, tick in zip(totals, ticks)) / 12 / 100
        return dict(peak_kw=max(totals[:cut]), energy_kwh=sum(totals) / 12, cost_inr=round(cost, 2))

    result = dict(start=request.start, duration_min=request.duration_min, capacity_kw=request.capacity_kw,
                  baseline=metrics(baseline), baseline_rooms=baseline, standby_rooms=standby, protected_peak_kw=max(protected[:cut]),
                  protected_rooms=[r.name for r in rooms.values() if r.id not in flex])
    deficit = max(protected[:cut]) - request.capacity_kw
    if deficit > 1e-9:
        return {**result, "feasible": False, "shortfall_kw": deficit,
                "reason": "Protected demand alone exceeds the available supply."}

    candidates = []
    for job in jobs:
        rule = flex[job.source]
        options = []
        for key in [job.source, *sorted(str(d) for d in rule.destinations if str(d) != job.source)]:
            if key != job.source and (seats.get(key, 0) < rule.people or rooms[key].active_kw <= 0
                                      or not inventory[job.source].issubset(inventory[key])):
                continue
            power = power_profile(key, job)
            for first in range(job.first, job.first + rule.max_delay_min // 5 + 1):
                if any(blocked[key][i] and not (key == job.source and job.first <= i < job.last)
                       for i in range(first, first + len(power))):
                    continue
                mask = ((1 << len(power)) - 1) << first
                options.append(Choice(key, first, power, mask))
        options.sort(key=lambda o: (o.first, o.room != job.source, sum(o.power), o.room))
        candidates.append((job, options))
    try:
        solution = allocate(candidates, protected, cut, request.capacity_kw)
    except SearchLimit:
        return {**result, "feasible": None, "reason": "Search limit reached. Narrow the destinations or delay windows and retry."}
    if solution is None:
        # The unchanged schedule is a feasible upper bound. Find the lowest
        # supply that serves the complete workload, to the nearest whole watt.
        lower = floor(request.capacity_kw * 1000)
        upper = ceil(result["baseline"]["peak_kw"] * 1000)
        try:
            while upper - lower > 1:
                middle = (lower + upper) // 2
                if allocate(candidates, protected, cut, middle / 1000) is None:
                    lower = middle
                else:
                    upper = middle
        except SearchLimit:
            return {**result, "feasible": False, "reason": "The current limit cannot serve all work by its deadlines. The minimum required capacity could not be resolved within the search limit."}
        return {**result, "feasible": False, "minimum_service_kw": upper / 1000,
                "shortfall_kw": max(0, upper / 1000 - request.capacity_kw),
                "reason": "No allocation fits the supply limit while preserving equipment, seats, bookings, work duration and finish deadlines."}
    moves = []
    for job in jobs:
        option = solution[job]
        for i, power in enumerate(option.power, option.first):
            fixed[option.room][i] += power
        moves.append(dict(source=job.source, destination=option.room, start=ticks[job.first] * STEP,
                          end=(ticks[job.last - 1] + 1) * STEP, delay=(option.first - job.first) * STEP,
                          people=flex[job.source].people))
    return {**result, "feasible": True, "proposed": metrics(fixed), "proposed_rooms": fixed,
            "work_minutes": sum((j.last - j.first) * 5 for j in jobs), "schedule": moves}
