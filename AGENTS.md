# AGENTS.md

Guidance for coding agents working in this repo.

## What this is

A single-user wine cellar app: FastAPI + SQLite backend that also serves a React/Vite frontend, shipped as one multi-arch Docker image behind a Tailscale sidecar. Production runs on a Raspberry Pi (`PI_HOST`, default `looking-glass`).

## Layout

| Path | Purpose |
|---|---|
| `backend/main.py` | FastAPI app, all `/api` routes, label scan (`/api/scan`) and streaming pairing (`/api/pairing`) |
| `backend/claude_config.py` | The Claude model and refusal-fallback options shared by every Claude call |
| `backend/enrichment.py` | "Research": per-wine profile via Claude + server-side web search, run as a FastAPI background task |
| `backend/recipe.py` | Fetches and scrapes recipe URLs in pairing requests (SSRF-guarded: only public IPs, every redirect hop is checked, and it connects to the IP it checked) |
| `backend/models.py` | SQLAlchemy `Wine` model; DB path is hard-coded to `sqlite:////data/wines.db` |
| `backend/migrate.py` | Hand-rolled migrations: add new columns to `ENRICHMENT_COLUMNS` / `EXTRA_COLUMNS` (no Alembic) |
| `backend/schema.py` | Pydantic request/response models |
| `frontend/src/App.tsx` | The whole UI in one component file, inline styles, dark/light themes |
| `tests/` | stdlib `unittest` tests (outside `backend/` so they are not copied into the image) |
| `scripts/diagnose_enrichment.py` | Live, read-only dump of the raw Research response for given wine IDs |
| `scripts/smoke_claude_calls.py` | Live check of `/api/scan` and `/api/pairing` against a throwaway DB |
| `.claude/skills/` | Project skills: `research-debugging`, `claude-model-migration` |
| `deploy.sh`, `backup.sh`, `edit.sh` | Maintainer scripts that SSH to production |

## Running tests

The gitignored venv lives in `env/`. The tests only need four packages. `httpx` must be installed separately because `anthropic` 2.x depends on `httpx2`, not `httpx`:

```bash
python3 -m venv env && env/bin/pip install anthropic fastapi sqlalchemy httpx
env/bin/python -m unittest discover tests
```

The full `backend/requirements.txt` pins `pydantic==2.10.3`, which has no wheels for Python 3.14 and falls back to a Rust source build; install it as a whole only on 3.13 (the container's version).

Tests stub `models` (it opens `/data/wines.db` at import) and the recipe page scrapers, and set a dummy `ANTHROPIC_API_KEY`. There is no linter or CI test step; CI (`.github/workflows/publish.yml`) only builds and pushes the image on pushes to `main`.

## Research (enrichment) notes

- Status lives on the row: `enrichment_status` is `pending` / `complete` / `failed`, with the exception text in `enrichment_error`. `POST /api/wines/{id}/enrich` forces a re-run; `POST /api/wines/enrich-all` re-runs every `pending` or `failed` wine.
- Changing name, producer, varietal, region or vintage re-queues Research (`IDENTITY_FIELDS`).
- Research requests structured output (`output_config.format` with `PROFILE_OUTPUT_SCHEMA`), so the reply is one schema-valid JSON text block, with or without web search. Keep `PROFILE_OUTPUT_SCHEMA` and the field guidance in the `PROFILE_JSON_SCHEMA` prompt text in step. Structured outputs were verified with `anthropic` 2.23.0, which is why `requirements.txt` sets that floor (older SDKs may not accept `output_config`).
- Before structured outputs, web-search answers often put prose and a ```` ```json ```` fence before the JSON, and citations split text across blocks. `_extract_text_from_response` (joins blocks with no separator) and `_parse_profile_json` (parses the outermost `{...}`) still tolerate that as a fallback; keep both.
- Research runs at effort `high` with `web_search_20260209` (it filters results with code execution server-side) and resumes `stop_reason: "pause_turn"` up to `MAX_PAUSE_CONTINUATIONS` times. Refusals, `pause_turn` and `max_tokens` each raise a distinct error stored in `enrichment_error`.
- To see what the model actually returned for a failing wine, run `scripts/diagnose_enrichment.py` (usage in its docstring), or follow the `research-debugging` skill. It makes real API calls with web search, so it costs money.

## Claude API calls

- All three calls (`/api/scan`, `/api/pairing`, Research) use `CLAUDE_MODEL` from `backend/claude_config.py` (`claude-sonnet-5-5`) through `client.beta.messages`, because `FALLBACK_OPTIONS` (server-side `fallbacks: "default"`) is a beta feature.
- Thinking is on by default and counts toward `max_tokens`; read content blocks by `type`, never by position, and check `stop_reason == "refusal"` before using the reply.
- Effort is set per call: `low` for scan and pairing (latency-sensitive), `high` for Research (measured; see the `NOTE:` by `ENRICHMENT_EFFORT`).
- To change model, effort or tool versions, follow the `claude-model-migration` skill.

## Production data and scripts

- `./backup.sh ~/Downloads` pulls an online copy of the live DB; inspect it with `sqlite3`. Prefer that over querying production.
- `deploy.sh` restarts production, and `edit.sh` opens a write-capable `sqlite3` shell on the live DB (it stops the API first unless `--live`). Don't run either without the maintainer asking.
- Images publish to `ghcr.io/iandavey/wine-cellar` on every push to `main`; `deploy.sh` then pulls `latest` on the Pi.

## Conventions

- Python follows the existing style: snake_case, type hints, f-strings, module-level `logger`.
- Keep Anthropic calls server-side; the browser only talks to `/api`.
- Frontend calls use relative `/api/...` URLs; `vite.config.ts` proxies `/api` to `localhost:8000` for `npm run dev`.
