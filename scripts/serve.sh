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
keep backend "$ROOT/backend" uv run uvicorn app:app --port 8765 &
# uvicorn --reload hangs on Windows here, so restart the backend ourselves when its code changes
(last=$(stat -c %Y "$ROOT"/backend/*.py | sort -n | tail -1)
 while sleep 3; do
   now=$(stat -c %Y "$ROOT"/backend/*.py | sort -n | tail -1)
   if [ "$now" != "$last" ]; then
     last=$now
     pid=$(netstat -ano | grep ":8765 .*LISTENING" | awk '{print $NF}' | head -1)
     [ -n "$pid" ] && taskkill //PID "$pid" //T //F >/dev/null 2>&1 && echo "$(date '+%F %T') code changed, backend restarted" >> "$ROOT/logs/backend.log"
   fi
 done) &
keep ngrok "$ROOT" ngrok http 127.0.0.1:8765 --url "$DOMAIN" --log stdout &
echo "Batchready: https://$DOMAIN  (logs in $ROOT/logs)"
wait
