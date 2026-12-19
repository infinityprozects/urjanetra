import hashlib
import json
import logging
import os
from uuid import UUID
from datetime import date, datetime, timedelta, timezone
from typing import Literal, Optional
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request as IncomingRequest
from starlette.concurrency import run_in_threadpool
from pydantic import BaseModel, Field, model_validator

from .room_forecast import room_forecast
from .schedule_preview import find_schedule, schedule_preview
from .triage import group_occurrences, grouped_alerts
from .alerts import after_hours_alerts
from .billing import Tariff, bill_inputs, month_bounds
from .bill_review import MAX_BYTES, BillFields, parse_bill_in_worker, reconcile_bill
from .budgeting import monthly_bill, plan_monthly_budget
from .clock import RunClock, StaleRevision, parse_timestamp as _timestamp
from .corrections import compare_correction
from .forecast import DEFAULT_LIMIT_KW, HISTORY_HOURS, HOUR, fit_forecast, hour_start, meter_history, predicted_breaches
from .investigations import investigate_after_hours
from .rationing import SLOT_SECONDS, cut_view
from .simulation import INTERVAL_SECONDS, PRESETS, LoadEvent, is_scheduled, room_reading, snapshot
from .submetering import analyze_campus

router = APIRouter(prefix="/v1/demo/run")
logger = logging.getLogger(__name__)


class RunChange(BaseModel):
    revision: int = Field(ge=0)
    action: Literal["pause", "resume", "speed", "after_hours_load", "apply_correction", "supply_cut"]
    speed: Literal[1, 10, 60, 1440, None] = None
    alert_id: str = Field(default="", max_length=100)
    confirmed_discretionary: bool = False
    capacity_w: int = Field(default=-1)

    @model_validator(mode="after")
    def validate_speed(self):
        if (self.action == "speed") != (self.speed is not None):
            raise ValueError("Supply a speed only for a speed change.")
        if self.action == "apply_correction" and not (self.alert_id and self.confirmed_discretionary):
            raise ValueError("Confirm that it is safe to switch off the discretionary load.")
        if self.action == "supply_cut" and not 0 <= self.capacity_w <= 100000:
            raise ValueError("Available power must be from 0 to 100 kW.")
        return self


class TaskChange(BaseModel):
    action: Literal["assign", "start", "complete"]
    alert_id: str = Field(max_length=100)
    assignee: str = Field(default="", max_length=80)
    comparison_id: Optional[UUID] = None


def _store(method, filters, data=None, prefer=None, resource="demo_runs"):
    url = os.environ.get("SUPABASE_URL")
    secret = os.environ.get("SUPABASE_SECRET_KEY")
    legacy = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not (secret or legacy):
        raise HTTPException(503, "Demo persistence is not configured.")

    headers = {"apikey": secret or legacy, "Content-Type": "application/json"}
    if not secret:
        headers["Authorization"] = f"Bearer {legacy}"
    if prefer:
        headers["Prefer"] = prefer
    request = Request(
        f"{url.rstrip('/')}/rest/v1/{resource}?{urlencode(filters)}",
        data=json.dumps(data).encode() if data is not None else None,
        headers=headers,
        method=method,
    )
    try:
        with urlopen(request, timeout=4) as response:
            body = response.read()
        return json.loads(body) if body else []
    except (OSError, ValueError) as error:
        if isinstance(error, HTTPError) and error.code == 404:
            if resource == "demo_corrective_tasks":
                raise HTTPException(503, "Apply the corrective tasks migration in Supabase to use accountability.") from error
            if resource == "demo_corrections":
                return None
            if resource == "rpc/apply_demo_correction":
                raise HTTPException(503, "Apply the demo corrections migration in Supabase to save a comparison.") from error
            if resource in ("demo_supply_cuts", "rpc/schedule_demo_supply_cut"):
                raise HTTPException(503, "Apply the supply cut migration in Supabase to use power rationing.") from error
        logger.warning("Demo persistence request failed (%s, status=%s)", method, getattr(error, "code", None))
        raise HTTPException(503, "Demo persistence is temporarily unavailable.") from error


def _session_filters(token):
    return {"session_hash": f"eq.{hashlib.sha256(token.encode()).hexdigest()}"}


