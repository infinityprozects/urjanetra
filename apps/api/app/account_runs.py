import hashlib
import json
import os
from math import ceil
from dataclasses import asdict
from datetime import date, datetime, timezone
from typing import Literal, Optional
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import UUID

from fastapi import Request as IncomingRequest
from starlette.concurrency import run_in_threadpool
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field, ValidationError, model_validator

from .technicians import MemberChange, Report, assigned_work, auth_account, manage_members
from .budget_search import choose_plan, room_choices
from .site_rationing import SupplyRequest, plan_supply
from .site_approvals import _site_request, save_approvals
from .twin_history import compare_periods, fit_history, history_window, site_periods, versioned_update
from .schedule_preview import apply_approved_forecast, find_schedule, schedule_preview
from .meter_monitor import bounds as monitor_bounds, report as meter_report
from .demand_alerts import observed_windows, forecast_windows
from .forecast import HOUR, calendar_slot, hour_start
from .room_forecast import room_calendar_profile, room_forecast
from .alerts import after_hours_alerts
from .billing import Tariff, month_bounds
from .site_billing import monthly_site_bill
from .clock import parse_timestamp
from .corrections import compare_site_correction
from .investigations import detect_rising_demand, investigate_after_hours, matched_reference
from .triage import group_occurrences, grouped_alerts, occurrence_summary
from .casework import CaseUpdate, STEPS, advance_case, case_state
from .simulation import INTERVAL_SECONDS, OFFSET_SECONDS, shift_affects, LoadEvent, Room, is_scheduled, room_load_components, room_reading
from .site_setup import ApprovedShift, SavedTariff, Site, configured_rooms, read_site

router = APIRouter(prefix="/v1/site/run")
bearer = HTTPBearer(auto_error=False)
EVENT_SECONDS = 30 * 60


class RunChange(BaseModel):
    revision: int = Field(ge=0, le=2147483647)
    action: Literal["pause", "resume", "speed", "after_hours_load", "efficiency_drift", "apply_correction"]
    speed: Literal[1, 10, 60, 1440, None] = None
    room_id: Optional[UUID] = None
    alert_id: Optional[UUID] = None
    confirmed_discretionary: bool = False
    preview_tariff: Optional[SavedTariff] = None

    @model_validator(mode="after")
    def validate_action(self):
        if (self.action == "speed") != (self.speed is not None):
            raise ValueError("Supply a speed only for a speed change.")
        if (self.action in ("after_hours_load", "efficiency_drift")) != (self.room_id is not None):
            raise ValueError("Select a room to schedule an after-hours load.")
        if self.action == "apply_correction":
            if self.alert_id is None or not self.confirmed_discretionary or self.preview_tariff is None:
                raise ValueError("Review the tariff and confirm that the simulated load can be switched off.")
        elif self.alert_id is not None or self.confirmed_discretionary or self.preview_tariff is not None:
            raise ValueError("Supply correction details only when applying a replay.")
        return self


def _rpc(name, payload, *, credentials=None, service=False):
    url = os.environ.get("SUPABASE_URL")
    if service:
        key = os.environ.get("SUPABASE_SECRET_KEY") or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        token = key if key and not key.startswith("sb_secret_") else None
    else:
        if credentials is None:
            raise HTTPException(401, "Sign in to access your site run.")
        key = os.environ.get("SUPABASE_PUBLISHABLE_KEY")
        token = credentials.credentials
    if not url or not key:
        raise HTTPException(503, "Signed-in site runs are unavailable. Check the API's Supabase settings.")
    headers = {"apikey": key, "Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    request = Request(f"{url.rstrip('/')}/rest/v1/rpc/{name}", method="POST", headers=headers,
                      data=json.dumps(payload).encode())
    try:
        with urlopen(request, timeout=4) as response:
            return json.load(response)
    except HTTPError as error:
        if error.code in (401, 403) and not service:
            raise HTTPException(401, "Sign in again to access your site run.") from error
        if error.code == 404:
            feature = "replays" if "replay" in name else "alerts"
            raise HTTPException(503, f"Apply the account site {feature} migration to enable this feature.") from error
        raise HTTPException(503, "Site run persistence is temporarily unavailable.") from error
    except (OSError, ValueError) as error:
        raise HTTPException(503, "Site run persistence is temporarily unavailable.") from error


def _load_run(credentials, change=None, selected=None):
    payload = {"run_action": "read", "selected_event": str(selected) if selected else None}
    if change is not None:
        payload.update(run_action=change.action, expected_revision=change.revision, requested_speed=change.speed)
    run = _rpc("account_site_activity", payload, credentials=credentials)
    if run["status"] == "unauthorized":
        raise HTTPException(401, "Sign in to access your site run.")
    if run["status"] == "no_site":
        raise HTTPException(404, "Set up a site before opening its simulation run.")
    if run["status"] == "stale":
        raise HTTPException(409, "The run clock changed. Refresh and try again.")
    if run["status"] != "ok":
        raise HTTPException(422, "The site run request is invalid.")
    try:
        site = Site.model_validate(run["config"])
    except ValidationError as error:
        raise HTTPException(422, "The saved site has invalid settings. Review them before opening the run.") from error
    return run, site


def _event_load(event):
    context = event["meter_context"]
    return LoadEvent(event["room_id"], int(parse_timestamp(event["starts_at"]).timestamp()),
                     int(parse_timestamp(event["ends_at"]).timestamp()), event["extra_kw"],
                     Room(**context["room"]), context["sector"], context.get("profile") == "rising")


