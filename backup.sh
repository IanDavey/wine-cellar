#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
if [ -f "$SCRIPT_DIR/.env" ]; then
    set -a
    # shellcheck disable=SC1091
    . "$SCRIPT_DIR/.env"
    set +a
fi

if [ "$#" -lt 1 ] || [ "$#" -gt 2 ]; then
    echo "Usage: $0 <local-path> [target]" >&2
    echo "  local-path: file path, or existing directory (timestamped name)" >&2
    echo "  target:     SSH host (default: \$PI_HOST or looking-glass)" >&2
    exit 1
fi

LOCAL_PATH="$1"
TARGET="${2:-${PI_HOST:-looking-glass}}"

if [ -d "$LOCAL_PATH" ]; then
    LOCAL_PATH="${LOCAL_PATH%/}/wines-$(date +%Y%m%d-%H%M%S).db"
fi
mkdir -p "$(dirname "$LOCAL_PATH")"

REMOTE_NAME="wine-cellar-backup-$$.db"
REMOTE_PATH="/tmp/${REMOTE_NAME}"

ssh "$TARGET" -t "REMOTE_NAME='$REMOTE_NAME' bash -lc '
set -euo pipefail
cd /var/www/wine-cellar

API_CONTAINER=\$(sudo docker compose ps -q api)
if [ -z \"\$API_CONTAINER\" ]; then
    echo \"Could not find api container from docker compose.\" >&2
    exit 1
fi

sudo docker run --rm --volumes-from \"\${API_CONTAINER}:ro\" -v /tmp:/host alpine:3.20 \
    sh -c \"apk add --no-cache sqlite >/dev/null && sqlite3 /data/wines.db \\\".backup /host/\$REMOTE_NAME\\\" && chown \$(id -u):\$(id -g) /host/\$REMOTE_NAME\"
'"

scp "${TARGET}:${REMOTE_PATH}" "$LOCAL_PATH"
ssh "$TARGET" "rm -f ${REMOTE_PATH}"

SIZE=$(du -h "$LOCAL_PATH" | cut -f1)
echo "Backup saved to: $LOCAL_PATH ($SIZE)"