def _find(filters):
    rows = _store("GET", filters)
    return rows[0] if rows else None


def _read(filters):
    row = _find(filters)
    if row is None:
        raise HTTPException(404, "No demo run for this session.")
    return row


def _clock(row):
    return RunClock(
        real_anchor=_timestamp(row["real_anchor"]),
        virtual_anchor=_timestamp(row["virtual_anchor"]),
        revision=row["revision"],
        speed=row["speed"],
        running=row["running"],
    )


def _load_event(event):
    return LoadEvent(
        event["room_id"], int(_timestamp(event["starts_at"]).timestamp()),
        int(_timestamp(event["ends_at"]).timestamp()), float(event["extra_kw"]),
    )


def _comparisons(row):
    corrections = _store("GET", {
        "run_id": f'eq.{row["id"]}',
        "select": "id,starts_at,ends_at,rate_inr_per_kwh,event:demo_run_events(room_id,starts_at,ends_at,extra_kw)",
        "order": "created_at.desc",
    }, resource="demo_corrections")
    if corrections is None:
        return None
    comparisons = []
    for correction in corrections:
        event = _load_event(correction["event"])
        start_s = int(_timestamp(correction["starts_at"]).timestamp())
        end_s = int(_timestamp(correction["ends_at"]).timestamp())
        rate = float(correction["rate_inr_per_kwh"])
        comparisons.append({
            "id": correction["id"],
            "alert_id": f"after-hours:{event.room_id}:{start_s}",
            "original_run_id": row["id"],
            "starts_at": correction["starts_at"],
            "ends_at": correction["ends_at"],
            **compare_correction(row["sector"], event, start_s, end_s, rate),
        })
    return comparisons


def _view(row):
    clock = _clock(row)
    now = clock.virtual_time(datetime.now(timezone.utc))
    lookback = now - timedelta(hours=25)
    events = _store("GET", {
        "run_id": f'eq.{row["id"]}',
        "created_revision": f'lte.{row["revision"]}',
        "ends_at": f"gt.{lookback.isoformat()}",
        "order": "starts_at.desc",
    }, resource="demo_run_events")
    loads = tuple(_load_event(event) for event in events)
    observed_snapshot = snapshot(row["sector"], now, loads)
    rate = observed_snapshot["rate_inr_per_kwh"]
    cutoff = now - timedelta(hours=24)
    alerts = [alert for alert in _observed_occurrences(row["sector"], events, int(now.timestamp()), rate)
              if _timestamp(alert["detected_ts"]) > cutoff]
    return {
        "id": row["id"],
        "revision": clock.revision,
        "speed": clock.speed,
        "running": clock.running,
        "snapshot": observed_snapshot,
        "events": [{
            "id": event["id"],
            "starts_at": event["starts_at"],
            "ends_at": event["ends_at"],
            "status": "scheduled" if now < _timestamp(event["starts_at"])
            else "active" if now < _timestamp(event["ends_at"]) else "ended",
        } for event in events],
        "alerts": grouped_alerts(group_occurrences((alert, {}) for alert in alerts)),
    }


