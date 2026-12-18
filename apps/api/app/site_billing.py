from collections import defaultdict
from functools import lru_cache
from statistics import median
from typing import Optional

from .billing import BillInputs, Charge, Tariff, bill_metadata, month_bounds
from .simulation import INTERVAL_SECONDS, OFFSET_SECONDS, Room, room_reading

DAY = 86400


def _meter_kw(sector: str, rooms: tuple[Room, ...], stamp: int) -> float:
    return sum(room_reading(sector, room, stamp // INTERVAL_SECONDS).power_kw for room in rooms)


def _profile_slot(stamp: int) -> tuple[bool, int]:
    day, second = divmod(stamp + OFFSET_SECONDS, DAY)
    return (day + 3) % 7 >= 5, second


@lru_cache(maxsize=24)
def _normal_profile(sector: str, rooms: tuple[Room, ...], day_start: int):
    samples = defaultdict(list)
    for stamp in range(day_start - 14 * DAY, day_start, INTERVAL_SECONDS):
        samples[_profile_slot(stamp)].append(_meter_kw(sector, rooms, stamp))
    return {slot: median(values) for slot, values in samples.items()}


@lru_cache(maxsize=64)
def _meter_day(sector: str, rooms: tuple[Room, ...], day_start: int) -> tuple[float, ...]:
    return tuple(_meter_kw(sector, rooms, stamp) for stamp in range(day_start, day_start + DAY, INTERVAL_SECONDS))


def _charge(readings, tariff: Tariff) -> Charge:
    energy = cost = 0.0
    for stamp, kw in readings:
        kwh = kw * INTERVAL_SECONDS / 3600
        energy += kwh
        cost += kwh * tariff.rate_paise((stamp + OFFSET_SECONDS) % DAY // 60)
    return Charge(energy, cost).rounded()


def monthly_site_bill(name: str, sector: str, rooms: tuple[Room, ...], cutoff: int,
                      tariff: Tariff, budget_paise: Optional[int] = None) -> dict:
    start, end = month_bounds(cutoff)
    day_start = cutoff - (cutoff + OFFSET_SECONDS) % DAY
    observed = _charge(
        ((stamp, kw)
         for day in range(start, cutoff, DAY)
         for stamp, kw in zip(range(day, min(day + DAY, cutoff), INTERVAL_SECONDS), _meter_day(sector, rooms, day))),
        tariff,
    )
    profile = _normal_profile(sector, rooms, day_start)
    forecast = _charge(
        ((stamp, profile[_profile_slot(stamp)]) for stamp in range(cutoff, end, INTERVAL_SECONDS)),
        tariff,
    )
    total = observed + forecast
    inputs = BillInputs(start, end, cutoff, observed, forecast)
    result = {
        **bill_metadata(inputs, tariff),
        "site_name": name,
        "month_to_date": observed.view(),
        "forecast_meter": forecast.view(),
        "month_end": total.view(),
    }
    if budget_paise is not None:
        feasible = budget_paise >= total.paise
        result["budget"] = {
            "target_inr": budget_paise / 100,
            "balance_inr": (budget_paise - total.paise) / 100,
            "feasible": feasible,
            "reason": (
                "The saved operating schedule meets this budget."
                if feasible else "The target is below the simulated cost through this snapshot."
                if budget_paise < observed.paise else
                "The saved schedule exceeds the target. This site has no configured flexible activities for the planner to move or defer."
            ),
        }
    return result
