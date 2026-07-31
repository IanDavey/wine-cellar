#!/usr/bin/env bash

set -e

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
if [ -f "$SCRIPT_DIR/.env" ]; then
    set -a
    # shellcheck disable=SC1091
    . "$SCRIPT_DIR/.env"
    set +a
fi

TARGET="${1:-${PI_HOST:-looking-glass}}"

rsync -av --filter=':- .gitignore' --exclude='.git' "$SCRIPT_DIR/" $TARGET:/var/www/wine-cellar/
ssh $TARGET -t 'cd /var/www/wine-cellar && sudo docker compose up --build -d'
