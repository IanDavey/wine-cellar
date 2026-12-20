"""Smoke-test /api/scan and /api/pairing against the real Claude API.

Runs the FastAPI app in-process with a throwaway SQLite database and without
recipe fetching. Makes real API calls (a few cents per run).

Needs ANTHROPIC_API_KEY plus the backend deps and httpx (for TestClient).

Usage: python scripts/smoke_claude_calls.py LABEL_IMAGE [MEAL]
"""
import base64
import json
import mimetypes
import sys
import tempfile
import types
from pathlib import Path

import sqlalchemy

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
image_path = Path(sys.argv[1])
meal = sys.argv[2] if len(sys.argv) > 2 else "Grilled ribeye with chimichurri"

# KLUDGE: models.py hard-codes /data/wines.db, so point create_engine at a
# throwaway database while it is imported.
database_path = Path(tempfile.mkdtemp()) / "wines.db"
real_create_engine = sqlalchemy.create_engine
sqlalchemy.create_engine = lambda url, **kwargs: real_create_engine(
    f"sqlite:///{database_path}", **kwargs
)

# NOTE: pairing only needs build_meal_context; skip recipe scraping entirely.
recipe_stub = types.ModuleType("recipe")
recipe_stub.build_meal_context = lambda meal_text: meal_text
sys.modules["recipe"] = recipe_stub
sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from models import SessionLocal, Wine  # noqa: E402

sqlalchemy.create_engine = real_create_engine
print(f"model: {main.CLAUDE_MODEL}")

with SessionLocal() as db:
    db.add_all(
        [
            Wine(name="Old Vines Zinfandel", producer="Ridge", varietal="Zinfandel",
                 region="Sonoma County, California", vintage=2021, quantity=2),
            Wine(name="Sancerre", producer="Domaine Vacheron", varietal="Sauvignon Blanc",
                 region="Loire, France", vintage=2022, quantity=1),
            Wine(name="Barolo", producer="G.D. Vajra", varietal="Nebbiolo",
                 region="Piedmont, Italy", vintage=2018, quantity=1),
        ]
    )
    db.commit()

test_client = TestClient(main.app)

media_type = mimetypes.guess_type(image_path)[0] or "image/jpeg"
image_base64 = base64.b64encode(image_path.read_bytes()).decode()
scan_response = test_client.post(
    "/api/scan", json={"image_base64": image_base64, "media_type": media_type}
)
print(f"scan: HTTP {scan_response.status_code} {scan_response.json()}")

with test_client.stream("POST", "/api/pairing", json={"meal": meal}) as pairing_response:
    body = "".join(pairing_response.iter_text())
events = [line[6:] for line in body.splitlines() if line.startswith("data: ")]
pairing_text = "".join(json.loads(event) for event in events if event != "[DONE]")
finished = "finished" if events and events[-1] == "[DONE]" else "NO [DONE] EVENT"
print(f"pairing: HTTP {pairing_response.status_code}, {finished}, {len(pairing_text)} chars")
print(pairing_text[:700])
