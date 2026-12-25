"""The web API. It also serves the built web page, so one command runs the app."""

import json
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import model_reader
from .agent import MAX_ROUNDS, Case, add_reply, start_case
from .checker import check_listing
from .models import CheckResult

BACKEND = Path(__file__).resolve().parent.parent
WEB_PAGE = BACKEND.parent / "frontend" / "dist"
LISTINGS = BACKEND / "test_listings" / "listings.json"
EXAMPLE_IDS = [1, 2, 4, 39]

MAX_CHARACTERS = 20_000
MAX_IMAGE_BYTES = 4 * 1024 * 1024
IMAGE_STARTS = {b"\x89PNG\r\n\x1a\n": "image/png", b"\xff\xd8\xff": "image/jpeg"}

app = FastAPI(title="ListingCheck", docs_url=None, redoc_url=None)


@app.middleware("http")
async def limit_size_and_add_headers(request: Request, call_next):
    if request.method == "POST":
        size = request.headers.get("content-length", "")
        if not size.isdigit():
            return JSONResponse({"detail": "The request has no size."}, status_code=411)
        if int(size) > MAX_IMAGE_BYTES:
            return JSONResponse({"detail": "That is too large. The limit is 4 MB."}, status_code=413)
    response = await call_next(request)
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
    )
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


class CheckRequest(BaseModel):
    text: str = Field(max_length=MAX_CHARACTERS)
    free_hours: int | None = Field(default=None, ge=0, le=168)


@app.get("/api/status")
def status() -> dict:
    return {"model_enabled": model_reader.is_enabled(), "max_characters": MAX_CHARACTERS}


@app.get("/api/examples")
def examples() -> list[dict]:
    listings = json.loads(LISTINGS.read_text(encoding="utf-8"))["listings"]
    chosen = [listing for listing in listings if listing["id"] in EXAMPLE_IDS]
    return [{key: listing[key] for key in ("id", "title", "text", "free_hours")} for listing in chosen]


@app.post("/api/check")
def check(request: CheckRequest) -> CheckResult:
    if not request.text.strip():
        raise HTTPException(422, "Paste the text of a listing first.")
    return check_listing(request.text, request.free_hours)


class ReplyRequest(BaseModel):
    case: Case
    reply: str = Field(max_length=MAX_CHARACTERS)


@app.post("/api/case")
def open_case(request: CheckRequest) -> Case:
    if not request.text.strip():
        raise HTTPException(422, "Paste the text of a listing first.")
    return start_case(request.text, request.free_hours)


@app.post("/api/case/reply")
def reply_to_case(request: ReplyRequest) -> Case:
    """The page keeps the case and sends it back, so nothing is stored on the server."""
    if not request.reply.strip():
        raise HTTPException(422, "Paste the company's reply first.")
    if request.case.status != "waiting_for_student" or len(request.case.replies) >= MAX_ROUNDS:
        raise HTTPException(409, "This case is closed. Start again with the listing.")
    if len(request.case.listing) > MAX_CHARACTERS:
        raise HTTPException(422, "That listing is too long.")
    request.case.steps = []
    return add_reply(request.case, request.reply)


@app.post("/api/screenshot")
async def screenshot(request: Request) -> dict:
    if not model_reader.is_enabled():
        raise HTTPException(503, "Reading screenshots needs a language model, and none is set up. Paste the text instead.")
    image = await request.body()
    media_type = next((kind for start, kind in IMAGE_STARTS.items() if image.startswith(start)), None)
    if media_type is None:
        raise HTTPException(415, "Use a PNG or JPEG screenshot.")
    try:
        text = await run_in_threadpool(model_reader.read_screenshot, image, media_type)
    except model_reader.ModelError:
        raise HTTPException(502, "The screenshot could not be read. Paste the text instead.")
    return {"text": text[:MAX_CHARACTERS]}


if WEB_PAGE.exists():
    app.mount("/", StaticFiles(directory=WEB_PAGE, html=True), name="web")
