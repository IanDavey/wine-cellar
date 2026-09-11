# Claude Code Prompt

---

Build a personal wine cellar web app to run on a Raspberry Pi (ARM64) as Docker containers. Here is the full spec:

---

## Stack
- **Frontend:** React 18 + Vite (TypeScript), built in stage 1 of `backend/Dockerfile` (`node:24-alpine`)
- **Backend:** FastAPI (Python 3.13 on Alpine) + SQLAlchemy + SQLite; serves the API and the built frontend static files from one image
- **Ingress:** Tailscale sidecar (`ts-wine`) with Tailscale Serve for HTTPS / MagicDNS; API uses `network_mode: service:ts-wine`
- **Orchestration:** Docker Compose; published multi-arch images (`linux/amd64`, `linux/arm64`) to GHCR

---

## Repository Layout

```
wine-cellar/
├── docker-compose.yml
├── .env.example
├── deploy.sh / backup.sh / edit.sh
├── tailscale/
│   └── serve.json
├── backend/
│   ├── Dockerfile             # multi-stage: node:24-alpine build → python:3.13-alpine runtime
│   ├── requirements.txt
│   ├── main.py
│   ├── models.py
│   └── schema.py
└── frontend/
    ├── package.json
    ├── vite.config.ts
    └── src/
        └── App.tsx
```

---

## Docker Compose

- Two services: `ts-wine` (Tailscale sidecar) and `api` (app image)
- Host directory `${WINE_DATA_DIR:-/wines}` mounted into `api` at `/data` for SQLite persistence
- `api` shares the sidecar network namespace; reads secrets from `.env` (`ANTHROPIC_API_KEY`, `TS_AUTHKEY`, …)
- Image from GHCR by default (`IMAGE=ghcr.io/iandavey/wine-cellar:latest`), or build via compose `build:`

---

## Backend

### `models.py` — SQLAlchemy
One table: `wines`
- `id` INTEGER PRIMARY KEY AUTOINCREMENT
- `name` TEXT NOT NULL
- `producer` TEXT
- `varietal` TEXT
- `region` TEXT
- `vintage` INTEGER (nullable)
- `quantity` INTEGER DEFAULT 1
- `fancy` BOOLEAN DEFAULT false
- `pinned` BOOLEAN DEFAULT false
- `created_at` DATETIME DEFAULT now

### `schema.py` — Pydantic
- `WineBase`: all fields except id and created_at
- `WineCreate`: extends WineBase; also accept a list `List[WineBase]` on the POST /wines endpoint
- `WineUpdate`: all fields optional (for PATCH)
- `WineOut`: full model including id and created_at

### `main.py` — FastAPI routes

| Method | Path | Description |
|---|---|---|
| `GET` | `/wines` | Return wines where quantity > 0 or pinned, ordered by name |
| `POST` | `/wines` | Accept a single wine or an array; insert all; return list of created wines |
| `PATCH` | `/wines/{id}` | Partial update any fields; return updated wine |
| `DELETE` | `/wines/{id}` | Delete wine; return 204 (409 if pinned) |
| `POST` | `/scan` | Accept `{ image_base64: str, media_type: str }`; call Anthropic Vision API; return plain text: one pipe-delimited line per detected wine: `Name \| Producer \| Varietal \| Region \| Vintage` (use "NV" if vintage unknown) |
| `POST` | `/pairing` | Accept `{ meal: str, everyday_only: bool }`; load cellar from DB; call Anthropic streaming API; return SSE stream |

### Anthropic integration
- Use the `anthropic` Python SDK
- `ANTHROPIC_API_KEY` from environment
- `/scan`: single blocking call, `claude-sonnet-4-6`, vision input, max_tokens=500
- `/pairing`: streaming call using `client.messages.stream()`, yield SSE events as `data: <chunk>\n\n`, end with `data: [DONE]\n\n`
- Pairing system prompt: *"You are a sommelier. Given the user's wine cellar inventory and their dinner plans, recommend the best 1–2 bottles to open. Be specific and practical. If none are a good match, say so honestly."*

---

## Frontend — `src/App.tsx`

Adapt the following React component. Key changes from the original:
- All API calls use relative URLs (`/api/wines`, `/api/scan`, `/api/pairing`)
- No direct Anthropic calls from the browser
- Wine list loaded from `GET /api/wines` on mount and after any mutation
- Pairing response consumed as an SSE stream using `EventSource` or `fetch` with `ReadableStream`
- Dark/light theme preference persisted in `localStorage` (fine for UI state)
- No `localStorage` for wine data — DB is source of truth

### Existing component logic to preserve:
- Dark/light theme toggle with the two color theme objects (`DARK`, `LIGHT`)
- `Toggle` component (the sliding toggle switch)
- **My Cellar view:** list wines, +/− quantity (PATCH to 0 if pinned else DELETE at empty), fancy/pin toggles (PATCH), delete (no-op while pinned; DELETE otherwise)
- **Add Wine view:**
  - Camera/file input that uploads to `/api/scan` and receives pipe-delimited text
  - Editable textarea showing the scan result (one wine per line, `Name | Producer | Varietal | Region | Vintage`)
  - Manual entry form (shown when no scan result present)
  - Fancy toggle applies to all wines in the current batch
  - Submit calls `POST /api/wines` with array of parsed wines
- **Pairing view:**
  - Meal textarea
  - "Everyday dinner" toggle (passes `everyday_only: true` to `/api/pairing`)
  - Streams and renders the sommelier response as it arrives

---

## Deployment Instructions (include as README.md)

1. Clone repo; `cp .env.example .env` and set `ANTHROPIC_API_KEY` + `TS_AUTHKEY`
2. Ensure host data dir exists (default `/wines`) and Docker can use `/dev/net/tun`
3. `docker compose pull && docker compose up -d` (or `--build` from source)
4. Open the MagicDNS URL (e.g. `https://wine-cellar.<tailnet>.ts.net`)

---

## Notes
- SQLite is sufficient; do not introduce Postgres
- Single multi-stage `backend/Dockerfile`: `node:24-alpine` builds the frontend; `python:3.13-alpine` runs the API and serves `dist/` as static files
- After `pip install`, uninstall `setuptools` and `pip` so image scanners do not flag pip’s vendored SBOM
- Include a `.env.example` with `ANTHROPIC_API_KEY=` and Tailscale vars as placeholders
- Include a `healthcheck` on the `api` container using `GET /health` (returns `{"status": "ok"}`)
- CI publishes multi-arch images to GHCR on pushes to `main`
