#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
if [ -f "$SCRIPT_DIR/.env" ]; then
    set -a
    # shellcheck disable=SC1091
    . "$SCRIPT_DIR/.env"
    set +a
fi

TARGET="${1:-${PI_HOST:-looking-glass}}"
REMOTE_DIR="/var/www/wine-cellar"

rsync -av --filter=':- .gitignore' --exclude='.git' "$SCRIPT_DIR/" "${TARGET}:${REMOTE_DIR}/"

ssh "$TARGET" -t "cd '${REMOTE_DIR}' && sudo docker compose pull && sudo docker compose up -d"
