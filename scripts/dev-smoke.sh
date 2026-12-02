#!/usr/bin/env bash
# Proves the dev server renders a page: Vite's module runner under Bun is the one runtime nothing else in CI covers (docs/dev/04 §4.9). Port: DEV_SMOKE_PORT, default 5199.
set -euo pipefail
cd "$(dirname "$0")/.."

PORT="${DEV_SMOKE_PORT:-5199}"
LOG="$(mktemp)"

# Bound explicitly: Vite's default host resolves to ::1 on some machines, failing the check against a working server.
bun run dev --host 127.0.0.1 --port "$PORT" >"$LOG" 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT

# Ends once the server is up or dead, and gives up while it is still starting rather than hanging a CI job.
for _ in $(seq 1 60); do
  if ! kill -0 "$server" 2>/dev/null; then
    echo "The dev server exited before it served anything:" >&2
    cat "$LOG" >&2
    exit 1
  fi
  # Redirects followed: with no account /login sends to /setup, and either page proves a database handle; only a 500 or no answer fails.
  code=$(curl -sS -L -m 30 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/login" 2>>"$LOG" || true)
  echo "[smoke] /login -> ${code:-no answer}" >>"$LOG"
  if [ "$code" = "200" ]; then
    echo "▶ dev server rendered the login page on port $PORT"
    exit 0
  fi
  sleep 2
done

echo "The dev server never rendered the login page. Last state:" >&2
ss -ltnp 2>/dev/null | grep ":$PORT" >&2 || echo "[smoke] nothing listening on $PORT" >&2
cat "$LOG" >&2
exit 1
