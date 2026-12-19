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


class Footprint(BaseModel):
    floor: int = Field(ge=1, le=99, strict=True)
    x: int = Field(ge=0, le=200, strict=True)
    z: int = Field(ge=0, le=200, strict=True)
    width: int = Field(ge=1, le=100, strict=True)
    depth: int = Field(ge=1, le=100, strict=True)

    polygon: Optional[list[tuple[float,float]]] = Field(default=None,min_length=3,max_length=64)

    def shape(self):
        from shapely.geometry import Polygon, box
        if self.polygon is None:
            return box(self.x,self.z,self.x+self.width,self.z+self.depth)
        return Polygon([(self.x+x*self.width,self.z+z*self.depth) for x,z in self.polygon])

    @model_validator(mode="after")
    def valid_outline(self):
        if self.polygon is not None:
            from math import isfinite
            if any(not isfinite(t) or not 0 <= t <= 1 for p in self.polygon for t in p):
                raise ValueError("Room vertices must lie within the room bounds.")
            x,z = zip(*self.polygon)
            if (min(x),min(z),max(x),max(z)) != (0,0,1,1) or len(set(self.polygon))!=len(self.polygon):
                raise ValueError("Room vertices must be distinct and match the bounding box.")
            shape = self.shape()
            if not shape.is_valid or shape.area < .01:
                raise ValueError("Room outlines must enclose an area without crossing themselves.")
        return self

    def overlaps(self, other):
        if self.polygon or other.polygon:
            return self.floor == other.floor and self.shape().intersection(other.shape()).area > 1e-8
        return (self.floor == other.floor and self.x < other.x + other.width
                and other.x < self.x + self.width and self.z < other.z + other.depth
                and other.z < self.z + self.depth)


class SiteRoom(BaseModel):
    building: Label = "Main building"
    meter_floor: int = Field(default=1, ge=1, le=99)
    footprint: Optional[Footprint] = None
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


class ApprovedShift(BaseModel):
    id: str = Field(pattern="^[0-9a-f]{64}$")
    run_id: UUID
    room_id: UUID
    name: Label
    start: int = Field(ge=0)
    end: int
    destination_id: Optional[UUID] = None
    destination_name: Optional[Label] = None
    delay: int = Field(ge=0, le=21600)
    active_kw: float = Field(ge=0, le=16000, allow_inf_nan=False)
    sector: Sector
    scales: list[float] = Field(min_length=1, max_length=25)

    @model_validator(mode="after")
    def validate_interval(self):
        from math import isfinite
        if self.delay == 0 and self.destination_id in (None, self.room_id):
            raise ValueError("Select a new room or a later start.")
        if (not 0 < self.end - self.start <= 86400 or any(s % 300 for s in (self.start, self.end, self.delay))
                or len(self.scales) != (self.end - 1 + 19800) // 3600 - (self.start + 19800) // 3600 + 1
                or any(not isfinite(s) or s < 0 for s in self.scales)):
            raise ValueError("Invalid approved operating window.")
        return self


class AllocationMove(BaseModel):
    source_name: Label
    destination_name: Label
    start: int
    end: int
    delay: int
    people: int


class SupplyAllocation(BaseModel):
    id: str = Field(pattern="^[0-9a-f]{64}$")
    run_id: UUID
    start: int
    end: int
    capacity_kw: float
    peak_kw: float
    work_minutes: int
    original_peak_kw: Optional[float] = None
    original_cost_inr: Optional[float] = None
    proposed_cost_inr: Optional[float] = None
    comparison: Optional[dict] = None
    moves: list[AllocationMove] = Field(default_factory=list)


class DemandPolicy(BaseModel):
    limit_kw: float = Field(gt=0, le=1000000, allow_inf_nan=False)
    consecutive: Literal[1, 2, 3, 6] = 3
    observed: bool = True
    predicted: bool = True


class Site(BaseModel):
    demand_policy: Optional[DemandPolicy] = None
    supply_allocations: list[SupplyAllocation] = Field(default_factory=list)
    approved_shifts: list[ApprovedShift] = Field(default_factory=list)
    name: Label
    location: Label
    sector: Sector
    rooms: list[SiteRoom] = Field(min_length=1, max_length=16)
    tariff: Optional[SavedTariff] = None

    @model_validator(mode="after")
    def validate_rooms(self):
        if len({room.id for room in self.rooms}) != len(self.rooms):
            raise ValueError("Room IDs must be unique.")
        for index, room in enumerate(self.rooms):
            if room.footprint:
                for other in self.rooms[:index]:
                    if other.footprint and room.footprint.overlaps(other.footprint):
                        raise ValueError(f"{room.name} overlaps {other.name} on floor {room.footprint.floor}.")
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


def read_site(site: Site, now: datetime, events: tuple = (), shifts=()) -> dict:
    tariff = Tariff(**(site.tariff or SavedTariff()).model_dump())
    result = snapshot(site.sector, now, events, site=(site.name, configured_rooms(site)), shifts=shifts, tariff=tariff)
    result["tariff"] = tariff.view()
    inventory = {str(room.id): room for room in site.rooms}
    for reading in result["rooms"]:
        room = inventory[reading["id"]]
        reading["building"] = room.building
        reading["floor"] = room.footprint.floor if room.footprint else room.meter_floor
        reading["equipment"] = [unit.model_dump() for unit in room.equipment]
        if room.footprint:
            reading["footprint"] = room.footprint.model_dump(exclude_none=True)
    return {**result, "location": site.location}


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
