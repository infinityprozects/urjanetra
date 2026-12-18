from functools import lru_cache
from typing import Optional

from .billing import BillInputs, Charge, Tariff, bill_metadata, month_bounds
from .forecast import HOUR, calendar_slot, hour_start
from .room_forecast import room_calendar_profile
from .schedule_preview import forecast_hour_parts
from .simulation import INTERVAL_SECONDS, OFFSET_SECONDS, Room, shift_affects, room_reading, shifted_work

DAY = 86400


@lru_cache(maxsize=256)
def _meter_day(sector, rooms, day):
    return tuple(sum(room_reading(sector, room, stamp // INTERVAL_SECONDS).power_kw for room in rooms)
                 for stamp in range(day, day + DAY, INTERVAL_SECONDS))


def _price(tariff, readings):
    energy = paise = 0.0
    for stamp, kw in readings:
        kwh = kw * INTERVAL_SECONDS / HOUR
        energy += kwh
        paise += kwh * tariff.rate_paise((stamp + OFFSET_SECONDS) % DAY // 60)
    return Charge(energy, paise)


def _observed_charges(sector, rooms, start, cutoff, tariff, events, shifts):
    regular = _price(tariff, (
        (stamp, kw) for day in range(start, cutoff, DAY)
        for stamp, kw in zip(range(day, min(day + DAY, cutoff), INTERVAL_SECONDS), _meter_day(sector, rooms, day))
    ))
    event_delta, shift_delta = [], []
    for room in rooms:
        loads = tuple(e for e in events if e.room_id == room.id)
        moves = tuple(s for s in shifts if shift_affects(s, room.id))
        affected = set()
        for left, right in ([(e.start_s, e.end_s) for e in loads] + [(s.start, s.end + s.delay) for s in moves]):
            affected.update(range(max(start, left), min(cutoff, right), INTERVAL_SECONDS))
        for stamp in sorted(affected):
            tick = stamp // INTERVAL_SECONDS
            normal = room_reading(sector, room, tick).power_kw
            with_events = room_reading(sector, room, tick, loads).power_kw
            actual = room_reading(sector, room, tick, loads, moves).power_kw
            event_delta.append((stamp, with_events - normal))
            shift_delta.append((stamp, actual - with_events))
    return regular + _price(tariff, event_delta), _price(tariff, shift_delta)


def _forecast_charges(sector, rooms, cutoff, end, tariff, shifts):
    first_hour = hour_start(cutoff)
    regular = Charge(0, 0)
    adjustment = Charge(0, 0)
    for room in rooms:
        profile = room_calendar_profile(sector, room, first_hour)
        moves = tuple(s for s in shifts if shift_affects(s, room.id) and s.start < end and s.end + s.delay > cutoff)
        for hour in range(first_hour, end, HOUR):
            parts = forecast_hour_parts(room, sector, hour, profile[calendar_slot(hour)])
            normal, delta = [], []
            for i, (base, work) in enumerate(parts):
                stamp = hour + i * INTERVAL_SECONDS
                if stamp < cutoff:
                    continue
                normal.append((stamp, base + work))
                if moves:
                    changed = shifted_work(sector, room, stamp // INTERVAL_SECONDS, work, moves, forecast=True)
                    delta.append((stamp, changed - work))
            regular += _price(tariff, normal)
            adjustment += _price(tariff, delta)
    return regular, adjustment


def monthly_site_bill(name: str, sector: str, rooms: tuple[Room, ...], cutoff: int,
                      tariff: Tariff, budget_paise: Optional[int] = None, *, shifts=(), events=(), planning=False) -> dict:
    start, end = month_bounds(cutoff)
    before_observed, observed_delta = _observed_charges(sector, rooms, start, cutoff, tariff, events, shifts)
    before_forecast, forecast_delta = _forecast_charges(sector, rooms, cutoff, end, tariff, shifts)
    observed = before_observed.rounded() + observed_delta.rounded()
    remaining = before_forecast.rounded() + forecast_delta.rounded()
    baseline = before_observed.rounded() + before_forecast.rounded()
    total = observed + remaining
    inputs = BillInputs(start, end, cutoff, observed, remaining)
    result = {
        **bill_metadata(inputs, tariff), "site_name": name, "month_to_date": observed.view(),
        "forecast_meter": remaining.view(), "month_end": total.view(),
        "before_approvals": baseline.view(), "schedule_savings_inr": (baseline.paise - total.paise) / 100,
    }
    if planning:
        result["forecast_adjustment_paise"] = forecast_delta.paise
    if budget_paise is not None:
        feasible = budget_paise >= total.paise
        result["budget"] = {
            "target_inr": budget_paise / 100, "balance_inr": (budget_paise - total.paise) / 100,
            "feasible": feasible,
            "reason": ("The current simulated projection meets this budget." if feasible else
                       "The target is below the simulated cost through this snapshot." if budget_paise < observed.paise else
                       "The projected cost exceeds the target with the currently approved schedule."),
        }
    return result
