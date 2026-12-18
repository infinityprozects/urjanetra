from datetime import datetime, timezone
from typing import Literal

from fastapi import FastAPI

from .account_runs import router as account_runs_router
from .demo_runs import router as demo_runs_router
from .site_setup import router as site_setup_router
from .simulation import snapshot

app = FastAPI(title="Urja Netra API", version="0.1.0")
app.include_router(demo_runs_router)
app.include_router(site_setup_router)
app.include_router(account_runs_router)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/v1/demo/{sector}/snapshot")
def demo_snapshot(sector: Literal["residential", "education", "industrial", "commercial"]):
    return snapshot(sector, datetime.now(timezone.utc))
