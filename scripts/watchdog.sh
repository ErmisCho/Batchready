#!/usr/bin/env bash
# Restart a hung backend or tunnel; serve.sh's keep() loops bring the killed process back.
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; URL="https://capital-rhyme-manmade.ngrok-free.dev/api/healthz"; fails=0
pid_on() { netstat -ano | grep ":$1 .*LISTENING" | awk '{print $NF}' | head -1; }
while sleep 30; do
  if ! curl -sf -m 10 http://127.0.0.1:8765/api/healthz >/dev/null; then
    p=$(pid_on 8765); [ -n "$p" ] && taskkill //PID "$p" //T //F >/dev/null 2>&1
    echo "$(date '+%F %T') backend unhealthy, restarted" >> "$ROOT/logs/watchdog.log"; continue
  fi
  if curl -sf -m 15 -H "ngrok-skip-browser-warning: 1" "$URL" >/dev/null; then fails=0; else fails=$((fails+1)); fi
  if [ "$fails" -ge 2 ]; then
    p=$(pid_on 4040); [ -n "$p" ] && taskkill //PID "$p" //T //F >/dev/null 2>&1
    echo "$(date '+%F %T') tunnel unreachable, restarted" >> "$ROOT/logs/watchdog.log"; fails=0
  fi
done
