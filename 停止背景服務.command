#!/usr/bin/env bash
PID_FILE="$HOME/Library/Application Support/AetherWealth/server.pid"
STOPPED=0
if [ -f "$PID_FILE" ]; then
  PID="$(cat "$PID_FILE")"
  kill "$PID" 2>/dev/null && STOPPED=1 || true
  rm -f "$PID_FILE"
fi
PORT_PIDS="$(lsof -ti tcp:4000 2>/dev/null || true)"
if [ -n "$PORT_PIDS" ]; then
  kill $PORT_PIDS 2>/dev/null && STOPPED=1 || true
fi
echo $([ "$STOPPED" -eq 1 ] && echo "AetherWealth 背景服務已停止。" || echo "目前沒有執行中的背景服務。")
