"""Dump the raw enrichment response for given wines to diagnose parse failures.

Makes real Claude API calls with web search (costs money); the DB is opened
read-only.

Usage: python diagnose_enrichment.py BACKEND_DIR DATABASE_PATH WINE_ID [WINE_ID ...]

Locally, against a backup.sh copy (needs ANTHROPIC_API_KEY and the backend deps):
    python scripts/diagnose_enrichment.py backend ~/Downloads/wines.db 99 107

In the production container, which already has the key and deps:
    ssh "$PI_HOST" "cd /var/www/wine-cellar && sudo docker compose exec -T api \
        python - /app /data/wines.db 99 107" < scripts/diagnose_enrichment.py
"""
import sqlite3
import sys
import types
from pathlib import Path
from types import SimpleNamespace

backend_dir = Path(sys.argv[1])
database_path = sys.argv[2]
wine_ids = [int(argument) for argument in sys.argv[3:]]

# NOTE: enrichment.py imports models.py, which opens /data/wines.db with the
# ORM at import time. A stub module keeps this script strictly read-only.
models_stub = types.ModuleType("models")
models_stub.SessionLocal = None
models_stub.Wine = object
sys.modules["models"] = models_stub
sys.path.insert(0, str(backend_dir))

import enrichment  # noqa: E402

connection = sqlite3.connect(f"file:{database_path}?mode=ro", uri=True)
connection.row_factory = sqlite3.Row

for wine_id in wine_ids:
    row = connection.execute(
        "select name, producer, varietal, region, vintage from wines where id = ?",
        (wine_id,),
    ).fetchone()
    wine = SimpleNamespace(**dict(row))
    wine_prompt = enrichment.build_enrichment_prompt(wine)
    response = enrichment._call_enrichment(wine_prompt, use_web_search=True)

    print(f"===== wine {wine_id}: {wine.name} =====")
    print(f"model={response.model} stop_reason={response.stop_reason}")
    print(f"usage={response.usage}")
    for index, block in enumerate(response.content):
        if block.type == "text":
            has_citations = bool(getattr(block, "citations", None))
            print(f"  [{index}] text citations={has_citations} {block.text[:200]!r}")
        else:
            print(f"  [{index}] {block.type}")

    try:
        profile = enrichment._parse_response_profile(response)
        sources = enrichment._extract_sources_from_response(response)
        profile = enrichment._merge_sources(profile, sources)
        print(
            f"PARSE OK confidence={profile['confidence']} "
            f"method={profile['research_method']} "
            f"sources={len(profile.get('sources') or [])}"
        )
    except Exception as error:
        raw = enrichment._extract_text_from_response(response)
        print(f"PARSE FAIL: {error}")
        print(f"raw[:400]={raw[:400]!r}")
    print()
