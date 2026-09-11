# Claude Code Prompt

---

Build a personal wine cellar web app to run on a Raspberry Pi (ARM64) as Docker containers. Here is the full spec:

---

## Stack
- **Frontend:** React 18 + Vite (TypeScript), built in a multi-stage Docker image, static output served by Nginx
- **Backend:** FastAPI (Python 3.12) + SQLAlchemy + SQLite, running in its own container
- **Reverse proxy:** Nginx, routing `wine.local` — serves frontend static files and proxies `/api/*` to the FastAPI container
- **Orchestration:** Docker Compose with a `linux/arm64` platform target on all containers

---

## Repository Layout

```
wine-cellar/
├── docker-compose.yml
├── .env.example
├── nginx/
│   └── wine.local.conf
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── main.py
│   ├── models.py
│   └── schema.py
└── frontend/
    ├── Dockerfile             # multi-stage: node build → nginx static
    ├── package.json
    ├── vite.config.ts
    └── src/
        └── App.tsx
```

---

## Docker Compose

- Three services: `nginx`, `api`, `frontend` (frontend Dockerfile outputs static files copied into the nginx container via a multi-stage build, or a shared volume)
- Named volume `wine-db` mounted into `api` at `/data` for SQLite persistence
- All services on bridge network `wine-net`
- `api` reads `ANTHROPIC_API_KEY` from `.env`
- Nginx container exposes port 80

---

## Nginx — `wine.local.conf`

```nginx
server {
    listen 80;
    server_name wine.local;

    location /api/ {
        proxy_pass http://api:8000/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        # Required for SSE streaming:
        proxy_buffering off;
        proxy_cache off;
        proxy_set_header Connection '';
        proxy_http_version 1.1;
        chunked_transfer_encoding on;
    }

    location / {
        root /usr/share/nginx/html;
        try_files $uri $uri/ /index.html;
    }
}
```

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

1. Clone repo onto Pi
2. `cp .env.example .env` and add `ANTHROPIC_API_KEY`
3. `docker compose up -d --build`
4. Add to `/etc/dnsmasq.conf` or `/etc/dnsmasq.d/wine.conf`:
   ```
   address=/wine.local/127.0.0.1
   ```
   Then `sudo systemctl restart dnsmasq`
5. Open `http://wine.local` from any device on the network

---

## Notes
- SQLite is sufficient; do not introduce Postgres
- All containers should specify `platform: linux/arm64`
- The frontend Dockerfile should use a multi-stage build: stage 1 uses `node:20-alpine` to run `vite build`, stage 2 copies the `dist/` output into `nginx:alpine` at `/usr/share/nginx/html`
- Include a `.env.example` with `ANTHROPIC_API_KEY=` as a placeholder
- Include a `healthcheck` on the `api` container using `GET /health` (add that endpoint — returns `{"status": "ok"}`)
