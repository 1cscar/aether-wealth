#!/usr/bin/env bash
export PATH="/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
PROJECT_ROOT="$(cd "$(dirname "$0")" && pwd)"
NODE_BIN="$(command -v node || echo /usr/local/bin/node)"
DATA_DIR="$HOME/Library/Application Support/AetherWealth"
mkdir -p "$DATA_DIR"
export AETHER_DATA_DIR="$DATA_DIR"

if ! curl -sf "http://127.0.0.1:4000/health" >/dev/null 2>&1; then
  cd "$PROJECT_ROOT/server"
  nohup "$NODE_BIN" "$PROJECT_ROOT/server/dist/index.js" > "$DATA_DIR/server.log" 2>&1 &
  echo $! > "$DATA_DIR/server.pid"
  for _ in $(seq 1 40); do
    curl -sf "http://127.0.0.1:4000/health" >/dev/null 2>&1 && break
    sleep 0.2
  done
fi
open "http://localhost:4000"
