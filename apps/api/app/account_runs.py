import json
import os
from dataclasses import asdict
from datetime import datetime, timezone
from typing import Literal, Optional
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field, ValidationError, model_validator

from .alerts import after_hours_alerts
from .billing import Tariff
from .clock import parse_timestamp
from .corrections import compare_site_correction
from .investigations import investigate_after_hours
from .simulation import INTERVAL_SECONDS, OFFSET_SECONDS, LoadEvent, Room, is_scheduled, room_reading
from .site_setup import SavedTariff, Site, configured_rooms, read_site

router = APIRouter(prefix="/v1/site/run")
bearer = HTTPBearer(auto_error=False)
EVENT_SECONDS = 30 * 60


class RunChange(BaseModel):
    revision: int = Field(ge=0, le=2147483647)
    action: Literal["pause", "resume", "speed", "after_hours_load", "apply_correction"]
    speed: Literal[1, 10, 60, 1440, None] = None
    room_id: Optional[UUID] = None
    alert_id: Optional[UUID] = None
    confirmed_discretionary: bool = False
    preview_tariff: Optional[SavedTariff] = None

    @model_validator(mode="after")
    def validate_action(self):
        if (self.action == "speed") != (self.speed is not None):
            raise ValueError("Supply a speed only for a speed change.")
        if (self.action == "after_hours_load") != (self.room_id is not None):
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
                     Room(**context["room"]), context["sector"])


def _observed_alert(load, now_s):
    completed = range(load.start_s // INTERVAL_SECONDS,
                      min(load.end_s, int(now_s)) // INTERVAL_SECONDS)
    readings = (room_reading(load.meter_sector, load.meter_room, tick, (load,)) for tick in completed)
    return next(after_hours_alerts(readings), None)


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
            "id": event["id"], "room_name": load.meter_room.name, "starts_at": event["starts_at"],
            "ends_at": event["ends_at"], "status": (
                "scheduled" if now_s < load.start_s else "active" if now_s < load.end_s else "ended"
            ),
        })
        alert = _observed_alert(load, now_s)
        if alert:
            alerts.append({**alert, "id": event["id"], "room_name": load.meter_room.name,
                           "investigation": investigate_after_hours(alert, event["meter_context"]["rate"])})
    return {"id": run["id"], "revision": run["revision"], "speed": run["speed"], "running": run["running"],
            "snapshot": read_site(site, now, tuple(loads_today)), "events": events,
            "alerts": sorted(alerts, key=lambda alert: alert["detected_ts"], reverse=True)}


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
    for start in range(first, first + 86400, interval):
        if all(not is_scheduled(room, tick) for tick in range(start, start + EVENT_SECONDS, interval)):
            break
    else:
        raise HTTPException(409, "This room has no 30-minute off-hours window in the next day.")
    # Simulated meter variation is bounded at six percent, including when standby is high.
    extra_kw = 3 + 0.07 * room.base_kw
    result = _rpc("schedule_account_site_load", {
        "site_owner": run["owner_id"], "expected_revision": change.revision, "expected_config": run["config"],
        "target_room": room.id, "observed_virtual_time": run["virtual_ts"],
        "event_start": datetime.fromtimestamp(start, timezone.utc).isoformat(), "load_kw": extra_kw,
        "meter_context": {"room": asdict(room), "sector": site.sector, "rate": (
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
    return {"id": event_id, "alert_id": event_id, "original_run_id": run["id"],
            "starts_at": alert["first_observed_ts"], "ends_at": alert["detected_ts"], "tariff": tariff,
            **compare_site_correction(load.meter_sector, load.meter_room, load, start_s, end_s, Tariff(**tariff))}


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
    if alert and any(item["id"] == str(alert) for item in view["alerts"]):
        saved = _saved_replays(credentials, alert)
        view["replay_preview"] = saved[0] if saved else _comparison(run, site, str(alert))
        view["replay_saved"] = bool(saved)
    return view


@router.get("/replays")
def read_account_replays(alert: Optional[UUID] = None,
                         credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    return {"comparisons": _saved_replays(credentials, alert), "comparisons_ready": True}


@router.patch("")
def change_account_run(change: RunChange, credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    if change.action == "after_hours_load":
        return _view(*_schedule(credentials, change))
    if change.action == "apply_correction":
        return _apply_correction(credentials, change)
    return _view(*_load_run(credentials, change))
