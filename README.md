# Wine Cellar

Personal wine cellar manager with AI-powered label scanning and dinner pairing suggestions. Runs on a Raspberry Pi as Docker containers, accessible at `http://wine.local`.

## Architecture

- **API**: FastAPI + SQLite — serves the REST API and the built React frontend as static files
- **Nginx**: Pure reverse proxy — routes `wine.local` to the API container. Easy to add more domains later (e.g. `photos.local`)

## Setup

1. Clone onto the Pi:
   ```bash
   git clone <repo> && cd wine-cellar
   ```

2. Create `.env` with your Anthropic API key:
   ```bash
   cp .env.example .env
   # edit .env and add your key
   ```

3. Build and start:
   ```bash
   docker compose up -d --build
   ```

4. Set up local DNS. Add to `/etc/dnsmasq.conf` or `/etc/dnsmasq.d/wine.conf`:
   ```
   address=/wine.local/127.0.0.1
   ```
   Then restart dnsmasq:
   ```bash
   sudo systemctl restart dnsmasq
   ```

5. Open `http://wine.local` from any device on the network.

## Adding more services

Drop a new `.conf` file in `nginx/` for each domain:

```nginx
# nginx/photos.local.conf
server {
    listen 80;
    server_name photos.local;
    location / {
        proxy_pass http://photos:3000;
    }
}
```

Add the service to `docker-compose.yml` on the `wine-net` network, add a `dnsmasq` entry, and restart.
