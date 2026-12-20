import json
from typing import Union

import anthropic
from fastapi import APIRouter, BackgroundTasks, Depends, FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import or_

from claude_config import CLAUDE_MODEL, FALLBACK_OPTIONS
from enrichment import (
    identity_fields_changed,
    schedule_enrichment,
    schedule_force_enrichment,
)
from migrate import run_migrations
from models import Base, SessionLocal, Wine, engine
from recipe import build_meal_context
from schema import WineCreate, WineOut, WineUpdate

Base.metadata.create_all(bind=engine)
run_migrations(engine)

app = FastAPI()
api = APIRouter(prefix="/api")
client = anthropic.Anthropic()

# NOTE: thinking counts toward max_tokens, so both limits leave room for it.
# Both routes run at "low" effort, the migration guide's starting point for
# extraction (scan) and chat (pairing).
SCAN_MAX_TOKENS = 8000
PAIRING_MAX_TOKENS = 16000
PAIRING_REFUSAL_NOTICE = (
    "\n\n_The sommelier couldn't answer this request. "
    "Try rephrasing the meal description._"
)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def format_wine_for_pairing(w: Wine, index: int) -> str:
    header = (
        f"#{index} {w.name}{f' ({w.vintage})' if w.vintage else ''}"
        f" — {w.varietal or 'Unknown'}, {w.region or 'Unknown'}"
        f" — {w.quantity} bottle{'s' if w.quantity != 1 else ''}"
    )
    if w.enrichment_status == "complete" and w.enrichment_summary:
        return f"{header}\nProfile: {w.enrichment_summary}"
    if w.enrichment_status == "pending":
        return f"{header}\n[profile pending — using label data only]"
    if w.enrichment_status == "failed":
        return f"{header}\n[profile unavailable — using label data only]"
    return header


# --------------- Health ---------------


@app.get("/health")
def health():
    return {"status": "ok"}


# --------------- Wines CRUD ---------------


@api.get("/wines", response_model=list[WineOut])
def list_wines(db: Session = Depends(get_db)):
    return (
        db.query(Wine)
        .filter(or_(Wine.quantity > 0, Wine.pinned))
        .order_by(Wine.name)
        .all()
    )


