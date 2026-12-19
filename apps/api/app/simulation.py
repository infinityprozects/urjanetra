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
    rising: bool = False

    def extra_at(self, stamp):
        if not self.start_s <= stamp < self.end_s:
            return 0.0
        if self.rising:
            return self.extra_kw * min(1, (stamp - self.start_s + INTERVAL_SECONDS) / (self.end_s - self.start_s))
        return self.extra_kw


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


def room_load_components(sector: str, room: Room, tick: int, events: tuple = (), *, seed=None) -> tuple[float, float, float]:
    start_s = tick * INTERVAL_SECONDS
    local_day, local_second = divmod(start_s + OFFSET_SECONDS, 86400)
    scheduled = is_scheduled(room, start_s)
    weekday = (local_day + 3) % 7
    activity = 0.25 if weekday >= 5 and sector in ("education", "commercial") else 1
    temperature_factor = 1 + 0.12 * cos((local_second / 3600 - 15) * pi / 12)
    key = f"{sector}:{room.id}:{tick}"
    noise = Random(key if seed is None else f"{seed}:{key}").uniform(0.94, 1.06)
    extra_kw = sum(event.extra_at(start_s) for event in events if event.room_id == room.id)
    return room.base_kw * noise, scheduled * room.active_kw * activity * temperature_factor * noise, extra_kw * noise


def destination_id(shift):
    return str(shift.destination_id or shift.room_id)


def shift_affects(shift, room_id):
    return room_id in (str(shift.room_id), destination_id(shift))


def shifted_work(sector, room, tick, active, shifts, *, forecast=False, seed=None):
    stamp = tick * INTERVAL_SECONDS
    if any(str(s.room_id) == room.id and s.start <= stamp < s.end for s in shifts):
        active = 0.0
    for shift in shifts:
        original = stamp - shift.delay
        if destination_id(shift) == room.id and shift.start <= original < shift.end:
            captured = Room(room.id, room.name, 0, shift.active_kw, ((0, 24),))
            _, moved, _ = room_load_components(shift.sector, captured, original // INTERVAL_SECONDS, seed=seed)
            if forecast:
                moved *= shift.scales[((original + OFFSET_SECONDS) // 3600) - ((shift.start + OFFSET_SECONDS) // 3600)]
            active += moved
    return active


def room_reading(sector: str, room: Room, tick: int, events: tuple = (), shifts: tuple = (), *, seed=None) -> RoomReading:
    start_s = tick * INTERVAL_SECONDS
    for event in events:
        if event.meter_room is not None and event.room_id == room.id and event.start_s <= start_s < event.end_s:
            room = event.meter_room
            sector = event.meter_sector or sector
            break
    base, work, extra = room_load_components(sector, room, tick, events, seed=seed)
    displaced = any(str(s.room_id) == room.id and s.start <= start_s < s.end for s in shifts)
    received = any(destination_id(s) == room.id and s.start + s.delay <= start_s < s.end + s.delay for s in shifts)
    scheduled = received or (is_scheduled(room, start_s) and not displaced)
    return RoomReading(room.id, start_s, base + shifted_work(sector, room, tick, work, shifts, seed=seed) + extra,
                       scheduled, room.base_kw)


def snapshot(sector: str, now: datetime, events: tuple = (), *, site=None, shifts=(), tariff=None) -> dict:
    name, rooms = PRESETS[sector] if site is None else site
    bucket = int(now.timestamp()) // INTERVAL_SECONDS
    interval_start = bucket * INTERVAL_SECONDS
    local_day = (interval_start + OFFSET_SECONDS) // 86400
    first_bucket = (local_day * 86400 - OFFSET_SECONDS) // INTERVAL_SECONDS
    def rate(tick):
        return tariff.rate_paise((tick * INTERVAL_SECONDS + OFFSET_SECONDS) % 86400 // 60) / 100 if tariff else 8
    rate_inr_per_kwh = rate(bucket)
    room_results = []
    total_power_by_interval = [0.0] * (bucket - first_bucket + 1)

    for room in rooms:
        room_events = tuple(event for event in events if event.room_id == room.id)
        room_shifts = tuple(s for s in shifts if shift_affects(s, room.id))
        power_by_interval = []
        for index, tick in enumerate(range(first_bucket, bucket + 1)):
            point = room_reading(sector, room, tick, room_events, room_shifts)
            power = point.power_kw
            power_by_interval.append(power)
            total_power_by_interval[index] += power

        completed = sum(power_by_interval[:-1]) * INTERVAL_SECONDS
        partial = power_by_interval[-1] * (now.timestamp() - interval_start)
        room_results.append({
            "id": room.id,
            "name": room.name,
            "power_kw": power_by_interval[-1],
            "scheduled": point.scheduled,
            "energy_today_kwh": (completed + partial) / 3600,
            "cost_today_inr": (sum(kw * rate(first_bucket + i) * INTERVAL_SECONDS
                                  for i, kw in enumerate(power_by_interval[:-1])) + partial * rate(bucket)) / 3600,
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
            "cost_today_inr": sum(r["cost_today_inr"] for r in room_results),
            "peak_today_kw": max(total_power_by_interval),
        },
        "rooms": room_results,
        "history_today": history,
    }
