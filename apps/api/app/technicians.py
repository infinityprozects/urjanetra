"""Membership and evidence access for authenticated site technicians."""
from datetime import datetime, timezone
from uuid import UUID, uuid4
import json
import os
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from fastapi import HTTPException
from pydantic import BaseModel, Field
from typing import Literal

from .demo_runs import _clock, _store
from .site_approvals import _site_request
from .twin_history import fit_history


def auth_account(credentials=None, account_id=None):
    if credentials is None and account_id is None:
        raise HTTPException(401, "Sign in to view assigned cases.")
    key = os.environ["SUPABASE_PUBLISHABLE_KEY" if account_id is None else "SUPABASE_SECRET_KEY"]
    headers = {"apikey": key}
    if credentials:
        headers["Authorization"] = "Bearer " + credentials.credentials
    path = "/auth/v1/user" if account_id is None else "/auth/v1/admin/users/" + str(account_id)
    request = Request(os.environ["SUPABASE_URL"].rstrip("/") + path, headers=headers)
    try:
        with urlopen(request, timeout=5) as response:
            return str(UUID(json.load(response)["id"]))
    except HTTPError as error:
        if error.code in (401,403,404):
            raise HTTPException(404 if account_id else 401, "Account unavailable. Check the account ID or sign in again.") from error
        raise HTTPException(503, "Account service unavailable.") from error
    except (OSError, ValueError, KeyError) as error:
        raise HTTPException(503, "Could not verify this account.") from error


class MemberChange(BaseModel):
    account_id: UUID
    name: str = Field(default="", max_length=80)
    action: Literal["add","remove"]


def manage_members(run, credentials, change):
    rows = _site_request(credentials, run["owner_id"], {"select":"config,xmin"})
    if not rows:
        raise HTTPException(404, "Site unavailable.")
    config = rows[0]["config"]
    members = dict(config.get("technicians", {}))
    key = str(change.account_id)
    if change.action == "add":
        if key == run["owner_id"] or not change.name.strip():
            raise HTTPException(422,"Choose a separate technician account and enter a name.")
        auth_account(account_id=change.account_id)
        members[key] = {"name":change.name.strip(), "grant":members.get(key,{}).get("grant") or str(uuid4())}
    else:
        members.pop(key,None)
    if not _site_request(credentials, run["owner_id"], {"select":"owner_id","xmin":"eq."+str(rows[0]["xmin"])},
                         fit_history({**config,"technicians":members})):
        raise HTTPException(409,"The site changed. Reload its members and retry.")
    return members


class Report(BaseModel):
    case_id: UUID
    version: int = Field(ge=1)
    activity: Literal["working","submitted"]
    finding: Literal["unknown","confirmed","ruled_out"]
    note: str = Field(min_length=1,max_length=1000)


def assigned_work(user, evidence, report=None):
    filters = {"meter_context->casework->>account_id":"eq."+user, "order":"id"}
    if report:
        filters["id"] = "eq."+str(report.case_id)
    result, sites, runs = [], {}, {}
    offset = 0
    while True:
        events = _store("GET",{**filters,"limit":"100","offset":str(offset)},resource="account_site_load_events")
        for event in events:
            run_id = event["run_id"]
            if run_id not in runs:
                rows = _store("GET",{"id":"eq."+run_id,"select":"owner_id,revision,running,speed,real_anchor,virtual_anchor"},resource="account_site_runs")
                runs[run_id] = rows[0] if rows else None
            run = runs[run_id]
            if not run:
                continue
            owner = run["owner_id"]
            if owner not in sites:
                rows = _store("GET",{"owner_id":"eq."+owner,"select":"config->name,config->technicians"},resource="account_sites")
                sites[owner] = rows[0] if rows else {}
            site = sites[owner]
            member = (site.get("technicians") or {}).get(user)
            state = event["meter_context"]["casework"]
            if not member or state.get("grant") != member["grant"]:
                continue
            now = _clock(run).virtual_time(datetime.now(timezone.utc))
            alert = evidence(event, now.timestamp())
            if not alert:
                continue
            if report:
                if state["version"] != report.version or state["status"] not in ("assigned","applied"):
                    raise HTTPException(409,"Assignment changed. Reload before submitting.")
                if not report.note.strip():
                    raise HTTPException(422,"Enter a finding or progress note.")
                entry = dict(status=state["status"], activity=report.activity, actor_id=user,
                             assignee=member["name"], finding=report.finding, note=report.note.strip(),
                             virtual_ts=now.isoformat(), recorded_at=datetime.now(timezone.utc).isoformat())
                updated = {**state,"version":report.version+1,"history":[*state["history"],entry]}
                saved = _store("PATCH",{**{k:v for k,v in filters.items() if k!="order"},
                    "run_id":"eq."+run_id,"meter_context->casework->>version":"eq."+str(report.version),"select":"id"},
                    {"meter_context":{**event["meter_context"],"casework":updated}},"return=representation",
                    resource="account_site_load_events")
                if not saved:
                    raise HTTPException(409,"Assignment changed. Reload before submitting.")
                return {"saved":True}
            result.append({"id":event["id"],"site":site.get("name"),"room":alert["room_name"],
                "status":state["status"],"version":state["version"],"kind":alert["kind"],
                "readings":alert["readings"],"checks":[c["check"] for c in alert["investigation"]["causes"]],
                "history":[{k:e[k] for k in ("status","note","finding","activity","recorded_at") if k in e}
                           for e in state["history"] if e.get("actor_id")==user or e.get("status")=="assigned"]})
        if len(events)<100:
            break
        offset+=len(events)
    if report:
        raise HTTPException(404,"Assignment unavailable.")
    return {"cases":result}