def _observed_occurrences(sector, events, now_s, rate):
    rooms = {room.id: room for room in PRESETS[sector][1]}
    for event in events:
        load = _load_event(event)
        room = rooms.get(load.room_id)
        if room is None:
            continue
        readings = (room_reading(sector, room, tick, (load,))
                    for tick in range(load.start_s // INTERVAL_SECONDS,
                                      min(load.end_s, now_s) // INTERVAL_SECONDS))
        for alert in after_hours_alerts(readings):
            yield {**alert, "room_name": room.name,
                   "investigation": investigate_after_hours(alert, rate)}


def _demo_occurrences(row, alert_id=None):
    now_s = int(_clock(row).virtual_time(datetime.now(timezone.utc)).timestamp())
    sector = row["sector"]
    filters = {
        "run_id": f'eq.{row["id"]}',
        "created_revision": f'lte.{row["revision"]}',
        "order": "id",
        "limit": "100",
    }
    if alert_id:
        try:
            room_id, start = alert_id.removeprefix("after-hours:").rsplit(":", 1)
            stamp = datetime.fromtimestamp(int(start), timezone.utc).isoformat()
        except (ValueError, OverflowError, OSError):
            return []
        filters.update(room_id=f"eq.{room_id}", starts_at=f"eq.{stamp}")
    rate = snapshot(sector, datetime.fromtimestamp(now_s, timezone.utc))["rate_inr_per_kwh"]
    occurrences = []
    while True:
        events = _store("GET", filters, resource="demo_run_events")
        occurrences.extend(alert for alert in _observed_occurrences(sector, events, now_s, rate)
                           if not alert_id or alert["id"] == alert_id)
        if len(events) < 100:
            return occurrences
        filters["id"] = "gt." + events[-1]["id"]


@router.get("/accountability")
def read_demo_accountability(x_demo_session: str = Header(pattern=r"^[0-9a-f]{64}$")):
    row = _read(_session_filters(x_demo_session))
    tasks = _task_rows(row)
    comparisons = {item["id"]: item for item in (_comparisons(row) or [])} if any(task["comparison_id"] for task in tasks) else {}
    return {"tasks": [{
        **task,
        "alert_id": _task_alert_id(task["starts_at"]),
        "evidence": comparisons.get(task["comparison_id"]),
    } for task in tasks]}


def _task_alert_id(starts_at):
    return f"after-hours:classroom:{int(_timestamp(starts_at).timestamp())}"


def _task_rows(row):
    return _store("GET", {"run_id": f'eq.{row["id"]}', "order": "created_at.desc"}, resource="demo_corrective_tasks")


@router.post("/accountability")
def change_demo_task(change: TaskChange, x_demo_session: str = Header(pattern=r"^[0-9a-f]{64}$")):
    row = _read(_session_filters(x_demo_session))
    task = next((item for item in _task_rows(row) if _task_alert_id(item["starts_at"]) == change.alert_id), None)
    if change.action == "assign":
        assignee = change.assignee.strip()
        if not assignee:
            raise HTTPException(422, "Enter an assignee name.")
        if task:
            raise HTTPException(409, "This investigation already has an assigned task.")
        alert = next((item for item in _demo_occurrences(row, change.alert_id) if item["room_id"] == "classroom"), None)
        if alert is None:
            raise HTTPException(404, "This classroom alert is unavailable in the current run.")
        created = _store("POST", {"on_conflict": "run_id,starts_at"}, {
            "run_id": row["id"], "starts_at": alert["first_observed_ts"], "assignee": assignee,
        }, "resolution=ignore-duplicates,return=representation", resource="demo_corrective_tasks")
        if not created:
            raise HTTPException(409, "This investigation already has an assigned task.")
        return {"status": "assigned"}

    if task is None:
        raise HTTPException(404, "Assign a task before updating its status.")
    current, target = ("assigned", "in_progress") if change.action == "start" else ("in_progress", "completed")
    update = {"status": target, "updated_at": datetime.now(timezone.utc).isoformat()}
    if target == "completed":
        comparison_id = str(change.comparison_id)
        evidence = _store("GET", {
            "id": f"eq.{comparison_id}",
            "run_id": f'eq.{row["id"]}',
            "starts_at": f'eq.{task["starts_at"]}',
            "select": "id",
        }, resource="demo_corrections") if change.comparison_id else []
        if not evidence:
            raise HTTPException(422, "Choose the saved corrective replay for this investigation.")
        update["comparison_id"] = comparison_id
    updated = _store("PATCH", {
        "id": f'eq.{task["id"]}', "run_id": f'eq.{row["id"]}', "status": f"eq.{current}",
    }, update, "return=representation", resource="demo_corrective_tasks")
    if not updated:
        raise HTTPException(409, "The task status changed. Refresh and try again.")
    return {"status": target}


@router.get("")
def read_demo_run(x_demo_session: str = Header(pattern=r"^[0-9a-f]{64}$"), comparisons: bool = False):
    row = _read(_session_filters(x_demo_session))
    view = _view(row)
    if comparisons:
        saved = _comparisons(row)
        view["case_groups"] = [group["occurrences"] for group in group_occurrences((alert, {}) for alert in _demo_occurrences(row))]
        view["comparisons"] = saved or []
        view["comparisons_ready"] = saved is not None
    return view


@router.get("/room-forecast")
def demo_room_forecast(x_demo_session: str = Header(pattern=r"^[0-9a-f]{64}$")):
    row = _read(_session_filters(x_demo_session))
    now = _clock(row).virtual_time(datetime.now(timezone.utc))
    name, rooms = PRESETS[row["sector"]]
    return room_forecast(name, row["sector"], rooms, now)


def demo_schedule_preview(sector, now, room_id, max_delay, objective, target_peak_kw=None):
    name, rooms = PRESETS[sector]
    selected = next((room for room in rooms if room.id == room_id), None)
    if room_id is not None and selected is None:
        raise HTTPException(404, "This room is unavailable in the selected preset.")
    forecast = room_forecast(name, sector, rooms, now)
    if selected is None:
        result = find_schedule(forecast, sector, rooms, max_delay, objective, Tariff(), target_peak_kw=target_peak_kw)
    else:
        result = schedule_preview(forecast, sector, rooms, selected, max_delay, objective, Tariff(),
                                  target_peak_kw=target_peak_kw)
    if target_peak_kw is not None:
        result.update(target_peak_kw=target_peak_kw, meets_target=result["proposed"]["peak_kw"] <= target_peak_kw)
    return result


@router.get("/optimized-future")
def demo_optimized_future(room_id: Optional[str] = None, max_delay: int = Query(2, ge=0, le=6),
                          objective: Literal["peak", "cost"] = "peak",
                          target_peak_kw: Optional[float] = Query(None, ge=0, le=1_000_000),
                          x_demo_session: str = Header(pattern=r"^[a-f0-9]{64}$")):
    row = _read(_session_filters(x_demo_session))
    now = _clock(row).virtual_time(datetime.now(timezone.utc))
    return demo_schedule_preview(row["sector"], now, room_id, max_delay, objective, target_peak_kw)


@router.get("/forecast")
def read_demo_forecast(
    x_demo_session: str = Header(pattern=r"^[0-9a-f]{64}$"),
    limit_kw: float = Query(default=DEFAULT_LIMIT_KW, gt=0, le=10000),
):
    row = _read(_session_filters(x_demo_session))
    now = _clock(row).virtual_time(datetime.now(timezone.utc))
    cutoff = hour_start(now.timestamp())
    lookback = datetime.fromtimestamp(cutoff - HISTORY_HOURS * HOUR, timezone.utc)
    events = _store("GET", {
        "run_id": f'eq.{row["id"]}',
        "created_revision": f'lte.{row["revision"]}',
        "ends_at": f"gt.{lookback.isoformat()}",
        "starts_at": f"lt.{datetime.fromtimestamp(cutoff, timezone.utc).isoformat()}",
        "select": "room_id,starts_at,ends_at,extra_kw",
    }, resource="demo_run_events")
    history = meter_history(row["sector"], cutoff, tuple(_load_event(event) for event in events))
    forecast = fit_forecast(history, cutoff + HOUR)
    return {
        **forecast,
        "run_id": row["id"],
        "site_name": PRESETS[row["sector"]][0],
        "limit_kw": limit_kw,
        "history_cutoff_ts": datetime.fromtimestamp(cutoff, timezone.utc).isoformat(),
        "alerts": predicted_breaches(forecast["hours"], limit_kw),
    }


@router.get("/intelligence")
def read_demo_intelligence(x_demo_session: str = Header(pattern=r"^[0-9a-f]{64}$"), room_id: str = Query("", max_length=80)):
    from .site_setup import Equipment, presets
    from .site_intelligence import analyze
    row = _read(_session_filters(x_demo_session))
    now = _clock(row).virtual_time(datetime.now(timezone.utc))
    sector = row["sector"]
    name, all_rooms = PRESETS[sector]
    rooms = tuple(r for r in all_rooms if not room_id or r.id == room_id)
    if not rooms:
        raise HTTPException(404, "Choose a room from this demo.")
    inventory = {r["schedule_from"]: (r["name"], [Equipment.model_validate(e) for e in r["equipment"]])
                 for r in presets()[sector]["rooms"]}
    events = _store("GET", {"run_id": f'eq.{row["id"]}', "created_revision": f'lte.{row["revision"]}',
                    "ends_at": f"gt.{(now - timedelta(hours=49)).isoformat()}", "starts_at": f"lt.{now.isoformat()}",
                    "select": "room_id,starts_at,ends_at,extra_kw"}, resource="demo_run_events")
    return analyze(name, sector, inventory, rooms, now, tuple(_load_event(e) for e in events), ())


@router.get("/submetering")
def read_demo_submetering(x_demo_session: str = Header(pattern=r"^[0-9a-f]{64}$")):
    row = _read(_session_filters(x_demo_session))
    if row["sector"] != "education":
        raise HTTPException(422, "The submetering model is trained for the campus demo.")
    now = _clock(row).virtual_time(datetime.now(timezone.utc))
    lookback = now - timedelta(minutes=70)
    events = _store("GET", {
        "run_id": f'eq.{row["id"]}',
        "created_revision": f'lte.{row["revision"]}',
        "ends_at": f"gt.{lookback.isoformat()}",
        "starts_at": f"lt.{now.isoformat()}",
        "select": "room_id,starts_at,ends_at,extra_kw",
    }, resource="demo_run_events")
    return analyze_campus(now, tuple(_load_event(event) for event in events))


@router.get("/rationing")
def read_demo_supply_cut(
    x_demo_session: str = Header(pattern=r"^[0-9a-f]{64}$"),
    cut_id: str = Query(default="", pattern=r"^([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})?$"),
):
    row = _read(_session_filters(x_demo_session))
    filters = {"run_id": f'eq.{row["id"]}', "order": "created_revision.desc", "limit": "1"}
    if cut_id:
        filters["id"] = f"eq.{cut_id}"
    cuts = _store("GET", filters, resource="demo_supply_cuts")
    if not cuts:
        return {"cut": None}
    now = _clock(row).virtual_time(datetime.now(timezone.utc))
    return {"cut": cut_view(cuts[0], now)}


def _demo_tariff(
    regular_paise: int = Query(800, ge=0, le=100000),
    reduced_paise: int = Query(500, ge=0, le=100000),
    reduced_start_min: int = Query(1080, ge=0, lt=1440),
    reduced_end_min: int = Query(1110, ge=0, lt=1440),
    reduced_enabled: bool = True,
) -> Tariff:
    if reduced_enabled and (
        reduced_paise > regular_paise or reduced_start_min == reduced_end_min
        or reduced_start_min % 15 or reduced_end_min % 15
    ):
        raise HTTPException(422, "Use distinct quarter-hour tariff boundaries and a reduced rate no higher than the regular rate.")
    return Tariff(regular_paise, reduced_paise, reduced_start_min, reduced_end_min, reduced_enabled)


@router.get("/monitor")
def demo_monitor(x_demo_session: str = Header(pattern=r"^[0-9a-f]{64}$"), days: int = Query(1, ge=1, le=31),
                 first: Optional[date] = None, last: Optional[date] = None, tariff: Tariff = Depends(_demo_tariff)):
    from .meter_monitor import preset_report
    row = _read(_session_filters(x_demo_session))
    now = _clock(row).virtual_time(datetime.now(timezone.utc))
    start, _ = month_bounds(int(now.timestamp()))
    events = []
    while True:
        records = _store("GET", {"run_id": "eq." + row["id"], "created_revision": f'lte.{row["revision"]}',
                                 "ends_at": "gt." + datetime.fromtimestamp(start, timezone.utc).isoformat(),
                                 "order": "id", "limit": "100", "offset": str(len(events))}, resource="demo_run_events")
        events.extend(records)
        if len(records) < 100:
            break
    try:
        projected = monthly_bill(_monthly_inputs(row, tariff, None), tariff)["month_end"]
        return preset_report(row["sector"], now, days, first, last, tariff, tuple(_load_event(e) for e in events), projected)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@router.get("/history")
def demo_history(x_demo_session: str = Header(pattern=r"^[0-9a-f]{64}$"), start: Optional[int] = None,
                 end: Optional[int] = None, tariff: Tariff = Depends(_demo_tariff)):
    from .twin_history import history_window, preset_history
    row = _read(_session_filters(x_demo_session))
    now = _clock(row).virtual_time(datetime.now(timezone.utc))
    try:
        bounds = history_window(now.timestamp(), start, end)
    except ValueError as err:
        raise HTTPException(422, str(err)) from err
    events = _store("GET", {"run_id": f'eq.{row["id"]}', "created_revision": f'lte.{row["revision"]}',
                    "ends_at": f"gt.{datetime.fromtimestamp(bounds[2], timezone.utc).isoformat()}",
                    "starts_at": f"lt.{datetime.fromtimestamp(bounds[3], timezone.utc).isoformat()}",
                    "select": "room_id,starts_at,ends_at,extra_kw"}, resource="demo_run_events")
    return preset_history(row["sector"], bounds, tuple(_load_event(e) for e in events), tariff)


def _monthly_inputs(row, tariff: Tariff, as_of: Optional[int]):
    now = _clock(row).virtual_time(datetime.now(timezone.utc))
    latest = int(now.timestamp()) // INTERVAL_SECONDS * INTERVAL_SECONDS
    month_start, _ = month_bounds(latest)
    cutoff = latest if as_of is None else as_of
    if not month_start <= cutoff <= latest or cutoff % INTERVAL_SECONDS:
        raise HTTPException(409, "The billing snapshot is no longer in the current simulated month. Use the latest readings.")
    lookback = min(month_start, hour_start(cutoff) - HISTORY_HOURS * HOUR)
    events = _store("GET", {
        "run_id": f'eq.{row["id"]}',
        "created_revision": f'lte.{row["revision"]}',
        "ends_at": f"gt.{datetime.fromtimestamp(lookback, timezone.utc).isoformat()}",
        "starts_at": f"lt.{datetime.fromtimestamp(cutoff, timezone.utc).isoformat()}",
        "select": "room_id,starts_at,ends_at,extra_kw",
    }, resource="demo_run_events")
    return bill_inputs(row["sector"], cutoff, tariff, tuple(_load_event(event) for event in events))


@router.get("/billing")
def read_demo_billing(
    x_demo_session: str = Header(pattern=r"^[0-9a-f]{64}$"),
    as_of: Optional[int] = Query(default=None, ge=0),
    tariff: Tariff = Depends(_demo_tariff),
):
    row = _read(_session_filters(x_demo_session))
    return monthly_bill(_monthly_inputs(row, tariff, as_of), tariff)


@router.get("/budget")
def read_demo_budget(
    x_demo_session: str = Header(pattern=r"^[0-9a-f]{64}$"),
    budget_paise: int = Query(ge=0, le=1000000000),
    as_of: Optional[int] = Query(default=None, ge=0),
    tariff: Tariff = Depends(_demo_tariff),
):
    row = _read(_session_filters(x_demo_session))
    return plan_monthly_budget(_monthly_inputs(row, tariff, as_of), tariff, budget_paise)


@router.post("/bill/extract")
async def extract_demo_bill(request: IncomingRequest, x_demo_session: str = Header(pattern=r"^[0-9a-f]{64}$")):
    await run_in_threadpool(_read, _session_filters(x_demo_session))
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_BYTES:
            raise HTTPException(413, "Upload a bill up to 5 MB.")
        data.extend(chunk)
    try:
        return await run_in_threadpool(parse_bill_in_worker, bytes(data))
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


@router.post("/bill/reconcile")
def reconcile_demo_bill(fields: BillFields, x_demo_session: str = Header(pattern=r"^[0-9a-f]{64}$")):
    _read(_session_filters(x_demo_session))
    return reconcile_bill(fields)


@router.post("")
def open_demo_run(x_demo_session: str = Header(pattern=r"^[0-9a-f]{64}$")):
    filters = _session_filters(x_demo_session)
    row = _find(filters)
    if row is None:
        stamp = datetime.now(timezone.utc).isoformat()
        _store(
            "POST",
            {"on_conflict": "session_hash"},
            {
                "session_hash": hashlib.sha256(x_demo_session.encode()).hexdigest(),
                "real_anchor": stamp,
                "virtual_anchor": stamp,
            },
            "resolution=ignore-duplicates",
        )
        row = _read(filters)
    return _view(row)


def _schedule_after_hours(row, filters, expected_revision):
    now = _clock(row).virtual_time(datetime.now(timezone.utc))
    room = PRESETS["education"][1][0]
    first_tick = int(now.timestamp()) // INTERVAL_SECONDS + 1
    for tick in range(first_tick, first_tick + 86400 // INTERVAL_SECONDS):
        start = tick * INTERVAL_SECONDS
        if all(not is_scheduled(room, start + offset) for offset in range(0, 1800, INTERVAL_SECONDS)):
            break
    else:
        raise HTTPException(409, "No after-hours window is available in the next day.")
    result = _store("POST", {}, {
        "session_digest": filters["session_hash"].removeprefix("eq."),
        "expected_revision": expected_revision,
        "event_start": datetime.fromtimestamp(start, timezone.utc).isoformat(),
        "observed_virtual_time": now.isoformat(),
    }, resource="rpc/schedule_demo_after_hours_load")
    if result == "already_scheduled":
        raise HTTPException(409, "An after-hours event is already scheduled or active.")
    if result != "scheduled":
        raise HTTPException(409, "The run changed or does not support this event. Refresh and retry.")
    return _view(_read(filters))


def _apply_correction(row, filters, change):
    if row["revision"] != change.revision:
        raise HTTPException(409, "The run changed. Reload the investigation and review it again.")
    alert = next(iter(_demo_occurrences(row, change.alert_id)), None)
    if alert is None:
        raise HTTPException(404, "This alert is unavailable in the current run.")
    result = _store("POST", {}, {
        "session_digest": filters["session_hash"].removeprefix("eq."),
        "expected_revision": change.revision,
        "window_start": alert["first_observed_ts"],
        "demo_rate": alert["investigation"]["preview"]["rate_inr_per_kwh"],
    }, resource="rpc/apply_demo_correction")
    if result["status"] == "stale":
        raise HTTPException(409, "The run changed. Reload the investigation and review it again.")
    if result["status"] != "applied":
        raise HTTPException(409, "No supported discretionary load is available for this corrective replay.")
    return {"comparison_id": result["id"]}


def _schedule_supply_cut(row, filters, change):
    now = _clock(row).virtual_time(datetime.now(timezone.utc))
    next_slot = (int(now.timestamp()) // SLOT_SECONDS + 1) * SLOT_SECONDS
    result = _store("POST", {}, {
        "session_digest": filters["session_hash"].removeprefix("eq."),
        "expected_revision": change.revision,
        "cut_start": datetime.fromtimestamp(next_slot, timezone.utc).isoformat(),
        "available_w": change.capacity_w,
    }, resource="rpc/schedule_demo_supply_cut")
    if result["status"] != "scheduled":
        raise HTTPException(409, "The run changed or does not support supply cuts. Reload and try again.")
    return {"supply_cut_id": result["id"]}


@router.patch("")
def change_demo_run(change: RunChange, x_demo_session: str = Header(pattern=r"^[0-9a-f]{64}$")):
    filters = _session_filters(x_demo_session)
    row = _read(filters)
    if change.action == "after_hours_load":
        return _schedule_after_hours(row, filters, change.revision)
    if change.action == "apply_correction":
        return _apply_correction(row, filters, change)
    if change.action == "supply_cut":
        return _schedule_supply_cut(row, filters, change)
    clock = _clock(row)
    try:
        next_clock = clock.transition(
            datetime.now(timezone.utc),
            expected_revision=change.revision,
            speed=change.speed if change.action == "speed" else None,
            running={"pause": False, "resume": True}.get(change.action),
        )
    except StaleRevision as error:
        raise HTTPException(409, str(error)) from error

    rows = _store(
        "PATCH",
        {**filters, "revision": f"eq.{change.revision}"},
        {
            "real_anchor": next_clock.real_anchor.isoformat(),
            "virtual_anchor": next_clock.virtual_anchor.isoformat(),
            "revision": next_clock.revision,
            "speed": next_clock.speed,
            "running": next_clock.running,
        },
        "return=representation",
    )
    if not rows:
        raise HTTPException(409, "The run clock changed. Refresh and retry.")
    return _view(rows[0])
