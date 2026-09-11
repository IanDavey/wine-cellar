# Wine Cellar App — Build Spec

## Overview
A personal wine cellar manager running on a Raspberry Pi as a set of Docker containers, accessible at `http://wine.local` on the local network. Features include inventory management, AI-powered label scanning, and sommelier-style dinner pairing suggestions.

---

## Architecture

```
[Browser] → http://wine.local
               ↓
         [Nginx container]        ← reverse proxy
         /                ↓
    /api/*           static files
         ↓
  [FastAPI container]
         ↓
  [SQLite volume]
```

### Containers
| Container | Image | Role |
|---|---|---|
| `nginx` | `nginx:alpine` | Reverse proxy, serves frontend static files |
| `api` | Custom (Python 3.12-slim) | FastAPI backend |
| `db` | *(volume, not a container)* | SQLite file on a named Docker volume |

No separate database container needed — SQLite lives on a mounted volume accessed directly by the API container.

---

## Repository Layout

```
wine-cellar/
├── docker-compose.yml
├── nginx/
│   └── wine.local.conf        # Nginx server block
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── main.py                # FastAPI app + routes
│   ├── models.py              # SQLAlchemy models
│   └── schema.py              # Pydantic schemas
└── frontend/
    ├── Dockerfile
    ├── package.json
    ├── vite.config.ts
    └── src/
        └── App.tsx            # React app (adapted from existing JSX)
```

---

## Docker Compose

- **`api`** — builds from `./backend`, mounts SQLite volume, exposes port 8000 internally, reads `ANTHROPIC_API_KEY` from `.env`
- **`frontend`** — builds from `./frontend` (Vite build), outputs static files to a shared volume
- **`nginx`** — mounts the shared static volume, proxies `/api/*` to the `api` container, serves frontend at `/`
- All containers on a shared `wine-net` bridge network
- SQLite data on a named volume `wine-db` for persistence across rebuilds
- `.env` file (gitignored) holds secrets

---

## Nginx — `wine.local`

```nginx
server {
    listen 80;
    server_name wine.local;

    location /api/ {
        proxy_pass http://api:8000/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    location / {
        root /usr/share/nginx/html;
        try_files $uri $uri/ /index.html;
    }
}
```

> **Local DNS note:** The Pi runs `dnsmasq` and the router points to it for DNS. Add the following to `/etc/dnsmasq.conf` (or a file in `/etc/dnsmasq.d/`):
> ```
> address=/wine.local/<Pi IP>
> ```
> Then restart dnsmasq: `sudo systemctl restart dnsmasq`. All devices on the network will resolve `wine.local` automatically — no per-device `/etc/hosts` edits needed.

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

## Deployment on Raspberry Pi

```bash
# 1. Clone repo onto Pi
git clone ... && cd wine-cellar

# 2. Create .env
echo "ANTHROPIC_API_KEY=sk-..." > .env

# 3. Build and start
docker compose up -d --build

# 4. On each client machine (or router DNS):
#    Add:  <Pi IP>  wine.local
```

### Pi-specific notes
- Use `linux/arm64` or `linux/arm/v7` base images, or add `platform: linux/arm64` to compose
- Vite frontend build happens inside Docker (multi-stage build) — no Node needed on the Pi itself
- SQLite is sufficient for a single-user household app; no need for Postgres

---

## Future Considerations
- **HTTPS** — add a self-signed cert to Nginx, or use Caddy instead for automatic cert management
- **Auth** — basic HTTP auth in Nginx is sufficient for household use
- **Backup** — simple cron job to copy the SQLite volume to cloud storage
- **Other apps** — when new services are added to the Pi, add them as new containers and new `server_name` blocks in Nginx (e.g. `photos.local`, `media.local`)
