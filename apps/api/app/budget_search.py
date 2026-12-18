"""Exact, ordered scheduling of configurable room work within the forecast day."""
from dataclasses import dataclass
from datetime import datetime, timezone
from itertools import groupby

from .forecast import HOUR, calendar_slot, hour_start
from .room_forecast import room_calendar_profile
from .schedule_preview import forecast_hour_parts
from .simulation import INTERVAL_SECONDS as STEP, OFFSET_SECONDS, is_scheduled, shift_affects


@dataclass(frozen=True)
class Move:
    room: str
    start: int
    end: int
    delay: int

    def change(self):
        def iso(s):
            return datetime.fromtimestamp(s, timezone.utc).isoformat()
        return dict(from_start=iso(self.start), from_end=iso(self.end), to_start=iso(self.start+self.delay),
                    to_end=iso(self.end+self.delay), delay_minutes=self.delay//60)


@dataclass(frozen=True)
class Plan:
    saving: float = 0.0  # unrounded paise; Billing rounds the combined forecast adjustment once
    moves: tuple = ()


def keep_best(states, delay, saving, moves):
    current = states.get(delay)
    if current is None or saving > current.saving or (saving == current.saving and len(moves) < len(current.moves)):
        states[delay] = Plan(saving, moves)


def efficient(states):
    """A shorter delay with equal or greater savings dominates for every possible target."""
    best = float("-inf")
    result = {}
    for delay, plan in sorted(states.items()):
        if plan.saving > best:
            result[delay] = plan
            best = plan.saving
    return result


def room_choices(room, sector, cutoff, deadline, month_end, tariff, shifts, blocked):
    start = hour_start(cutoff) + HOUR
    end = min(start + 24*HOUR, month_end)
    profile = room_calendar_profile(sector, room, hour_start(cutoff))
    stamps = list(range(start, end, STEP))
    work = []
    for h in range(start, end, HOUR):
        work.extend(active for _, active in forecast_hour_parts(room, sector, h, profile[calendar_slot(h)]))
    rates = [tariff.rate_paise((s + OFFSET_SECONDS) % 86400 // 60) for s in stamps]
    reservations = list(blocked) + [(s.start, s.end+s.delay) for s in shifts if shift_affects(s, room.id)]
    # Keep one frontier per possible finish of the last window. Later work must retain
    # its original ordering, including when both adjacent operating windows move.
    previous = {start: {0: Plan()}}
    for operating, indices in groupby(range(len(stamps)), key=lambda i: is_scheduled(room, stamps[i])):
        block = list(indices)
        if not operating:
            continue
        first = stamps[block[0]]
        finish = stamps[block[-1]] + STEP
        limit = min(6*HOUR, end-finish, deadline-finish)
        if is_scheduled(room, first-STEP) or is_scheduled(room, finish) or not any(work[i] for i in block):
            limit = 0
        for left, right in reservations:
            if right > first:
                limit = min(limit, left-finish)
        next_states = {}
        eligible = {}
        preceding = iter(sorted(previous.items()))
        pending = next(preceding, None)
        for delay in range(0, max(0, limit)+1, STEP):
            while pending and pending[0] <= first + delay:
                for total, plan in pending[1].items():
                    keep_best(eligible, total, plan.saving, plan.moves)
                pending = next(preceding, None)
            if not eligible:
                continue
            gain = sum(work[i]*(rates[i]-rates[i+delay//STEP]) for i in block) * STEP/HOUR
            move = (Move(room.id, first, finish, delay),) if delay else ()
            next_states[finish+delay] = {t+delay: Plan(p.saving+gain, p.moves+move)
                                         for t,p in efficient(eligible).items()}
        previous = next_states
    combined = {}
    for alternatives in previous.values():
        for delay, plan in alternatives.items():
            keep_best(combined, delay, plan.saving, plan.moves)
    return efficient(combined)


def choose_plan(room_options, projected_cost, target):
    states = {0: Plan()}
    for options in room_options:
        joined = {}
        for left, a in states.items():
            for right, b in options.items():
                keep_best(joined, left+right, a.saving+b.saving, a.moves+b.moves)
        states = efficient(joined)
    # The first affordable entry has the minimum sum of delays. If none fit,
    # use the minimum attainable bill and then its least-disruptive realization.
    return min(states.items(), key=lambda item: (max(0, projected_cost(item[1].saving)-target),
                                                 item[0], -item[1].saving))[1]
