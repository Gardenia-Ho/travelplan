"""FastAPI app: serves the web page and the itinerary API."""

import logging
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .models import Itinerary, TripRequest
from .planner import PlannerError, generate_itinerary, is_mock_mode

STATIC_DIR = Path(__file__).resolve().parent.parent / "static"

logger = logging.getLogger("travelplan")

app = FastAPI(title="TravelPlan", version="0.1.0")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/", include_in_schema=False)
def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "mock": is_mock_mode()}


# A plain (non-async) handler so the blocking model call runs in FastAPI's thread pool.
@app.post("/api/plan", response_model=Itinerary)
def plan(req: TripRequest) -> Itinerary:
    try:
        return generate_itinerary(req)
    except PlannerError as e:
        logger.warning("plan failed: %s", e, exc_info=e.__cause__)
        raise HTTPException(status_code=502, detail=str(e)) from e
