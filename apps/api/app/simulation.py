from dataclasses import dataclass
from datetime import datetime, timezone
from math import cos, pi
from random import Random
from typing import Optional

INTERVAL_SECONDS = 300
OFFSET_SECONDS = 19800


@dataclass(frozen=True)
class Room:
    id: str
    name: str
    base_kw: float
    active_kw: float
    windows: tuple


@dataclass(frozen=True)
class LoadEvent:
    room_id: str
    start_s: int
    end_s: int
    extra_kw: float
    meter_room: Optional[Room] = None
    meter_sector: Optional[str] = None


@dataclass(frozen=True)
class RoomReading:
    room_id: str
    start_s: int
    power_kw: float
    scheduled: bool
    standby_kw: float


PRESETS = {
    "education": (
        "Campus",
        (
            Room("classroom", "Classroom", 0.2, 4, ((8, 13), (14, 17))),
            Room("lab", "Computer lab", 0.6, 6, ((9, 17),)),
            Room("library", "Library", 0.3, 3, ((8, 20),)),
        ),
    ),
    "residential": (
        "Apartment building",
        (
            Room("flat", "Apartment", 0.4, 2.5, ((6, 9), (18, 24))),
            Room("services", "Shared services", 0.2, 3, ((6, 8), (19, 21))),
        ),
    ),
    "industrial": (
        "Factory",
        (
            Room("line", "Production line", 1, 28, ((6, 14), (15, 23))),
            Room("controls", "Critical controls", 3, 0, ()),
            Room("compressors", "Compressor bay", 0.6, 9, ((6, 23),)),
        ),
    ),
    "commercial": (
        "Office building",
        (
            Room("office", "Open office", 0.5, 10, ((8, 19),)),
            Room("meeting", "Meeting rooms", 0.1, 4, ((9, 12), (14, 17))),
            Room("server", "Server room", 4, 0, ()),
        ),
    ),
}


def is_scheduled(room: Room, start_s: int) -> bool:
    hour = (start_s + OFFSET_SECONDS) % 86400 / 3600
    return any(start <= hour < end for start, end in room.windows)


def room_load_components(sector: str, room: Room, tick: int, events: tuple = ()) -> tuple[float, float, float]:
    start_s = tick * INTERVAL_SECONDS
    local_day, local_second = divmod(start_s + OFFSET_SECONDS, 86400)
    scheduled = is_scheduled(room, start_s)
    weekday = (local_day + 3) % 7
    activity = 0.25 if weekday >= 5 and sector in ("education", "commercial") else 1
    temperature_factor = 1 + 0.12 * cos((local_second / 3600 - 15) * pi / 12)
    noise = Random(f"{sector}:{room.id}:{tick}").uniform(0.94, 1.06)
    extra_kw = sum(event.extra_kw for event in events
                   if event.room_id == room.id and event.start_s <= start_s < event.end_s)
    return room.base_kw * noise, scheduled * room.active_kw * activity * temperature_factor * noise, extra_kw * noise


def room_reading(sector: str, room: Room, tick: int, events: tuple = ()) -> RoomReading:
    start_s = tick * INTERVAL_SECONDS
    for event in events:
        if event.meter_room is not None and event.room_id == room.id and event.start_s <= start_s < event.end_s:
            room = event.meter_room
            sector = event.meter_sector or sector
            break
    return RoomReading(room.id, start_s, sum(room_load_components(sector, room, tick, events)),
                       is_scheduled(room, start_s), room.base_kw)


def snapshot(sector: str, now: datetime, events: tuple = (), *, site=None) -> dict:
    name, rooms = PRESETS[sector] if site is None else site
    bucket = int(now.timestamp()) // INTERVAL_SECONDS
    interval_start = bucket * INTERVAL_SECONDS
    local_day = (interval_start + OFFSET_SECONDS) // 86400
    first_bucket = (local_day * 86400 - OFFSET_SECONDS) // INTERVAL_SECONDS
    rate_inr_per_kwh = 8
    room_results = []
    total_power_by_interval = [0.0] * (bucket - first_bucket + 1)

    for room in rooms:
        room_events = tuple(event for event in events if event.room_id == room.id)
        power_by_interval = []
        for index, tick in enumerate(range(first_bucket, bucket + 1)):
            power = room_reading(sector, room, tick, room_events).power_kw
            power_by_interval.append(power)
            total_power_by_interval[index] += power

        completed = sum(power_by_interval[:-1]) * INTERVAL_SECONDS
        partial = power_by_interval[-1] * (now.timestamp() - interval_start)
        room_results.append({
            "id": room.id,
            "name": room.name,
            "power_kw": power_by_interval[-1],
            "energy_today_kwh": (completed + partial) / 3600,
        })

    energy = sum(room["energy_today_kwh"] for room in room_results)
    history = []
    intervals_per_hour = 3600 // INTERVAL_SECONDS
    for offset in range(0, len(total_power_by_interval), intervals_per_hour):
        start = (first_bucket + offset) * INTERVAL_SECONDS
        end = min(start + 3600, now.timestamp())
        elapsed = end - start
        if elapsed <= 0:
            continue
        interval_loads = total_power_by_interval[offset:offset + intervals_per_hour]
        energy_kwh = sum(
            power * min(INTERVAL_SECONDS, elapsed - index * INTERVAL_SECONDS) / 3600
            for index, power in enumerate(interval_loads)
            if index * INTERVAL_SECONDS < elapsed
        )
        history.append({
            "start_ts": datetime.fromtimestamp(start, timezone.utc).isoformat(),
            "duration_s": elapsed,
            "avg_kw": energy_kwh * 3600 / elapsed,
            "energy_kwh": energy_kwh,
        })
    return {
        "preset": sector,
        "name": name,
        "source": "synthetic",
        "virtual_ts": now.isoformat(),
        "timezone": "Asia/Kolkata",
        "interval_s": INTERVAL_SECONDS,
        "rate_inr_per_kwh": rate_inr_per_kwh,
        "totals": {
            "power_kw": total_power_by_interval[-1],
            "energy_today_kwh": energy,
            "cost_today_inr": energy * rate_inr_per_kwh,
            "peak_today_kw": max(total_power_by_interval),
        },
        "rooms": room_results,
        "history_today": history,
    }
