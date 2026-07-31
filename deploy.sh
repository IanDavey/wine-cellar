#!/usr/bin/env bash

set -e

TARGET=$1
if [ -z "$TARGET" ]; then
    TARGET="looking-glass"
fi

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
rsync -av --filter=':- .gitignore' --exclude='.git' "$SCRIPT_DIR/" $TARGET:/var/www/wine-cellar/
ssh $TARGET -t 'cd /var/www/wine-cellar && sudo docker compose up --build -d'

