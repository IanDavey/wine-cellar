# Wine Cellar

Personal wine cellar manager with AI-powered label scanning and dinner pairing suggestions. Runs on a Raspberry Pi as Docker containers, reachable on your Tailscale tailnet as `https://wine-cellar.<tailnet>.ts.net` (hostname `wine-cellar`).

## Architecture

- **API**: FastAPI + SQLite — serves the REST API and the built React frontend as static files on port 8000
- **Tailscale sidecar (`ts-wine`)**: Joins the Pi node to your tailnet and uses [Tailscale Serve](https://tailscale.com/kb/1242/tailscale-serve) (`tailscale/serve.json`) to terminate HTTPS and proxy to the API. The API container shares the sidecar’s network namespace (`network_mode: service:ts-wine`), so nothing is published on the LAN beyond the sidecar’s WireGuard UDP port.

The host Pi already runs `tailscaled` on UDP 41641; the sidecar uses a separate port (`TS_UDP_PORT`, default 41642) to avoid the conflict.

## Setup

1. Clone onto the Pi (or use `./deploy.sh` from a machine with SSH access — see below):
   ```bash
   git clone <repo> && cd wine-cellar
   ```

2. Create `.env` from the example:
   ```bash
   cp .env.example .env
   # add ANTHROPIC_API_KEY and a Tailscale auth key (TS_AUTHKEY)
   # optionally set PI_HOST, TS_UDP_PORT, WINE_DATA_DIR
   ```
   Create a reusable/ephemeral auth key at https://login.tailscale.com/admin/settings/keys.

3. Build and start:
   ```bash
   docker compose up -d --build
   ```

4. Open the MagicDNS URL for the `wine-cellar` node from any device on the tailnet (e.g. `https://wine-cellar.<tailnet>.ts.net`).

| Variable | Default | Purpose |
|----------|---------|---------|
| `PI_HOST` | `looking-glass` | SSH target for admin scripts |
| `TS_UDP_PORT` | `41642` | Sidecar WireGuard UDP port |
| `WINE_DATA_DIR` | `/wines` | Host path for SQLite (mounted at `/data` in the API) |

## Administration

Scripts source the repo `.env` if present. CLI `target` args override `PI_HOST`. Remote path is `/var/www/wine-cellar`.

| Script | Purpose |
|--------|---------|
| `./deploy.sh [target]` | rsync the repo to the Pi and `docker compose up --build -d` |
| `./backup.sh <local-path> [target]` | Online SQLite `.backup` of `wines.db` to a local file (or timestamped name inside a directory) |
| `./edit.sh [--live] [target]` | Open `sqlite3` on the remote DB (stops the API first unless `--live`) |
