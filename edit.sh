#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
if [ -f "$SCRIPT_DIR/.env" ]; then
    set -a
    # shellcheck disable=SC1091
    . "$SCRIPT_DIR/.env"
    set +a
fi

MODE="safe"
TARGET="${PI_HOST:-looking-glass}"

if [ "${1:-}" = "--live" ]; then
    MODE="live"
    shift
fi

if [ "${1:-}" != "" ]; then
    TARGET="$1"
    shift
fi

if [ "$#" -ne 0 ]; then
    echo "Usage: $0 [--live] [target]"
    exit 1
fi

ssh "$TARGET" -t "MODE='$MODE' bash -lc '
set -euo pipefail
cd /var/www/wine-cellar

API_CONTAINER=\$(sudo docker compose ps -q api)
if [ -z \"\$API_CONTAINER\" ]; then
    echo \"Could not find api container from docker compose.\"
    exit 1
fi

if [ \"\$MODE\" = \"safe\" ]; then
    DATA_VOLUME=\$(sudo docker inspect -f \"{{range .Mounts}}{{if eq .Destination \\\"/data\\\"}}{{.Source}}{{end}}{{end}}\" \"\$API_CONTAINER\")
    if [ -z \"\$DATA_VOLUME\" ]; then
        echo \"Could not resolve /data Docker volume from api container.\"
        exit 1
    fi

    cleanup() {
        sudo docker compose start api >/dev/null
    }
    trap cleanup EXIT

    sudo docker compose stop api >/dev/null

    sudo docker run --rm -it -v \"\$DATA_VOLUME:/data\" alpine:3.20 \
        sh -lc \"apk add --no-cache sqlite >/dev/null && exec sqlite3 /data/wines.db\"
else
    sudo docker run --rm -it --volumes-from \"\$API_CONTAINER\" alpine:3.20 \
        sh -lc \"apk add --no-cache sqlite >/dev/null && exec sqlite3 /data/wines.db\"
fi
'"
