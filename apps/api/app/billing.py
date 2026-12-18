from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from functools import lru_cache

from .forecast import calendar_slot, HOUR, fit_intraday, hour_start, meter_history
from .simulation import INTERVAL_SECONDS, OFFSET_SECONDS, PRESETS, LoadEvent, room_reading

IST = timezone(timedelta(seconds=OFFSET_SECONDS))
QUARTER_HOUR = 900


@dataclass(frozen=True)
class Tariff:
    regular_paise: int = 800
    reduced_paise: int = 500
    reduced_start_min: int = 1080
    reduced_end_min: int = 1110
    reduced_enabled: bool = True

    def rate_paise(self, local_minute: int) -> int:
        if not self.reduced_enabled:
            return self.regular_paise
        if self.reduced_start_min < self.reduced_end_min:
            reduced = self.reduced_start_min <= local_minute < self.reduced_end_min
        else:
            reduced = local_minute >= self.reduced_start_min or local_minute < self.reduced_end_min
        return self.reduced_paise if reduced else self.regular_paise

    def view(self) -> dict:
        return {
            "regular_rate_inr_per_kwh": self.regular_paise / 100,
            "discount_rate_inr_per_kwh": self.reduced_paise / 100,
            "discount_start_min": self.reduced_start_min,
            "discount_end_min": self.reduced_end_min,
            "discount_enabled": self.reduced_enabled,
        }


@dataclass(frozen=True)
class Charge:
    kwh: float = 0.0
    paise: float = 0.0

    def view(self) -> dict:
        return {"kwh": self.kwh, "cost_inr": round(self.paise) / 100}

    def rounded(self):
        return Charge(self.kwh, round(self.paise))

    def __add__(self, other):
        return Charge(self.kwh + other.kwh, self.paise + other.paise)


@dataclass(frozen=True)
class BillInputs:
    month_start: int
    month_end: int
    as_of: int
    month_to_date: Charge
    remaining_meter: Charge


def month_bounds(stamp: int) -> tuple[int, int]:
    start = datetime.fromtimestamp(stamp, IST).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    end = (start + timedelta(days=32)).replace(day=1)
    return int(start.timestamp()), int(end.timestamp())


def _meter_energy(sector: str, start: int, end: int, events: tuple[LoadEvent, ...]) -> float:
    rooms = PRESETS[sector][1]
    return sum(
        room_reading(sector, room, stamp // INTERVAL_SECONDS, events).power_kw
        for stamp in range(start, end, INTERVAL_SECONDS)
        for room in rooms
    ) * INTERVAL_SECONDS / HOUR


@lru_cache(maxsize=8192)
def _clean_meter_energy(sector: str, start: int, end: int) -> float:
    return _meter_energy(sector, start, end, ())


def _integrate(sector: str, start: int, end: int, tariff: Tariff,
               events: tuple[LoadEvent, ...], profile=None) -> Charge:
    energy = cost = 0.0
    while start < end:
        stop = min(end, (start // QUARTER_HOUR + 1) * QUARTER_HOUR)
        if profile is None:
            relevant = tuple(event for event in events if event.start_s < stop and event.end_s > start)
            kwh = _meter_energy(sector, start, stop, relevant) if relevant else _clean_meter_energy(sector, start, stop)
        else:
            kwh = profile[calendar_slot(start)] * (stop - start) / HOUR
        energy += kwh
        cost += kwh * tariff.rate_paise((start + OFFSET_SECONDS) % 86400 // 60)
        start = stop
    return Charge(energy, cost)


def bill_inputs(sector: str, as_of: int, tariff: Tariff, events: tuple[LoadEvent, ...]) -> BillInputs:
    start, end = month_bounds(as_of)
    observed = _integrate(sector, start, as_of, tariff, events)
    profile = fit_intraday(meter_history(sector, hour_start(as_of), events))
    remaining = _integrate(sector, as_of, end, tariff, (), profile)
    return BillInputs(start, end, as_of, observed, remaining)


def bill_metadata(inputs: BillInputs, tariff: Tariff) -> dict:
    return {
        "month": datetime.fromtimestamp(inputs.month_start, IST).date().isoformat(),
        "as_of": inputs.as_of,
        "as_of_ts": datetime.fromtimestamp(inputs.as_of, timezone.utc).isoformat(),
        **tariff.view(),
    }
