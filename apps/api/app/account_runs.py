import json
import os
from typing import Literal, Optional
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field, ValidationError, model_validator

from .clock import parse_timestamp
from .site_setup import Site, read_site

router = APIRouter(prefix="/v1/site/run")
bearer = HTTPBearer(auto_error=False)


class ClockChange(BaseModel):
    revision: int = Field(ge=0, le=2147483647)
    action: Literal["pause", "resume", "speed"]
    speed: Literal[1, 10, 60, 1440, None] = None

    @model_validator(mode="after")
    def validate_speed(self):
        if (self.action == "speed") != (self.speed is not None):
            raise ValueError("Supply a speed only for a speed change.")
        return self


def _view(credentials: Optional[HTTPAuthorizationCredentials], change: Optional[ClockChange] = None):
    if credentials is None:
        raise HTTPException(401, "Sign in to access your site run.")
    url = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_PUBLISHABLE_KEY")
    if not url or not key:
        raise HTTPException(503, "Signed-in site runs are unavailable. Check the API's Supabase settings.")
    payload = {"run_action": "read"} if change is None else {
        "run_action": change.action, "expected_revision": change.revision, "requested_speed": change.speed,
    }
    request = Request(f"{url.rstrip('/')}/rest/v1/rpc/account_site_run", method="POST",
                      headers={"apikey": key, "Authorization": f"Bearer {credentials.credentials}",
                               "Content-Type": "application/json"}, data=json.dumps(payload).encode())
    try:
        with urlopen(request, timeout=4) as response:
            run = json.load(response)
    except HTTPError as error:
        if error.code in (401, 403):
            raise HTTPException(401, "Sign in again to access your site run.") from error
        if error.code == 404:
            raise HTTPException(503, "Apply the account site runs migration to enable this feature.") from error
        raise HTTPException(503, "Site run persistence is temporarily unavailable.") from error
    except (OSError, ValueError) as error:
        raise HTTPException(503, "Site run persistence is temporarily unavailable.") from error

    if run["status"] == "unauthorized":
        raise HTTPException(401, "Sign in to access your site run.")
    if run["status"] == "no_site":
        raise HTTPException(404, "Set up a site before opening its simulation run.")
    if run["status"] == "stale":
        raise HTTPException(409, "The run clock changed. Refresh and try again.")
    if run["status"] != "ok":
        raise HTTPException(422, "The site clock request is invalid.")
    try:
        site = Site.model_validate(run["config"])
    except ValidationError as error:
        raise HTTPException(422, "The saved site has invalid settings. Review them before opening the run.") from error
    return {"id": run["id"], "revision": run["revision"], "speed": run["speed"], "running": run["running"],
            "snapshot": read_site(site, parse_timestamp(run["virtual_ts"]))}


@router.get("")
def read_account_run(credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    return _view(credentials)


@router.patch("")
def change_account_run(change: ClockChange, credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    return _view(credentials, change)
