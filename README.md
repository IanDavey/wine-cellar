# Wine Cellar

Personal wine cellar manager with AI-powered label scanning and dinner pairing suggestions. Runs as Docker containers behind a Tailscale sidecar (Serve), typically on a Raspberry Pi or any Linux host with Docker.

Published multi-arch images (`linux/amd64`, `linux/arm64`): `ghcr.io/iandavey/wine-cellar`.

## Architecture

- **API**: FastAPI (Python 3.13) + SQLite — serves the REST API and the built React frontend as static files on port 8000
- **Tailscale sidecar (`ts-wine`)**: Joins your tailnet and uses [Tailscale Serve](https://tailscale.com/kb/1242/tailscale-serve) (`tailscale/serve.json`) to terminate HTTPS and proxy to the API. The API shares the sidecar’s network namespace (`network_mode: service:ts-wine`), so nothing is published on the LAN beyond the sidecar’s WireGuard UDP port.

If the host already runs `tailscaled` on UDP 41641, set `TS_UDP_PORT` to a free port (default `41642`).

**There is no app-level login.** Anyone who can reach the app can read and change the cellar and make Claude calls on your API key. Tailscale is the only access control, so keep the app on your tailnet: leave `AllowFunnel` set to `false` in `tailscale/serve.json`, and don't publish port 8000 or put the app behind a public reverse proxy.

## Quick start (pull prebuilt image)

1. Clone the repo (needed for `docker-compose.yml` and `tailscale/serve.json`):
   ```bash
   git clone https://github.com/IanDavey/wine-cellar.git && cd wine-cellar
   ```

2. Create `.env`:
   ```bash
   cp .env.example .env
   # set ANTHROPIC_API_KEY and TS_AUTHKEY (required)
   # set TS_HOSTNAME, TS_UDP_PORT, WINE_DATA_DIR as needed
   ```
   Create a Tailscale auth key at https://login.tailscale.com/admin/settings/keys.

3. Ensure the host data directory exists (default `/wines`) and Docker can use `/dev/net/tun`.

4. Pull and start:
   ```bash
   docker compose pull
   docker compose up -d
   ```

5. Open the MagicDNS URL for your node (e.g. `https://wine-cellar.<tailnet>.ts.net`).

Images are published on every push to `main` as `latest` and `YYYYMMDDTHHMMSSZ`. Pin a stamp with `IMAGE=ghcr.io/iandavey/wine-cellar:20260731T150603Z` if you like. The GHCR package must be public (or you must `docker login ghcr.io`) to pull.

### Build from source instead

```bash
docker compose up -d --build
```

## Configuration

| Variable | Default | Purpose |
|----------|---------|---------|
| `ANTHROPIC_API_KEY` | *(required)* | Claude API for scan / pairing / enrichment |
| `TS_AUTHKEY` | *(required)* | Tailscale auth key for the sidecar |
| `TS_HOSTNAME` | `wine-cellar` | Tailscale / MagicDNS node name |
| `TS_UDP_PORT` | `41642` | Sidecar WireGuard UDP port |
| `WINE_DATA_DIR` | `/wines` | Host path for SQLite (mounted at `/data`) |
| `IMAGE` | `ghcr.io/iandavey/wine-cellar:latest` | API image to pull |
| `PI_HOST` | `looking-glass` | SSH target for admin scripts only |
| `ENRICHMENT_WEB_SEARCH` | `true` | Web search during enrichment |

## Administration (maintainer)

Scripts source the repo `.env` if present. CLI `target` args override `PI_HOST`. Remote path is `/var/www/wine-cellar`.

| Script | Purpose |
|--------|---------|
| `./deploy.sh [target]` | rsync compose/config to the Pi, then `compose pull && up -d` |
| `./backup.sh <local-path> [target]` | Online SQLite `.backup` of `wines.db` |
| `./edit.sh [--live] [target]` | Open `sqlite3` on the remote DB (stops the API first unless `--live`) |

CI (`.github/workflows/publish.yml`) builds and pushes multi-arch images to GHCR on pushes to `main`.

## License

[BSD 3-Clause](LICENSE).
