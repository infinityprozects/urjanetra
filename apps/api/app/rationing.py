from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from itertools import product

from .simulation import PRESETS

SLOT_SECONDS = 900
CUT_SLOTS = 4
STANDBY_W = sum(round(room.base_kw * 1000) for room in PRESETS["education"][1])


@dataclass(frozen=True)
class RoomOption:
    name: str
    capacity: int
    equipment: frozenset[str]


@dataclass(frozen=True)
class Activity:
    name: str
    people: int
    equipment: str
    start: int
    duration: int
    deadline: int
    original_room: str
    room_power_w: dict[str, int]
    movable: bool = True


ROOMS = {
    "lab": RoomOption("Computer lab", 32, frozenset({"display", "workstations"})),
    "classroom": RoomOption("Classroom", 30, frozenset({"display"})),
    "library": RoomOption("Library", 24, frozenset({"seating"})),
}
ACTIVITIES = (
    Activity("Digital skills workshop", 24, "display", 0, 2, 2, "lab", {"lab": 4200, "classroom": 2200}),
    Activity("Video editing session", 8, "workstations", 2, 2, 6, "lab", {"lab": 2400}),
    Activity("Library study", 16, "seating", 0, 4, 4, "library", {"library": 450}, movable=False),
)


def _options(activity: Activity):
    for room_id, room in ROOMS.items():
        if room_id != activity.original_room and not activity.movable:
            continue
        if room.capacity < activity.people or activity.equipment not in room.equipment or room_id not in activity.room_power_w:
            continue
        for start in range(activity.start, activity.deadline - activity.duration + 1):
            yield room_id, start


def _loads(assignments):
    loads = [STANDBY_W] * max(activity.deadline for activity in ACTIVITIES)
    booked = set()
    for activity, (room, start) in zip(ACTIVITIES, assignments):
        for slot in range(start, start + activity.duration):
            if (room, slot) in booked:
                return None
            booked.add((room, slot))
            loads[slot] += activity.room_power_w[room]
    return loads


def describe_schedule(assignments):
    return [{
        "activity": activity.name,
        "people": activity.people,
        "required_equipment": activity.equipment,
        "room_id": room_id,
        "room_name": ROOMS[room_id].name,
        "room_capacity": ROOMS[room_id].capacity,
        "start_min": start * SLOT_SECONDS // 60,
        "end_min": (start + activity.duration) * SLOT_SECONDS // 60,
        "deadline_min": activity.deadline * SLOT_SECONDS // 60,
        "load_kw": activity.room_power_w[room_id] / 1000,
    } for activity, (room_id, start) in zip(ACTIVITIES, assignments)]


def baseline_assignments():
    return tuple((activity.original_room, activity.start) for activity in ACTIVITIES)


def valid_schedules():
    for assignments in product(*(_options(activity) for activity in ACTIVITIES)):
        loads = _loads(assignments)
        if loads is not None:
            yield assignments, loads


def plan_supply_cut(capacity_w: int) -> dict:
    baseline = baseline_assignments()
    baseline_loads = _loads(baseline)
    result = {
        "capacity_kw": capacity_w / 1000,
        "protected_kw": STANDBY_W / 1000,
        "protected_loads": [{"room_name": room.name, "kw": room.base_kw} for room in PRESETS["education"][1]],
        "essential_shortfall_kw": max(0, STANDBY_W - capacity_w) / 1000,
        "baseline_peak_kw": max(baseline_loads[:CUT_SLOTS]) / 1000,
        "baseline": describe_schedule(baseline),
        "baseline_slots_kw": [watts / 1000 for watts in baseline_loads[:CUT_SLOTS]],
        "restoration_min": CUT_SLOTS * SLOT_SECONDS // 60,
    }
    if capacity_w < STANDBY_W:
        return {**result, "feasible": False, "reason": "The supply limit is below the protected campus standby load."}

    candidates = []
    for assignments, loads in valid_schedules():
        complete_in_cut = sum(
            start + activity.duration <= CUT_SLOTS for activity, (_, start) in zip(ACTIVITIES, assignments)
        )
        moves = sum(room_id != activity.original_room for activity, (room_id, _) in zip(ACTIVITIES, assignments))
        delay = sum(start - activity.start for activity, (_, start) in zip(ACTIVITIES, assignments))
        peak = max(loads[:CUT_SLOTS])
        candidates.append(((-complete_in_cut, moves, delay, peak), assignments, loads))
    feasible = [candidate for candidate in candidates if candidate[0][-1] <= capacity_w]
    if not feasible:
        min_peak = min((candidate[0][-1] for candidate in candidates), default=None)
        return {
            **result,
            "feasible": False,
            "minimum_service_peak_kw": min_peak / 1000 if min_peak is not None else None,
            "reason": "Protected loads fit, but no compatible room and schedule can serve all activities by their deadlines under this limit.",
        }
    score, assignments, loads = min(feasible)
    return {
        **result,
        "feasible": True,
        "proposed": describe_schedule(assignments),
        "proposed_peak_kw": score[-1] / 1000,
        "completed_during_cut": -score[0],
        "proposed_slots_kw": [watts / 1000 for watts in loads[:CUT_SLOTS]],
    }


def cut_view(row: dict, now: datetime) -> dict:
    starts_at = datetime.fromisoformat(row["starts_at"].replace("Z", "+00:00"))
    ends_at = starts_at + timedelta(seconds=CUT_SLOTS * SLOT_SECONDS)
    return {
        "id": row["id"],
        "starts_at": starts_at.astimezone(timezone.utc).isoformat(),
        "ends_at": ends_at.isoformat(),
        "status": "scheduled" if now < starts_at else "active" if now < ends_at else "ended",
        "plan": plan_supply_cut(row["capacity_w"]),
    }
