"""Store an approved simulation exception using the signed-in site's row version."""
import json
import os
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from fastapi import HTTPException

from .twin_history import fit_history


def _site_request(credentials, owner, params, config=None):
    query = urlencode({"owner_id": "eq." + owner, **params})
    url = os.environ["SUPABASE_URL"].rstrip("/") + "/rest/v1/account_sites?" + query
    headers = {"apikey": os.environ["SUPABASE_PUBLISHABLE_KEY"],
               "Authorization": "Bearer " + credentials.credentials, "Content-Type": "application/json",
               "Prefer": "return=representation"}
    body = json.dumps({"config": config}).encode() if config is not None else None
    req = Request(url, method="PATCH" if body else "GET", headers=headers, data=body)
    try:
        with urlopen(req, timeout=5) as response:
            return json.load(response)
    except HTTPError as exc:
        raise HTTPException(503, "Could not save the schedule. Refresh and check the site.") from exc
    except (OSError, ValueError) as exc:
        raise HTTPException(503, "Site storage is temporarily unavailable. Retry the approval.") from exc


def save_approvals(credentials, run, approved, month_start, allocation=None):
    ids = {shift["id"] for shift in approved}
    def already_saved(config):
        return (ids.issubset(p["id"] for p in config.get("approved_shifts", []))
                and (allocation is None or any(p["id"] == allocation["id"] for p in config.get("supply_allocations", []))))

    rows = _site_request(credentials, run["owner_id"], {"select": "config,xmin"})
    if rows:
        current = rows[0]["config"]
        previous = current.get("approved_shifts", [])
        if already_saved(current):
            return
        if current == run["config"]:
            retained = [p for p in previous if p["end"] + p["delay"] > month_start and p["run_id"] == run["id"]]
            updated = {**current, "approved_shifts": [*retained, *approved]}
            if allocation is not None:
                retained_limits = [p for p in current.get("supply_allocations", [])
                                   if p["run_id"] == run["id"]]
                updated["supply_allocations"] = [*retained_limits, allocation]
            if _site_request(credentials, run["owner_id"], {"select": "owner_id", "xmin": "eq." + str(rows[0]["xmin"])}, fit_history(updated)):
                return
            latest = _site_request(credentials, run["owner_id"], {"select": "config"})
            if latest and already_saved(latest[0]["config"]):
                return
    raise HTTPException(409, "The site changed. Refresh the proposal before approving.")
