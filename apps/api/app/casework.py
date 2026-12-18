"""State transitions for an incident backed by simulated meter evidence."""
from datetime import datetime, timezone
from typing import Literal
from uuid import UUID

from fastapi import HTTPException
from pydantic import BaseModel, Field

STEPS = {"detected": ("investigating", "inconclusive"), "investigating": ("assigned", "inconclusive"),
         "assigned": ("applied", "investigating", "inconclusive"), "applied": ("verified", "inconclusive"),
         "verified": ("investigating",), "inconclusive": ("investigating",)}


class CaseUpdate(BaseModel):
    account_id: UUID | None = None
    case_id: UUID
    version: int = Field(ge=0)
    status: Literal["investigating", "assigned", "applied", "verified", "inconclusive"]
    note: str = Field(min_length=1, max_length=1000)
    assignee: str = Field(default="", max_length=80)
    hypothesis: Literal["primary", "alternative", "other"] = "other"
    finding: Literal["unknown", "confirmed", "ruled_out"] = "unknown"


def case_state(event):
    return event["meter_context"].get("casework", {"status": "detected", "version": 0, "assignee": "", "history": []})


def advance_case(event, change, virtual_time, replay):
    state = case_state(event)
    if state["version"] != change.version or change.status not in STEPS[state["status"]]:
        raise HTTPException(409, "The case changed or the transition is unavailable. Reload its history.")
    note = change.note.strip()
    assignee = change.assignee.strip() if change.status == "assigned" else state["assignee"]
    if not note or (change.status == "assigned" and not assignee):
        raise HTTPException(422, "Enter a case note and name the technician when assigning work.")
    if change.status in ("applied", "verified") and (not replay or replay.get("alert_id") != event["id"]):
        raise HTTPException(409, "Save the matched corrective replay before recording this outcome.")
    if change.status == "verified" and (change.finding != "confirmed" or replay["avoided_kwh"] <= 0):
        raise HTTPException(422, "Verification requires a confirmed finding and a positive simulated replay result.")
    if change.status == "verified" and state.get("account_id"):
        latest_assignment = max((i for i,h in enumerate(state["history"]) if h["status"]=="assigned" and "actor_id" not in h), default=0)
        reports = [h for h in state["history"][latest_assignment:] if h.get("actor_id")==state["account_id"] and h.get("activity")=="submitted"]
        if not reports or reports[-1]["finding"] != "confirmed":
            raise HTTPException(422,"The assigned technician must submit a confirmed finding before verification.")
    entry = {"status": change.status, "assignee": assignee, "note": note, "finding": change.finding, "hypothesis": change.hypothesis,
             "virtual_ts": virtual_time, "recorded_at": datetime.now(timezone.utc).isoformat()}
    if change.status in ("applied", "verified"):
        entry.update(replay_id=replay["id"], simulated_kwh=replay["avoided_kwh"], simulated_inr=replay["avoided_inr"])
    return {"status": change.status, "version": state["version"] + 1, "assignee": assignee,
            "history": [*state["history"], entry]}