@api.post("/wines", response_model=list[WineOut])
def create_wines(
    payload: Union[WineCreate, list[WineCreate]],
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    items = payload if isinstance(payload, list) else [payload]
    created = []
    for item in items:
        wine = Wine(**item.model_dump())
        db.add(wine)
        db.flush()
        created.append(wine)
    db.commit()
    for w in created:
        db.refresh(w)
        schedule_enrichment(w.id, background_tasks)
    return created


@api.patch("/wines/{wine_id}", response_model=WineOut)
def update_wine(
    wine_id: int,
    updates: WineUpdate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    wine = db.query(Wine).filter(Wine.id == wine_id).first()
    if not wine:
        raise HTTPException(status_code=404, detail="Wine not found")
    update_data = updates.model_dump(exclude_unset=True)
    should_re_enrich = identity_fields_changed(wine, update_data)
    for field, value in update_data.items():
        setattr(wine, field, value)
    if should_re_enrich:
        wine.enrichment_status = "pending"
        wine.enrichment_error = None
    db.commit()
    db.refresh(wine)
    if should_re_enrich:
        schedule_enrichment(wine.id, background_tasks)
    return wine


@api.delete("/wines/{wine_id}", status_code=204)
def delete_wine(wine_id: int, db: Session = Depends(get_db)):
    wine = db.query(Wine).filter(Wine.id == wine_id).first()
    if not wine:
        raise HTTPException(status_code=404, detail="Wine not found")
    if wine.pinned:
        raise HTTPException(
            status_code=409, detail="Unpin the wine before deleting"
        )
    db.delete(wine)
    db.commit()


@api.post("/wines/{wine_id}/enrich")
def enrich_one_wine(
    wine_id: int, background_tasks: BackgroundTasks, db: Session = Depends(get_db)
):
    wine = db.query(Wine).filter(Wine.id == wine_id).first()
    if not wine:
        raise HTTPException(status_code=404, detail="Wine not found")
    schedule_force_enrichment(wine_id, background_tasks)
    return {"status": "queued"}


@api.post("/wines/enrich-all")
def enrich_all_wines(
    background_tasks: BackgroundTasks, db: Session = Depends(get_db)
):
    wines = (
        db.query(Wine)
        .filter(Wine.enrichment_status.in_(["pending", "failed"]))
        .all()
    )
    queued = 0
    for wine in wines:
        schedule_enrichment(wine.id, background_tasks)
        queued += 1
    return {"status": "queued", "count": queued}


# --------------- Scan (Vision) ---------------


class ScanRequest(BaseModel):
    image_base64: str
    media_type: str


@api.post("/scan")
def scan_label(req: ScanRequest):
    response = client.beta.messages.create(
        model=CLAUDE_MODEL,
        max_tokens=SCAN_MAX_TOKENS,
        output_config={"effort": "low"},
        **FALLBACK_OPTIONS,
        messages=[
            {
                "role": "user",
                "content": [
                    {
                        "type": "image",
                        "source": {
                            "type": "base64",
                            "media_type": req.media_type,
                            "data": req.image_base64,
                        },
                    },
                    {
                        "type": "text",
                        "text": (
                            "You are a wine label reader. The photo may contain one or "
                            "more wine bottles, or a packing slip. For each bottle or item in the packing slip, output one line in this "
                            "exact format (no bullets, no markdown):\n"
                            "Name | Producer | Varietal | Region | Vintage\n"
                            'If vintage is unknown, write "NV". Example:\n'
                            "Opus One | Opus One Winery | Cabernet Sauvignon blend | "
                            "Napa Valley, California | 2019\n"
                            "Only output the lines, nothing else."
                        ),
                    },
                ],
            }
        ],
    )
    if response.stop_reason == "refusal":
        raise HTTPException(
            status_code=422, detail="The model declined to read this image"
        )
    text = next((b.text for b in response.content if b.type == "text"), "")
    return {"text": text.strip()}


# --------------- Pairing (Streaming) ---------------


class PairingRequest(BaseModel):
    meal: str
    everyday_only: bool = False


@api.post("/pairing")
def get_pairing(req: PairingRequest, db: Session = Depends(get_db)):
    wines = db.query(Wine).filter(Wine.quantity > 0).order_by(Wine.name).all()
    if req.everyday_only:
        wines = [w for w in wines if not w.fancy]

    inventory = "\n\n".join(
        format_wine_for_pairing(w, i + 1) for i, w in enumerate(wines)
    )
    meal_context = build_meal_context(req.meal)

    def generate():
        with client.beta.messages.stream(
            model=CLAUDE_MODEL,
            max_tokens=PAIRING_MAX_TOKENS,
            output_config={"effort": "low"},
            **FALLBACK_OPTIONS,
            system=(
                "You are a sommelier. Given the user's wine cellar inventory and "
                "their dinner plans, recommend the best 1–2 bottles to open. Be "
                "specific and practical. If none are a good match, say so honestly. "
                "Do not take number of bottles in the cellar into consideration. "
                "You may recommend beer instead of wine if the user is having a "
                "meal that is not a good match for wine. "
                "When a recipe is provided, base your recommendation on its "
                "ingredients, cooking method, and richness. "
                "Each wine may include a pre-researched Profile with web-researched "
                "tasting notes and food pairings — prefer wines with complete profiles "
                "when available. Wines marked [profile pending] or [profile unavailable] "
                "only have basic label information."
            ),
            messages=[
                {
                    "role": "user",
                    "content": (
                        f"My wine cellar contains:\n\n{inventory}\n\n"
                        f"I'm having:\n{meal_context}\n\nWhat should I open?"
                    ),
                }
            ],
        ) as stream:
            for text in stream.text_stream:
                yield f"data: {json.dumps(text)}\n\n"
            if stream.get_final_message().stop_reason == "refusal":
                yield f"data: {json.dumps(PAIRING_REFUSAL_NOTICE)}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(generate(), media_type="text/event-stream")


app.include_router(api)

# --------------- Static files (SPA) ---------------
# Mounted last so API routes take priority.

import pathlib

static_dir = pathlib.Path(__file__).parent / "static"
if static_dir.is_dir():
    app.mount("/", StaticFiles(directory=str(static_dir), html=True), name="static")
