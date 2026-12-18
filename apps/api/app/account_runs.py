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
from .clock import parse_timestamp
from .investigations import investigate_after_hours
from .simulation import INTERVAL_SECONDS, OFFSET_SECONDS, LoadEvent, Room, is_scheduled, room_reading
from .site_setup import Site, configured_rooms, read_site

router = APIRouter(prefix="/v1/site/run")
bearer = HTTPBearer(auto_error=False)
EVENT_SECONDS = 30 * 60


class RunChange(BaseModel):
    revision: int = Field(ge=0, le=2147483647)
    action: Literal["pause", "resume", "speed", "after_hours_load"]
    speed: Literal[1, 10, 60, 1440, None] = None
    room_id: Optional[UUID] = None

    @model_validator(mode="after")
    def validate_action(self):
        if (self.action == "speed") != (self.speed is not None):
            raise ValueError("Supply a speed only for a speed change.")
        if (self.action == "after_hours_load") != (self.room_id is not None):
            raise ValueError("Select a room to schedule an after-hours load.")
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
            raise HTTPException(503, "Apply the account site alerts migration to enable this feature.") from error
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
        completed = range(load.start_s // INTERVAL_SECONDS,
                          min(load.end_s, int(now_s)) // INTERVAL_SECONDS)
        readings = (room_reading(load.meter_sector, load.meter_room, tick, (load,)) for tick in completed)
        for alert in after_hours_alerts(readings):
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


@router.get("")
def read_account_run(alert: Optional[UUID] = None,
                     credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    return _view(*_load_run(credentials, selected=alert))


@router.patch("")
def change_account_run(change: RunChange, credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    if change.action == "after_hours_load":
        return _view(*_schedule(credentials, change))
    return _view(*_load_run(credentials, change))
