from datetime import date, datetime, timezone
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Query
from .billing import Tariff
from .demo_runs import _demo_tariff, demo_schedule_preview
from .twin_history import history_window, preset_history

from .chaos import router as chaos_router
from .account_runs import router as account_runs_router
from .demo_runs import router as demo_runs_router
from .site_setup import router as site_setup_router
from .room_forecast import room_forecast
from .simulation import PRESETS, snapshot

app = FastAPI(title="Urja Netra API", version="0.1.0")
app.include_router(demo_runs_router)
app.include_router(site_setup_router)
app.include_router(account_runs_router)
app.include_router(chaos_router)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/v1/demo/{sector}/room-forecast")
def preset_room_forecast(sector: Literal["residential", "education", "industrial", "commercial"]):
    name, rooms = PRESETS[sector]
    return room_forecast(name, sector, rooms, datetime.now(timezone.utc))


@app.get("/v1/demo/{sector}/optimized-future")
def preset_optimized_future(sector: Literal["residential", "education", "industrial", "commercial"],
                            room_id: str | None = None, max_delay: int = Query(2, ge=0, le=6),
                            objective: Literal["peak", "cost"] = "peak",
                            target_peak_kw: float | None = Query(None, ge=0, le=1_000_000)):
    return demo_schedule_preview(sector, datetime.now(timezone.utc), room_id, max_delay, objective, target_peak_kw)


@app.get("/v1/demo/{sector}/history")
def demo_preset_history(sector: Literal["residential", "education", "industrial", "commercial"],
                        start: int | None = None, end: int | None = None, tariff: Tariff = Depends(_demo_tariff)):
    try:
        bounds = history_window(datetime.now(timezone.utc).timestamp(), start, end)
    except ValueError as err:
        raise HTTPException(422, str(err)) from err
    return preset_history(sector, bounds, (), tariff)


@app.get("/v1/demo/{sector}/monitor")
def demo_preset_monitor(sector: Literal["residential", "education", "industrial", "commercial"],
                        days: int = Query(1, ge=1, le=31), first: date | None = None, last: date | None = None,
                        tariff: Tariff = Depends(_demo_tariff)):
    from .meter_monitor import preset_report
    try:
        return preset_report(sector, datetime.now(timezone.utc), days, first, last, tariff)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@app.get("/v1/demo/{sector}/snapshot")
def demo_snapshot(sector: Literal["residential", "education", "industrial", "commercial"]):
    return snapshot(sector, datetime.now(timezone.utc))