def _observed_alert(load, now_s):
    completed = range(load.start_s // INTERVAL_SECONDS,
                      min(load.end_s, int(now_s)) // INTERVAL_SECONDS)
    readings = [room_reading(load.meter_sector, load.meter_room, tick, (load,)) for tick in completed]
    alert = next(after_hours_alerts(readings), None)
    if alert or len(readings) < 6 or not all(r.scheduled for r in readings):
        return alert
    return detect_rising_demand(readings, [matched_reference(load.meter_sector, load.meter_room, r) for r in readings])


def _run_shifts(run, site):
    return tuple(s for s in site.approved_shifts if str(s.run_id) == run["id"])


def _allocations(run, site):
    return [a for a in site.supply_allocations if str(a.run_id) == run["id"]]


def _reserved_supply(run, site):
    return [(a.start, a.end) for a in _allocations(run, site)]


def _shift_status(shift, now_s):
    if now_s < shift.start:
        return "Scheduled"
    if now_s < shift.start + shift.delay:
        return "Deferred"
    if now_s < shift.end + shift.delay:
        return "Running in new window"
    return "Completed"


def _case_evidence(event, now_s):
    load = _event_load(event)
    alert = _observed_alert(load, now_s)
    if not alert:
        return None
    context = event["meter_context"]
    tariff = Tariff(**context["tariff"]) if context.get("tariff") else None
    excess_kwh = cost = 0.0
    for p in alert["readings"]:
        reference = p.get("expected_kw", alert["threshold_kw"])
        energy = max(0, p["power_kw"] - reference) * p["duration_s"] / 3600
        minute = (int(parse_timestamp(p["start_ts"]).timestamp()) + OFFSET_SECONDS) % 86400 // 60
        rate = tariff.rate_paise(minute) / 100 if tariff else context["rate"]
        excess_kwh += energy
        cost += energy * rate
    observed = sum(p["power_kw"] * p["duration_s"] / 3600 for p in alert["readings"])
    fraction = excess_kwh / observed if observed else 0
    investigation = investigate_after_hours(alert, context["rate"])
    investigation["preview"]["estimated_avoided_inr"] = cost
    return {**alert, "id": event["id"], "kind": alert.get("kind", "after_hours"), "room_name": load.meter_room.name, "room_id": str(event["room_id"]),
            "severity": "high" if fraction >= 0.5 else "moderate", "excess_kwh": excess_kwh, "excess_inr": cost,
            "investigation": investigation}


def _view(run, site):
    now = parse_timestamp(run["virtual_ts"])
    now_s = now.timestamp()
    local_day = (int(now_s) + OFFSET_SECONDS) // 86400 * 86400 - OFFSET_SECONDS
    loads_today, events, alerts = [], [], []
    for event in run["events"]:
        load = _event_load(event)
        if load.end_s > local_day and load.start_s <= now_s:
            loads_today.append(load)
        events.append({
            "id": event["id"], "room_name": load.meter_room.name, "kind": "rising_demand" if load.rising else "after_hours", "starts_at": event["starts_at"],
            "ends_at": event["ends_at"], "status": (
                "scheduled" if now_s < load.start_s else "active" if now_s < load.end_s else "ended"
            ),
        })
        alert = _case_evidence(event, now_s)
        if alert:
            alerts.append((alert, case_state(event)))
    shifts = _run_shifts(run, site)
    reading = read_site(site, now, tuple(loads_today), shifts)
    reading["supply_allocations"] = [a.model_dump(mode="json", exclude={"moves", "comparison"}) for a in _allocations(run, site) if a.end > local_day]
    reading["approved_schedules"] = [
        {"id": s.id, "room_id": str(s.room_id), "room_name": s.name, "destination_name": s.destination_name, "start": s.start,
         "end": s.end, "delay": s.delay, "status": _shift_status(s, now_s)}
        for s in shifts if s.end + s.delay > local_day
    ]
    return {"id": run["id"], "revision": run["revision"], "speed": run["speed"], "running": run["running"],
            "snapshot": reading, "events": events,
            "alerts": grouped_alerts(group_occurrences(alerts))}


def _schedule(credentials, change):
    run, site = _load_run(credentials)
    if run["revision"] != change.revision:
        raise HTTPException(409, "The run changed. Refresh and try again.")
    room = next((room for room in configured_rooms(site) if room.id == str(change.room_id)), None)
    if room is None:
        raise HTTPException(404, "Choose a room from your saved site.")
    now_s = int(parse_timestamp(run["virtual_ts"]).timestamp())
    interval = INTERVAL_SECONDS
    first = (now_s // interval + 1) * interval
    shifts = [s for s in _run_shifts(run, site) if shift_affects(s, room.id)]
    rising = change.action == "efficiency_drift"
    if rising and room.active_kw <= 0:
        raise HTTPException(422, "Choose a room with scheduled active equipment.")
    for start in range(first, first + 86400, interval):
        if any(start < right and start + EVENT_SECONDS > left for left, right in _reserved_supply(run, site)):
            continue
        if any(start < s.end + s.delay and start + EVENT_SECONDS > s.start for s in shifts):
            continue
        if all(is_scheduled(room, tick) == rising for tick in range(start, start + EVENT_SECONDS, interval)):
            break
    else:
        raise HTTPException(409, "No available 30-minute window matches this scenario in the next day.")
    # Simulated meter variation is bounded at six percent, including when standby is high.
    extra_kw = 3 + 0.07 * room.base_kw
    if rising:
        extra_kw = min(2000, max(3, 0.85 * (room.base_kw + room.active_kw)))
    target = next(item for item in site.rooms if str(item.id) == room.id)
    floor_rooms = [
        {"id": str(item.id), "name": item.name, "footprint": item.footprint.model_dump(exclude_none=True)}
        for item in site.rooms if target.footprint and item.footprint and item.footprint.floor == target.footprint.floor
    ]
    result = _rpc("schedule_account_site_load", {
        "site_owner": run["owner_id"], "expected_revision": change.revision, "expected_config": run["config"],
        "target_room": room.id, "observed_virtual_time": run["virtual_ts"],
        "event_start": datetime.fromtimestamp(start, timezone.utc).isoformat(), "load_kw": extra_kw,
        "meter_context": {"profile": "rising" if rising else "constant", "tariff": (site.tariff or SavedTariff()).model_dump(), "floor_rooms": floor_rooms, "room": asdict(room), "sector": site.sector, "rate": (
            site.tariff.regular_paise / 100 if site.tariff else 8
        )},
    }, service=True)
    if result == "already_scheduled":
        raise HTTPException(409, "This room already has a scheduled or active load.")
    if result != "scheduled":
        raise HTTPException(409, "The run or site settings changed. Refresh and try again.")
    return _load_run(credentials)


def _comparison(run, site, event_id):
    event = next((item for item in run["events"] if item["id"] == event_id), None)
    if event is None:
        return None
    load = _event_load(event)
    alert = _observed_alert(load, parse_timestamp(run["virtual_ts"]).timestamp())
    if alert is None:
        return None
    start_s = int(parse_timestamp(alert["first_observed_ts"]).timestamp())
    end_s = int(parse_timestamp(alert["detected_ts"]).timestamp())
    tariff = (site.tariff or SavedTariff()).model_dump()
    return {"id": event_id, "kind": alert.get("kind", "after_hours"), "alert_id": event_id, "original_run_id": run["id"], "room_id": load.room_id,
            "floor_rooms": event["meter_context"].get("floor_rooms", []),
            "starts_at": alert["first_observed_ts"], "ends_at": alert["detected_ts"], "tariff": tariff,
            **compare_site_correction(load.meter_sector, load.meter_room, load, start_s, end_s, Tariff(**tariff), alert["threshold_kw"])}


def _saved_replays(credentials, event=None):
    return _rpc("account_site_replays", {"selected_event": str(event) if event else None}, credentials=credentials)


def _apply_correction(credentials, change):
    saved = _saved_replays(credentials, change.alert_id)
    if saved:
        return {"comparison_id": saved[0]["id"]}
    run, site = _load_run(credentials, selected=change.alert_id)
    comparison = _comparison(run, site, str(change.alert_id))
    if comparison is None:
        raise HTTPException(404, "This alert is unavailable in your site's run.")
    if run["revision"] != change.revision or comparison["tariff"] != change.preview_tariff.model_dump():
        raise HTTPException(409, "The site run or tariff changed. Reload the investigation and review the preview.")
    status = _rpc("save_account_site_replay", {
        "site_owner": run["owner_id"], "target_event": str(change.alert_id),
        "expected_revision": change.revision, "expected_tariff": run["config"].get("tariff"),
        "replay_comparison": comparison,
    }, service=True)
    if status == "unavailable":
        raise HTTPException(404, "This alert is unavailable in your site's run.")
    if status != "saved":
        raise HTTPException(409, "The site run or tariff changed. Reload the investigation and review the preview.")
    return {"comparison_id": comparison["id"]}


@router.get("")
def read_account_run(alert: Optional[UUID] = None,
                     credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    run, site = _load_run(credentials, selected=alert)
    view = _view(run, site)
    if alert and (preview := _comparison(run, site, str(alert))):
        saved = _saved_replays(credentials, alert)
        view["replay_preview"] = saved[0] if saved else preview
        view["replay_saved"] = bool(saved)
    return view


@router.get("/cases")
def read_cases(alert: Optional[UUID] = None, credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    from .demo_runs import _store
    run, site = _load_run(credentials, selected=alert)
    events = run["events"]
    if len(events) >= 30:
        events = []
        filters = {"run_id": "eq." + run["id"], "created_revision": f'lte.{run["revision"]}', "order": "id", "limit": "100"}
        while True:
            page = _store("GET", filters, resource="account_site_load_events")
            events.extend(page)
            if len(page) < 100:
                break
            filters["id"] = "gt." + page[-1]["id"]
    cases, detail = [], None
    now_s = parse_timestamp(run["virtual_ts"]).timestamp()
    entries = [(evidence, case_state(event)) for event in events
               if (evidence := _case_evidence(event, now_s))]
    for group in group_occurrences(entries):
        occurrences = group["occurrences"]
        evidence, state = occurrences[0], group["state"]
        summary = {k: evidence[k] for k in ("id", "room_name", "kind", "detected_ts")}
        summary.update(
            severity="high" if any(item["severity"] == "high" for item in occurrences) else "moderate",
            excess_kwh=sum(item["excess_kwh"] for item in occurrences),
            excess_inr=sum(item["excess_inr"] for item in occurrences),
            status=state["status"], assignee=state["assignee"], previous_id=group["previous_id"],
            **occurrence_summary(occurrences),
        )
        cases.append(summary)
        if any(item["id"] == str(alert) for item in occurrences):
            detail = {**evidence, **summary, "occurrences": occurrences,
                      "workflow": {**state, "next": STEPS[state["status"]]}}
    result = {"revision": run["revision"], "cases": cases, "selected": detail}
    if detail:
        anchor = detail["id"]
        saved = _saved_replays(credentials, anchor)
        result.update(replay_preview=saved[0] if saved else _comparison({**run, "events": events}, site, anchor),
                      replay_saved=bool(saved))
    return result


@router.post("/cases")
def update_case(change: CaseUpdate, credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    from .demo_runs import _store
    run, _ = _load_run(credentials, selected=change.case_id)
    event = next((e for e in run["events"] if e["id"] == str(change.case_id)), None)
    if event is None or not _case_evidence(event, parse_timestamp(run["virtual_ts"]).timestamp()):
        raise HTTPException(404, "This case is unavailable in your run.")
    replay = _saved_replays(credentials, change.case_id) if change.status in ("applied", "verified") else []
    state = advance_case(event, change, run["virtual_ts"], replay[0] if replay else None)
    if change.status == "assigned" and change.account_id:
        member = run["config"].get("technicians", {}).get(str(change.account_id))
        if not member:
            raise HTTPException(422, "Choose a current site technician.")
        state.update(account_id=str(change.account_id), grant=member["grant"], assignee=member["name"])
        state["history"][-1]["assignee"] = member["name"]
    elif change.status not in ("assigned","investigating"):
        previous = case_state(event)
        state.update({k:previous[k] for k in ("account_id","grant") if k in previous})
    rows = _store("PATCH", {"id": "eq." + event["id"], "run_id": "eq." + run["id"], "select": "id",
                  "meter_context->casework->>version": "eq." + str(change.version) if change.version else "is.null"},
                  {"meter_context": {**event["meter_context"], "casework": state}}, "return=representation",
                  resource="account_site_load_events")
    if not rows:
        raise HTTPException(409, "Another update was saved. Reload the case before continuing.")
    return {**state, "next": STEPS[state["status"]]}


@router.post("/blueprint")
async def blueprint(request: IncomingRequest, page: int = Query(1,ge=1,le=6),
                    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    from .bill_review import MAX_BYTES
    from .blueprints import read_in_worker
    await run_in_threadpool(auth_account, credentials)
    data = bytearray()
    async for chunk in request.stream():
        if len(data)+len(chunk)>MAX_BYTES:
            raise HTTPException(413,"Choose a plan up to 5 MB.")
        data.extend(chunk)
    try:
        return await run_in_threadpool(read_in_worker,bytes(data),page)
    except ValueError as err:
        raise HTTPException(422,str(err)) from err


@router.get("/technicians")
def technician_members(credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    run, _ = _load_run(credentials)
    return run["config"].get("technicians", {})


@router.post("/technicians")
def technician_member_change(change: MemberChange, credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    run, _ = _load_run(credentials)
    return manage_members(run, credentials, change)


@router.get("/assignments")
def my_assignments(credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    return assigned_work(auth_account(credentials), _case_evidence)


@router.post("/assignments")
def report_assignment(report: Report, credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    return assigned_work(auth_account(credentials), _case_evidence, report)


@router.get("/billing")
def account_billing(as_of: Optional[int] = Query(None, ge=0), budget_paise: Optional[int] = Query(None, ge=0, le=1000000000),
                    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    run, site = _load_run(credentials)
    return _bill_for_run(run, site, as_of, budget_paise)


def _bill_for_run(run, site, as_of=None, budget_paise=None, extra_shifts=(), planning=False):
    latest = int(parse_timestamp(run["virtual_ts"]).timestamp()) // INTERVAL_SECONDS * INTERVAL_SECONDS
    start, _ = month_bounds(latest)
    cutoff = latest if as_of is None else as_of
    if not start <= cutoff <= latest or cutoff % INTERVAL_SECONDS:
        raise HTTPException(409, "Choose a completed interval in the current simulation month.")
    events = _period_events(run, start, cutoff)
    return monthly_site_bill(site.name, site.sector, configured_rooms(site), cutoff,
                             Tariff(**(site.tariff or SavedTariff()).model_dump()), budget_paise,
                             shifts=_run_shifts(run, site) + tuple(extra_shifts), events=tuple(_event_load(e) for e in events), planning=planning)


def _period_events(run, start, cutoff):
    events = run["events"]
    if len(events) >= 30:
        # The activity RPC only guarantees the latest 30 plus today's events.
        from .demo_runs import _store
        events = []
        while True:
            page = _store("GET", {"run_id": "eq." + run["id"], "created_revision": f'lte.{run["revision"]}',
                "ends_at": "gt." + datetime.fromtimestamp(start, timezone.utc).isoformat(),
                "starts_at": "lt." + datetime.fromtimestamp(cutoff, timezone.utc).isoformat(),
                "order": "starts_at,id", "limit": "100", "offset": str(len(events))}, resource="account_site_load_events")
            events.extend(page)
            if len(page) < 100:
                break
    return events


@router.get("/intelligence")
def account_intelligence(room_id: Optional[UUID] = None, credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    from .site_intelligence import analyze
    run, site = _load_run(credentials)
    rooms = tuple(r for r in configured_rooms(site) if room_id is None or r.id == str(room_id))
    if not rooms:
        raise HTTPException(404, "Choose a room from this site.")
    now = parse_timestamp(run["virtual_ts"])
    cutoff = int(now.timestamp()) // INTERVAL_SECONDS * INTERVAL_SECONDS
    events = _period_events(run, cutoff - 2 * 86400 - INTERVAL_SECONDS, cutoff)
    inventory = {str(r.id): (r.name, r.equipment) for r in site.rooms}
    return analyze(site.name, site.sector, inventory, rooms, now, tuple(_event_load(e) for e in events), _run_shifts(run, site))


class ConfigEdit(BaseModel):
    previous: Site
    site: Site


@router.post("/config-edit")
def edit_site_config(edit: ConfigEdit, credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    run, _ = _load_run(credentials)
    rows = _site_request(credentials, run["owner_id"], {"select": "config,xmin"})
    if not rows or rows[0]["config"] != run["config"]:
        raise HTTPException(409, "The site changed. Reload it before saving.")
    current = rows[0]["config"]
    def visible(config):
        return {k: v for k, v in config.items() if k != "twin_history"}
    if Site.model_validate(current) != edit.previous:
        raise HTTPException(409, "The site changed. Reload it before saving.")
    # Keep the client's optional-field representation compatible with earlier saves.
    candidate = edit.site.model_dump(mode="json", exclude_unset=True)
    updated = versioned_update(current, candidate, run["id"], parse_timestamp(run["virtual_ts"]).timestamp())
    if edit.previous.demand_policy != edit.site.demand_policy:
        # Start a new observation window at the next complete meter boundary.
        stamp = parse_timestamp(run["virtual_ts"]).timestamp()
        updated = {**updated, "demand_policy": candidate.get("demand_policy"),
                   "policy_start": ceil(stamp / INTERVAL_SECONDS) * INTERVAL_SECONDS, "policy_run": run["id"]}
    if updated != current and not _site_request(credentials, run["owner_id"], {
        "select": "owner_id", "xmin": "eq." + str(rows[0]["xmin"])}, updated):
        raise HTTPException(409, "A concurrent edit was saved. Reload the site.")
    return visible(updated)


@router.get("/history")
def site_history(start: Optional[int] = None, end: Optional[int] = None,
                 mode: Literal["schedule", "events"] = "schedule",
                 credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    run, site = _load_run(credentials)
    try:
        earliest, latest, left, right = history_window(parse_timestamp(run["virtual_ts"]).timestamp(), start, end)
        journal = run["config"].get("twin_history", {})
        if journal.get("run_id") == run["id"]:
            earliest = max(earliest, journal.get("oldest", earliest))
            if start is None and end is None:
                left = max(left, earliest)
        periods, tracked = site_periods(run["config"], run["id"], left, right)
    except ValueError as err:
        raise HTTPException(422, str(err)) from err
    events = tuple(_event_load(e) for e in _period_events(run, left, right))
    return {**compare_periods(periods, left, right, events, _run_shifts(run, site), mode), "earliest": earliest,
            "latest": latest, "tracked_from": tracked, "run_id": run["id"]}


def _site_room_forecast(run, site, rooms):
    footprints = {str(r.id): r.footprint.model_dump(exclude_none=True) for r in site.rooms if r.footprint}
    forecast = room_forecast(site.name, site.sector, rooms, parse_timestamp(run["virtual_ts"]), footprints)
    inventory = {str(r.id): r.equipment for r in site.rooms}
    for r in forecast["rooms"]:
        r["equipment"] = [unit.model_dump() for unit in inventory[r["id"]]]
    return forecast


@router.get("/room-forecast")
def account_room_forecast(credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    run, site = _load_run(credentials)
    rooms = configured_rooms(site)
    forecast = _site_room_forecast(run, site, rooms)
    if site.approved_shifts:
        apply_approved_forecast(forecast, site.sector, rooms, _run_shifts(run, site))
    return forecast


class MonitorMember(BaseModel):
    account_id: UUID
    action: Literal["add", "remove"]


@router.get("/scenario-source")
def scenario_source(credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    run, site = _load_run(credentials)
    # Capture operating settings and dated shifts, never cases, member lists or ledgers.
    source = site.model_dump(mode="json", include={"name","location","sector","rooms","tariff"})
    source["approved_shifts"] = [s.model_dump(mode="json") for s in _run_shifts(run,site)]
    source["virtual_ts"] = run["virtual_ts"]
    return source


@router.get("/monitor-access")
def monitor_access(credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    run, _ = _load_run(credentials)
    return {"owner": run["owner_id"], "members": list(run["config"].get("monitor_members", {}))}


@router.post("/monitor-access")
def change_monitor_access(change: MonitorMember, credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    run, _ = _load_run(credentials)
    rows = _site_request(credentials, run["owner_id"], {"select": "config,xmin"})
    if not rows or rows[0]["config"] != run["config"]:
        raise HTTPException(409, "Site changed. Refresh and try again.")
    config = rows[0]["config"]
    members = dict(config.get("monitor_members", {}))
    key = str(change.account_id)
    if change.action == "add":
        if key == run["owner_id"] or (len(members) >= 32 and key not in members):
            raise HTTPException(422, "Choose another account. A site supports up to 32 monitoring accounts.")
        auth_account(account_id=change.account_id)
        members[key] = True
    else:
        members.pop(key, None)
    if not _site_request(credentials, run["owner_id"], {"select": "owner_id", "xmin": "eq." + str(rows[0]["xmin"])},
                         fit_history({**config, "monitor_members": members})):
        raise HTTPException(409, "Site changed. Reload monitoring access.")
    return {"owner": run["owner_id"], "members": list(members)}


def _shared_monitor(credentials, owner):
    from .demo_runs import _clock, _store
    caller = auth_account(credentials)
    if caller == owner:
        return _load_run(credentials)
    rows = _store("GET", {"owner_id": "eq." + owner, "select": "config"}, resource="account_sites")
    if not rows or rows[0]["config"].get("monitor_members", {}).get(caller) is not True:
        raise HTTPException(404, "Shared monitoring site unavailable.")
    config = rows[0]["config"]
    rows = _store("GET", {"owner_id": "eq." + owner}, resource="account_site_runs")
    if not rows:
        raise HTTPException(409, "Ask the owner to start the site simulation.")
    run = rows[0]
    now = _clock(run).virtual_time(datetime.now(timezone.utc))
    run = {**run, "config": config, "virtual_ts": now.isoformat(), "events": []}
    start, _ = month_bounds(int(now.timestamp()))
    while True:
        rows = _store("GET", {"run_id": "eq." + run["id"], "created_revision": f'lte.{run["revision"]}',
                              "ends_at": "gt." + datetime.fromtimestamp(start, timezone.utc).isoformat(),
                              "order": "id", "limit": "100", "offset": str(len(run["events"]))},
                      resource="account_site_load_events")
        run["events"].extend(rows)
        if len(rows) < 100:
            break
    return run, Site.model_validate(config)


@router.get("/monitor")
def site_monitor(days: int = Query(1, ge=1, le=31), first: Optional[date] = None, last: Optional[date] = None,
                 owner: Optional[UUID] = None, credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    run, site = _shared_monitor(credentials, str(owner)) if owner else _load_run(credentials)
    now = parse_timestamp(run["virtual_ts"])
    journal = run["config"].get("twin_history", {})
    if journal.get("run_id") != run["id"]:
        journal = {}
    try:
        start, end = monitor_bounds(now, days, first, last, journal.get("oldest", 0))
        periods, tracked = site_periods(run["config"], run["id"], start, end)
        current = site_periods(run["config"], run["id"], int(now.timestamp()), int(now.timestamp())+1)[0][-1]
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    events = tuple(_event_load(e) for e in _period_events(run, start, int(now.timestamp()) + INTERVAL_SECONDS))
    shifts = _run_shifts(run, site)
    forecast = _site_room_forecast(run, site, configured_rooms(site))
    if shifts:
        apply_approved_forecast(forecast, site.sector, configured_rooms(site), shifts)
    result = meter_report(periods, start, end, current, now, Tariff(**(site.tariff or SavedTariff()).model_dump()),
                          events, shifts, forecast["hours"], _bill_for_run(run, site)["month_end"], tracked)
    return {**result, "run_id": run["id"], "running": run["running"], "speed": run["speed"]}


@router.get("/demand-alerts")
def site_demand_alerts(credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    run, site = _load_run(credentials)
    policy = site.demand_policy
    result = {"policy": policy, "site": site.name, "virtual_ts": run["virtual_ts"], "alerts": []}
    if not policy:
        return result
    now = int(parse_timestamp(run["virtual_ts"]).timestamp())
    end = now // INTERVAL_SECONDS * INTERVAL_SECONDS
    day = (end + OFFSET_SECONDS) // 86400 * 86400 - OFFSET_SECONDS
    config = run["config"]
    start = max(day, config.get("policy_start", day) if config.get("policy_run") == run["id"] else day)
    journal = config.get("twin_history", {})
    if journal.get("run_id") == run["id"]:
        start = max(start, journal.get("oldest", start))
    shifts = _run_shifts(run, site)
    if policy.observed and start < end:
        periods, _ = site_periods(config, run["id"], start, end)
        events = tuple(_event_load(e) for e in _period_events(run, start, end))
        history = compare_periods(periods, start, end, events, shifts, "schedule")
        result["alerts"].extend(observed_windows(history["frames"], policy, end))
    if policy.predicted:
        rooms = configured_rooms(site)
        forecast = _site_room_forecast(run, site, rooms)
        if shifts:
            apply_approved_forecast(forecast, site.sector, rooms, shifts)
        result["alerts"].extend(forecast_windows(forecast["hours"], policy))
    return result


@router.get("/optimized-future")
def optimized_future(room_id: Optional[UUID] = None, max_delay: int = Query(2, ge=0, le=6),
                     objective: Literal["peak", "cost"] = "peak",
                     target_peak_kw: Optional[float] = Query(None, ge=0, le=1_000_000),
                     credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    run, site = _load_run(credentials)
    return _proposal(run, site, room_id, max_delay, objective, target_peak_kw)


def _proposal(run, site, room_id, max_delay, objective, target_peak_kw=None):
    rooms = configured_rooms(site)
    selected = next((r for r in rooms if r.id == str(room_id)), None)
    if room_id is not None and selected is None:
        raise HTTPException(404, "This room is unavailable in your site.")
    forecast = _site_room_forecast(run, site, rooms)
    tariff = Tariff(**(site.tariff or SavedTariff()).model_dump())
    shifts = _run_shifts(run, site)
    options = {"blocked": _reserved_supply(run, site), "target_peak_kw": target_peak_kw}
    if selected is None:
        result = find_schedule(forecast, site.sector, rooms, max_delay, objective, tariff, shifts, **options)
    else:
        result = schedule_preview(forecast, site.sector, rooms, selected, max_delay, objective, tariff, shifts, **options)
    if target_peak_kw is not None:
        result.update(target_peak_kw=target_peak_kw, meets_target=result["proposed"]["peak_kw"] <= target_peak_kw)
    if result["change"]:
        # Bind the displayed decision to the site, clock revision and forecast horizon.
        fields = [run["id"], run["revision"], run["config"], forecast["hours"][0]["starts_at"],
                  result["room_id"], max_delay, objective, result["change"]]
        if target_peak_kw is not None:
            fields.append(target_peak_kw)
        result["proposal_id"] = hashlib.sha256(json.dumps(fields, sort_keys=True).encode()).hexdigest()
    return result


class ScheduleApproval(BaseModel):
    proposal_id: str = Field(pattern="^[0-9a-f]{64}$")
    room_id: UUID
    max_delay: int = Field(ge=0, le=6)
    objective: Literal["peak", "cost"]
    target_peak_kw: Optional[float] = Field(None, ge=0, le=1_000_000)


@router.post("/optimized-future")
def approve_schedule(approval: ScheduleApproval, credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    run, site = _load_run(credentials)
    if any(s.id == approval.proposal_id for s in _run_shifts(run, site)):
        return {"approved": True, "id": approval.proposal_id}
    result = _proposal(run, site, approval.room_id, approval.max_delay, approval.objective, approval.target_peak_kw)
    if result.get("proposal_id") != approval.proposal_id or result.get("meets_target") is False:
        raise HTTPException(409, "The run or proposal changed. Review the latest comparison.")
    room = next(r for r in configured_rooms(site) if r.id == str(approval.room_id))
    shift = _make_shift(run, site, room, result["change"], approval.proposal_id)
    month_start, _ = month_bounds(int(parse_timestamp(run["virtual_ts"]).timestamp()))
    save_approvals(credentials, run, [shift.model_dump(mode="json")], month_start)
    return {"approved": True, "id": shift.id}


def _make_shift(run, site, room, change, shift_id):
    start, end = (int(parse_timestamp(change[key]).timestamp()) for key in ("from_start", "from_end"))
    delay = change["delay_minutes"] * 60
    for event in run["events"]:
        load = _event_load(event)
        if load.room_id == room.id and load.start_s < end + delay and load.end_s > start:
            raise HTTPException(409, "A Lab event overlaps this room's proposed shift.")
    now = parse_timestamp(run["virtual_ts"])
    # Freeze the original forecast's hourly scaling for work that moves across hour or day boundaries.
    normal = room_forecast(site.name, site.sector, (room,), now)
    hourly = {int(parse_timestamp(h["starts_at"]).timestamp()): h["total_kw"] for h in normal["hours"]}
    scales = []
    for hour in range(hour_start(start), hour_start(end - 1) + HOUR, HOUR):
        raw = sum(sum(room_load_components(site.sector, room, stamp // INTERVAL_SECONDS))
                  for stamp in range(hour, hour + HOUR, INTERVAL_SECONDS))
        scales.append(hourly[hour] * (HOUR // INTERVAL_SECONDS) / raw if raw else 0)
    return ApprovedShift(id=shift_id, run_id=run["id"], room_id=room.id,
                          name=room.name, start=start, end=end, delay=delay, active_kw=room.active_kw,
                          sector=site.sector, scales=scales)


class BudgetPlanRequest(BaseModel):
    budget_paise: int = Field(ge=0, le=1000000000)
    # Only explicitly flexible rooms may move. Deadlines are absolute simulation timestamps.
    deadlines: dict[UUID, int] = Field(min_length=1, max_length=16)
    proposal_id: Optional[str] = Field(default=None, pattern="^[0-9a-f]{64}$")


@router.post("/budget-plan")
def budget_plan(request: BudgetPlanRequest, credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    run, site = _load_run(credentials)
    existing = _run_shifts(run, site)
    if request.proposal_id and any(s.id == request.proposal_id for s in existing):
        return {"approved": True, "proposal_id": request.proposal_id}
    rooms = {r.id: r for r in configured_rooms(site)}
    if any(str(key) not in rooms for key in request.deadlines):
        raise HTTPException(422, "Select flexible rooms from this site.")
    now = parse_timestamp(run["virtual_ts"])
    bill = _bill_for_run(run, site, planning=True)
    cutoff = bill["as_of"]
    month_start, month_end = month_bounds(cutoff)
    tariff = Tariff(**(site.tariff or SavedTariff()).model_dump())
    before = round(bill["month_end"]["cost_inr"] * 100)
    adjustment = bill["forecast_adjustment_paise"]
    fixed = before - round(adjustment)
    def cost(saving):
        return fixed + round(adjustment - saving)

    blocked = _reserved_supply(run, site)
    def alternatives():
        for key, deadline in sorted(request.deadlines.items()):
            room = rooms[str(key)]
            loads = [_event_load(e) for e in run["events"] if str(e["room_id"]) == room.id]
            yield room_choices(room, site.sector, cutoff, deadline, month_end, tariff, existing,
                               blocked + [(e.start_s, e.end_s) for e in loads])

    choice = choose_plan(alternatives() if before > request.budget_paise else (), cost, request.budget_paise)
    fingerprint = [run["id"], run["revision"], run["config"], cutoff, request.budget_paise,
                   sorted((str(key), end) for key, end in request.deadlines.items()), [asdict(m) for m in choice.moves]]
    proposal_id = hashlib.sha256(json.dumps(fingerprint, sort_keys=True).encode()).hexdigest()
    moves, shifts = [], []
    for index, m in enumerate(choice.moves):
        room = rooms[m.room]
        shift_id = proposal_id if not index else hashlib.sha256(f"{proposal_id}:{index}".encode()).hexdigest()
        change = m.change()
        shifts.append(_make_shift(run, site, room, change, shift_id))
        moves.append({"room_id": room.id, "name": room.name, **change})
    projected = before
    if shifts:
        priced = _bill_for_run(run, site, cutoff, extra_shifts=shifts)
        projected = round(priced["month_end"]["cost_inr"] * 100)
    if request.proposal_id:
        if request.proposal_id != proposal_id or not shifts:
            raise HTTPException(409, "The simulation or site changed. Find a fresh schedule before approving.")
        save_approvals(credentials, run, [s.model_dump(mode="json") for s in shifts], month_start)
        return {"approved": True, "proposal_id": proposal_id}
    return {"proposal_id": proposal_id if shifts else None, "as_of": cutoff, "changes": moves,
            "total_delay_minutes": sum(m.delay // 60 for m in choice.moves),
            "total_approved_savings_inr": round(bill["before_approvals"]["cost_inr"] - projected / 100, 2),
            "before_inr": before / 100, "projected_inr": projected / 100, "savings_inr": (before - projected) / 100,
            "shortfall_inr": max(0, projected - request.budget_paise) / 100}



@router.get("/supply-plan")
def read_supply_plans(credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer), allocation: Optional[str] = None):
    run, site = _load_run(credentials)
    allocations = _allocations(run, site)
    if allocation:
        approved = next((item for item in allocations if item.id == allocation), None)
        if not approved:
            raise HTTPException(404, "Allocation unavailable for this run.")
        if not approved.comparison:
            raise HTTPException(404, "This older allocation has no saved interval comparison.")
        saved = approved.comparison
        original = Site.model_validate(saved["site"])
        rooms = configured_rooms(original)
        plan = dict(saved["summary"])
        after = tuple(ApprovedShift.model_validate(item) for item in saved["shifts"])
        before = tuple(original.approved_shifts)
        events = tuple(_event_load(event) for event in saved["events"])
        ticks = range(plan["start"] // INTERVAL_SECONDS, plan["start"] // INTERVAL_SECONDS + saved["slots"])
        for key, shifts in (("baseline_rooms", before), ("proposed_rooms", before + after)):
            plan[key] = {r.id: [room_reading(original.sector, r, tick, events, shifts).power_kw
                                for tick in ticks] for r in rooms}
        plan["standby_rooms"] = {r.id: [room_load_components(original.sector, r, tick)[0] for tick in ticks]
                                 for r in rooms}
        return {"plan": plan, "rooms": [r.model_dump(mode="json", include={"id", "name", "footprint"},
                                                     exclude_none=True) for r in original.rooms]}
    return {"virtual_ts": run["virtual_ts"], "allocations": [
        {**a.model_dump(mode="json", exclude={"comparison"}), "has_comparison": bool(a.comparison)}
        for a in allocations]}


@router.post("/supply-plan")
def site_supply_plan(request: SupplyRequest, credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    run, site = _load_run(credentials)
    if request.proposal_id:
        previous = next((a for a in _allocations(run, site) if a.id == request.proposal_id), None)
        if previous:
            return {"approved": True, "id": previous.id, "allocation": {
                **previous.model_dump(mode="json", exclude={"comparison"}), "has_comparison": bool(previous.comparison)}}
    now = int(parse_timestamp(run["virtual_ts"]).timestamp())
    end = request.start + request.duration_min * 60
    if not now < request.start <= now + 86400:
        raise HTTPException(409, "Choose a future five-minute start within the next simulation day.")
    horizon_end = end + max((f.max_delay_min * 60 for f in request.flexible.values()), default=0)
    if any(request.start < right and horizon_end > left for left, right in _reserved_supply(run, site)):
        raise HTTPException(409, "An approved capacity plan already covers part of this window.")
    try:
        plan = plan_supply(site, request, _run_shifts(run, site), tuple(_event_load(e) for e in run["events"]))
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
    if not plan["feasible"]:
        if request.proposal_id:
            raise HTTPException(409, "The reviewed allocation is no longer feasible.")
        return plan
    inputs = request.model_dump(mode="json", exclude={"proposal_id"})
    for rule in inputs["flexible"].values():
        rule["destinations"].sort()
    identity = [run["id"], run["revision"], run["config"], inputs, plan["schedule"], plan["proposed"]]
    plan_id = hashlib.sha256(json.dumps(identity, sort_keys=True).encode()).hexdigest()
    if not request.proposal_id:
        return {**plan, "proposal_id": plan_id}
    if request.proposal_id != plan_id:
        raise HTTPException(409, "The site or run changed. Review a fresh allocation.")
    rooms = {r.id: r for r in configured_rooms(site)}
    shifts = []
    for move in plan["schedule"]:
        source, dest = rooms[move["source"]], rooms[move["destination"]]
        if source == dest and not move["delay"]:
            continue
        start, finish = move["start"], move["end"]
        profile = room_calendar_profile(site.sector, source, hour_start(now))
        scales = []
        for hour in range(hour_start(start), hour_start(finish - 1) + HOUR, HOUR):
            raw = sum(sum(room_load_components(site.sector, source, t // INTERVAL_SECONDS))
                      for t in range(hour, hour + HOUR, INTERVAL_SECONDS))
            scales.append(profile[calendar_slot(hour)] * (HOUR // INTERVAL_SECONDS) / raw if raw else 0)
        shift_id = hashlib.sha256(f"{plan_id}:{source.id}:{start}".encode()).hexdigest()
        shift = ApprovedShift(id=shift_id, run_id=run["id"], room_id=source.id, name=source.name,
                              destination_id=dest.id if dest != source else None,
                              destination_name=dest.name if dest != source else None, start=start, end=finish,
                              delay=move["delay"], active_kw=dest.active_kw, sector=site.sector, scales=scales)
        shifts.append(shift.model_dump(mode="json"))
    allocation = dict(id=plan_id, run_id=run["id"], start=request.start, end=end, capacity_kw=request.capacity_kw,
                      peak_kw=plan["proposed"]["peak_kw"], work_minutes=plan["work_minutes"],
                      original_peak_kw=plan["baseline"]["peak_kw"], original_cost_inr=plan["baseline"]["cost_inr"],
                      proposed_cost_inr=plan["proposed"]["cost_inr"],
                      moves=[dict(source_name=rooms[m["source"]].name, destination_name=rooms[m["destination"]].name,
                                  start=m["start"], end=m["end"], delay=m["delay"], people=m["people"])
                             for m in plan["schedule"]])
    # Forecast scaling may take time on a cold simulation. Check the clock again
    # before persisting, particularly when the run is advancing at 1,440x.
    latest, latest_site = _load_run(credentials)
    if any(a.id == plan_id for a in _allocations(latest, latest_site)):
        return {"approved": True, "id": plan_id, "allocation": allocation}
    if (latest["id"] != run["id"] or latest["revision"] != run["revision"] or latest["config"] != run["config"]
            or parse_timestamp(latest["virtual_ts"]).timestamp() >= request.start):
        raise HTTPException(409, "The simulation advanced or the site changed. Review a fresh allocation.")
    original = site.model_dump(mode="json", include={"name", "location", "sector", "rooms"})
    original["approved_shifts"] = [shift.model_dump(mode="json") for shift in _run_shifts(run, site)
                                   if shift.start < horizon_end and shift.end + shift.delay > request.start]
    comparison = {"site": original, "shifts": shifts,
                  "events": [event for event in run["events"] if parse_timestamp(event["starts_at"]).timestamp() < horizon_end
                             and parse_timestamp(event["ends_at"]).timestamp() > request.start],
                  "slots": len(next(iter(plan["baseline_rooms"].values()))),
                  "summary": {k: v for k, v in plan.items() if k not in ("baseline_rooms", "proposed_rooms", "standby_rooms")}}
    save_approvals(credentials, run, shifts, month_bounds(now)[0], {**allocation, "comparison": comparison})
    allocation["has_comparison"] = True
    return {"approved": True, "id": plan_id, "allocation": allocation}


@router.get("/replays")
def read_account_replays(alert: Optional[UUID] = None,
                         credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    return {"comparisons": _saved_replays(credentials, alert), "comparisons_ready": True}


@router.patch("")
def change_account_run(change: RunChange, credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    if change.action in ("after_hours_load", "efficiency_drift"):
        return _view(*_schedule(credentials, change))
    if change.action == "apply_correction":
        return _apply_correction(credentials, change)
    return _view(*_load_run(credentials, change))
