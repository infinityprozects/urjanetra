from datetime import datetime, timezone
import re
from typing import Literal, Optional
from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, StringConstraints, model_validator
from typing_extensions import Annotated

from .billing import Tariff, month_bounds
from .simulation import INTERVAL_SECONDS, PRESETS, Room, snapshot
from .site_billing import monthly_site_bill

router = APIRouter(prefix="/v1/setup")
Sector = Literal["education", "residential", "industrial", "commercial"]
Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]

# These are illustrative equipment groups, with shares of the existing preset's active load.
ACTIVE_GROUPS = {
    "classroom": (("Air conditioning", .6), ("Lights and fans", .4)),
    "lab": (("Computers", .65), ("Air conditioning", .35)),
    "library": (("Lighting", .4), ("Air conditioning", .6)),
    "flat": (("Air conditioning", .7), ("Household appliances", .3)),
    "services": (("Water pump", .55), ("Elevator", .45)),
    "line": (("Production motors", .8), ("Conveyors", .2)),
    "compressors": (("Air compressors", 1),),
    "office": (("Air conditioning", .65), ("Computers and lighting", .35)),
    "meeting": (("Air conditioning", .7), ("Display and lighting", .3)),
}
STANDBY_GROUPS = {"server": "Servers", "controls": "Critical controls", "flat": "Refrigeration and standby"}


class Equipment(BaseModel):
    name: Label
    standby_kw: float = Field(ge=0, le=1000, allow_inf_nan=False)
    additional_kw: float = Field(ge=0, le=1000, allow_inf_nan=False)


class SavedTariff(BaseModel):
    regular_paise: int = Field(default=800, ge=0, le=100000)
    reduced_paise: int = Field(default=500, ge=0, le=100000)
    reduced_start_min: int = Field(default=1080, ge=0, lt=1440)
    reduced_end_min: int = Field(default=1110, ge=0, lt=1440)
    reduced_enabled: bool = False

    @model_validator(mode="after")
    def validate_window(self):
        if self.reduced_enabled and (
            self.reduced_paise > self.regular_paise or self.reduced_start_min == self.reduced_end_min
            or self.reduced_start_min % 15 or self.reduced_end_min % 15
        ):
            raise ValueError("Use distinct quarter-hour tariff boundaries and a reduced rate no higher than the regular rate.")
        return self


class SiteRoom(BaseModel):
    id: UUID
    name: Label
    schedule_from: Optional[Label] = None
    operating_windows: Optional[list[tuple[str, str]]] = Field(default=None, max_length=8)
    equipment: list[Equipment] = Field(max_length=16)


def _minute(value: str) -> int:
    if not re.fullmatch(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]|24:00", value):
        raise ValueError("Enter schedule times as HH:MM in IST.")
    hour, minute = map(int, value.split(":"))
    return hour * 60 + minute


def _custom_windows(values):
    minutes = sorted((_minute(start), _minute(end)) for start, end in values)
    previous_end = 0
    for start, end in minutes:
        if start >= end or start < previous_end or start % 5 or end % 5:
            raise ValueError("Use nonoverlapping five-minute windows with the end after the start. Split overnight hours at midnight.")
        previous_end = end
    return tuple((start / 60, end / 60) for start, end in minutes)


class Site(BaseModel):
    name: Label
    location: Label
    sector: Sector
    rooms: list[SiteRoom] = Field(min_length=1, max_length=16)
    tariff: Optional[SavedTariff] = None

    @model_validator(mode="after")
    def validate_rooms(self):
        if len({room.id for room in self.rooms}) != len(self.rooms):
            raise ValueError("Room IDs must be unique.")
        schedules = {room.id: room.windows for room in PRESETS[self.sector][1]}
        for room in self.rooms:
            if room.operating_windows is not None:
                windows = _custom_windows(room.operating_windows)
                if not windows and any(device.additional_kw > 0 for device in room.equipment):
                    raise ValueError("Add an operating window for equipment with additional load.")
                continue
            if room.schedule_from is not None and room.schedule_from not in schedules:
                raise ValueError("Choose a schedule from the selected sector.")
            if room.schedule_from is not None and not schedules[room.schedule_from]:
                if any(device.additional_kw > 0 for device in room.equipment):
                    raise ValueError("Standby-only rooms require a scheduled room profile to use additional load.")
        return self



@router.get("/presets")
def presets():
    return {
        sector: {
            "name": name,
            "rooms": [{
                "name": room.name,
                "schedule_from": room.id,
                "schedule_label": ", ".join(f"{start:02d}:00–{end:02d}:00" for start, end in room.windows) or "Standby only",
                "equipment": [
                    {"name": STANDBY_GROUPS.get(room.id, "Standby equipment"), "standby_kw": room.base_kw, "additional_kw": 0},
                    *[{"name": name, "standby_kw": 0, "additional_kw": round(room.active_kw * share, 3)}
                      for name, share in ACTIVE_GROUPS.get(room.id, ())],
                ],
            } for room in rooms],
        }
        for sector, (name, rooms) in PRESETS.items()
    }


def configured_rooms(site: Site) -> tuple[Room, ...]:
    schedules = {room.id: room.windows for room in PRESETS[site.sector][1]}
    sector_windows = tuple(sorted({window for windows in schedules.values() for window in windows}))
    return tuple(
        Room(str(room.id), room.name,
             sum(device.standby_kw for device in room.equipment),
             sum(device.additional_kw for device in room.equipment),
             _custom_windows(room.operating_windows) if room.operating_windows is not None else
             schedules[room.schedule_from] if room.schedule_from is not None else sector_windows)
        for room in site.rooms
    )


def read_site(site: Site, now: datetime, events: tuple = ()) -> dict:
    return {**snapshot(site.sector, now, events, site=(site.name, configured_rooms(site))), "location": site.location}


@router.post("/snapshot")
def site_snapshot(site: Site):
    return read_site(site, datetime.now(timezone.utc))


class SiteBillRequest(BaseModel):
    site: Site
    as_of: Optional[int] = Field(default=None, ge=0)
    budget_paise: Optional[int] = Field(default=None, ge=0, le=1000000000)


@router.post("/billing")
def site_bill(request: SiteBillRequest):
    latest = int(datetime.now(timezone.utc).timestamp()) // INTERVAL_SECONDS * INTERVAL_SECONDS
    cutoff = latest if request.as_of is None else request.as_of
    if not month_bounds(latest)[0] <= cutoff <= latest or cutoff % INTERVAL_SECONDS:
        raise HTTPException(409, "The billing snapshot is no longer current. Use the latest readings.")
    site = request.site
    tariff = Tariff(**(site.tariff or SavedTariff()).model_dump())
    return monthly_site_bill(site.name, site.sector, configured_rooms(site), cutoff, tariff, request.budget_paise)
