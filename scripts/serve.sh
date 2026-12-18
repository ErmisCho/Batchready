#!/usr/bin/env bash
# Keep Batchready public: backend (auto-reload on code changes), frontend (rebuild on save),
# and the ngrok tunnel on the fixed domain. Each part is restarted if it exits.
# Usage: bash scripts/serve.sh        (Ctrl+C stops everything)
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DOMAIN="${NGROK_DOMAIN:-capital-rhyme-manmade.ngrok-free.dev}"
export UV_PROJECT_ENVIRONMENT="$ROOT/.venv"
mkdir -p "$ROOT/logs"

keep() {  # keep <name> <dir> <command...>: rerun the command whenever it exits
  local name=$1 dir=$2; shift 2
  while true; do
    (cd "$dir" && "$@") >> "$ROOT/logs/$name.log" 2>&1
    echo "$(date '+%F %T') $name exited, restarting in 3 s" >> "$ROOT/logs/$name.log"
    sleep 3
  done
}

trap 'kill 0' EXIT
keep frontend "$ROOT/frontend" npx vite build --watch &
keep backend "$ROOT/backend" uv run uvicorn app:app --port 8765 --reload --reload-dir . &
keep ngrok "$ROOT" ngrok http 8765 --url "$DOMAIN" --log stdout &
echo "Batchready: https://$DOMAIN  (logs in $ROOT/logs)"
wait
