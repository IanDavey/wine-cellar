# Wine Cellar App — Build Spec

## Overview
A personal wine cellar manager running as Docker containers (typically on a Raspberry Pi or any Linux host), accessed over the Tailscale tailnet via MagicDNS HTTPS. Features include inventory management, AI-powered label scanning, and sommelier-style dinner pairing suggestions.

---

## Architecture

```
[Browser] → https://wine-cellar.<tailnet>.ts.net
               ↓
         [Tailscale sidecar]     ← Serve / HTTPS / MagicDNS
               ↓
         [API container]         ← FastAPI + static React (same image)
               ↓
         [SQLite on host mount]
```

### Containers
| Container | Image | Role |
|---|---|---|
| `ts-wine` | `tailscale/tailscale:latest` | Tailscale sidecar; Serve config in `tailscale/serve.json` |
| `api` | Custom multi-stage (`node:24-alpine` → `python:3.13-alpine`) | FastAPI backend + serves frontend static files |
| `db` | *(host path, not a container)* | SQLite file under `${WINE_DATA_DIR:-/wines}` mounted at `/data` |

No separate database or Nginx container — the API image serves static assets, and Tailscale Serve terminates HTTPS.

---

## Repository Layout

```
wine-cellar/
├── docker-compose.yml
├── .env.example
├── deploy.sh / backup.sh / edit.sh
├── tailscale/
│   └── serve.json             # Tailscale Serve proxy to :8000
├── backend/
│   ├── Dockerfile             # multi-stage: frontend build + Python runtime
│   ├── requirements.txt
│   ├── main.py                # FastAPI app + routes
│   ├── models.py              # SQLAlchemy models
│   └── schema.py              # Pydantic schemas
└── frontend/
    ├── package.json
    ├── vite.config.ts
    └── src/
        └── App.tsx            # React app
```

---

## Docker Compose

- **`ts-wine`** — Tailscale sidecar with Serve; publishes WireGuard UDP (`TS_UDP_PORT`, default `41642`)
- **`api`** — builds from `backend/Dockerfile` (repo root context) or pulls `IMAGE` from GHCR; `network_mode: service:ts-wine`; mounts host data dir at `/data`; reads `.env`
- `.env` (gitignored) holds `ANTHROPIC_API_KEY`, `TS_AUTHKEY`, and related config

---

## Backend — FastAPI + SQLite

### Models (`models.py`)
**Wine**
| Field | Type | Notes |
|---|---|---|
| `id` | Integer PK | Auto-increment |
| `name` | String | Required |
| `producer` | String | Optional |
| `varietal` | String | Optional |
| `region` | String | Optional |
| `vintage` | Integer | Nullable |
| `quantity` | Integer | Default 1 |
| `fancy` | Boolean | Default false |
| `pinned` | Boolean | Default false; keeps wine listed at quantity 0; blocks delete until unpinned |
| `created_at` | DateTime | Auto |

### API Endpoints
| Method | Path | Description |
|---|---|---|
| `GET` | `/wines` | List wines with quantity > 0 or pinned, ordered by name |
| `POST` | `/wines` | Add one or more wines (accepts array) |
| `PATCH` | `/wines/{id}` | Update quantity, fancy, pinned, or any field |
| `DELETE` | `/wines/{id}` | Remove a wine (409 if pinned) |
| `POST` | `/scan` | Accept base64 image, call Anthropic Vision API, return parsed wine list as plain text (pipe-delimited lines) |
| `POST` | `/pairing` | Accept meal description + cellar snapshot, call Anthropic API, stream response |

### Anthropic API
- API key read from environment variable `ANTHROPIC_API_KEY`
- `/scan` uses `claude-sonnet-4-6` with vision input
- `/pairing` uses `claude-sonnet-4-6`, streams response back to client via Server-Sent Events
- All Anthropic calls happen **server-side only** — key never exposed to browser

---

## Frontend — React + Vite

Adapted from the existing artifact with the following changes:

- All API calls go to `/api/` (relative URLs, no hardcoded host)
- **Remove** direct Anthropic API calls from the browser — replaced by `/api/scan` and `/api/pairing`
- Pairing response rendered as streaming SSE
- State management unchanged (React `useState`)
- No localStorage — source of truth is the backend

### Views
1. **My Cellar** — list wines, adjust quantity with +/−, toggle fancy/pin, delete (delete ignored while pinned)
2. **Add Wine** — photo scan (calls `/api/scan`, returns editable pipe-delimited text) or manual entry; fancy toggle applies to whole batch
3. **Pairing** — meal text input, everyday toggle, calls `/api/pairing`, streams sommelier response

### Theming
- Dark/light toggle, persisted in `localStorage` (UI preference only, not wine data)

---

## Deployment

```bash
# 1. Clone repo
git clone ... && cd wine-cellar

# 2. Create .env (ANTHROPIC_API_KEY + TS_AUTHKEY required)
cp .env.example .env

# 3. Ensure data dir exists; pull/start (or --build from source)
docker compose pull && docker compose up -d

# 4. Open MagicDNS URL, e.g. https://wine-cellar.<tailnet>.ts.net
```

### Host notes
- Images are multi-arch (`linux/amd64`, `linux/arm64`) via GHCR / Buildx
- Vite frontend build happens inside Docker (multi-stage) — no Node needed on the host
- SQLite is sufficient for a single-user household app; no need for Postgres
- Use `./backup.sh` / `./deploy.sh` / `./edit.sh` for maintainer ops

---

## Future Considerations
- **Auth** — Tailscale already gates access to the tailnet; app-level auth only if exposing more widely
- **Backup** — `backup.sh` online SQLite `.backup`; optional cron to off-host storage
- **Other apps** — add as separate compose stacks / Tailscale nodes rather than sharing this image
