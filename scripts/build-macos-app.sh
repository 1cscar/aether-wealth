#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
APP_DIR="${1:-$PROJECT_ROOT/AetherWealth.app}"
CONTENTS_DIR="$APP_DIR/Contents"
MACOS_DIR="$CONTENTS_DIR/MacOS"
RES_DIR="$CONTENTS_DIR/Resources"
EMBED_APP_DIR="$RES_DIR/app"
SRC_ICON="$PROJECT_ROOT/client/public/icon-512.png"

echo "Building portable macOS app bundle at: $APP_DIR"
rm -rf "$APP_DIR"
mkdir -p "$MACOS_DIR" "$RES_DIR" "$EMBED_APP_DIR/server" "$EMBED_APP_DIR/client"

# 1. Generate .icns icon from 512x512 PNG
ICONSET_DIR="$(mktemp -d)/AppIcon.iconset"
mkdir -p "$ICONSET_DIR"
sips -z 16 16     "$SRC_ICON" --out "$ICONSET_DIR/icon_16x16.png" >/dev/null
sips -z 32 32     "$SRC_ICON" --out "$ICONSET_DIR/icon_16x16@2x.png" >/dev/null
sips -z 32 32     "$SRC_ICON" --out "$ICONSET_DIR/icon_32x32.png" >/dev/null
sips -z 64 64     "$SRC_ICON" --out "$ICONSET_DIR/icon_32x32@2x.png" >/dev/null
sips -z 128 128   "$SRC_ICON" --out "$ICONSET_DIR/icon_128x128.png" >/dev/null
sips -z 256 256   "$SRC_ICON" --out "$ICONSET_DIR/icon_128x128@2x.png" >/dev/null
sips -z 256 256   "$SRC_ICON" --out "$ICONSET_DIR/icon_256x256.png" >/dev/null
sips -z 512 512   "$SRC_ICON" --out "$ICONSET_DIR/icon_256x256@2x.png" >/dev/null
sips -z 512 512   "$SRC_ICON" --out "$ICONSET_DIR/icon_512x512.png" >/dev/null
cp "$SRC_ICON" "$ICONSET_DIR/icon_512x512@2x.png"

iconutil -c icns "$ICONSET_DIR" -o "$RES_DIR/AppIcon.icns"
rm -rf "$(dirname "$ICONSET_DIR")"

# 2. Copy self-contained production server + built client (never copy server/data or credentials!)
cp -R "$PROJECT_ROOT/server/dist" "$EMBED_APP_DIR/server/dist"
cp "$PROJECT_ROOT/server/package.json" "$EMBED_APP_DIR/server/package.json"
cp -R "$PROJECT_ROOT/client/dist" "$EMBED_APP_DIR/client/dist"

if [ -d "$PROJECT_ROOT/server/node_modules" ]; then
  npm --prefix "$EMBED_APP_DIR/server" install --omit=dev --silent >/dev/null 2>&1 || cp -R "$PROJECT_ROOT/server/node_modules" "$EMBED_APP_DIR/server/node_modules"
else
  npm --prefix "$EMBED_APP_DIR/server" install --omit=dev --silent
fi

# 3. Write Info.plist (v1.1.0)
cat > "$CONTENTS_DIR/Info.plist" << 'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>zh_TW</string>
  <key>CFBundleExecutable</key>
  <string>AetherWealth</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundleIdentifier</key>
  <string>com.aetherwealth.desktop</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>AetherWealth</string>
  <key>CFBundleDisplayName</key>
  <string>AetherWealth</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.1.2</string>
  <key>CFBundleVersion</key>
  <string>4</string>
  <key>LSMinimumSystemVersion</key>
  <string>12.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
EOF

# 4. Write Zero-Config Desktop App Launcher Executable (auto-provisions portable Node v22 if missing)
cat > "$MACOS_DIR/AetherWealth" << 'EOF'
#!/usr/bin/env bash
export PATH="/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"

BUNDLE_RES_DIR="$(cd "$(dirname "$0")/../Resources" && pwd)"
APP_ROOT="$BUNDLE_RES_DIR/app"
DATA_DIR="$HOME/Library/Application Support/AetherWealth"
RUNTIME_NODE="$DATA_DIR/runtime/node/bin/node"
mkdir -p "$DATA_DIR"
export AETHER_DATA_DIR="$DATA_DIR"

check_node_ver() {
  local bin="$1"
  [ -x "$bin" ] || return 1
  local maj
  maj="$("$bin" -p "parseInt(process.versions.node.split('.')[0], 10)" 2>/dev/null || echo 0)"
  [ "$maj" -ge 22 ]
}

NODE_BIN=""
for candidate in "$RUNTIME_NODE" "$(command -v node || true)" "/usr/local/bin/node" "/opt/homebrew/bin/node"; do
  if [ -n "$candidate" ] && check_node_ver "$candidate"; then
    NODE_BIN="$candidate"
    break
  fi
done

if [ -z "$NODE_BIN" ]; then
  ARCH="$(uname -m)"
  NODE_ARCH="x64"
  if [ "$ARCH" = "arm64" ]; then
    NODE_ARCH="arm64"
  fi
  NODE_VER="v22.14.0"
  TAR_NAME="node-${NODE_VER}-darwin-${NODE_ARCH}.tar.gz"
  TMP_TAR="$DATA_DIR/runtime/${TAR_NAME}"
  mkdir -p "$DATA_DIR/runtime/node"
  curl -fsSL "https://nodejs.org/dist/${NODE_VER}/${TAR_NAME}" -o "$TMP_TAR"
  tar -xzf "$TMP_TAR" -C "$DATA_DIR/runtime/node" --strip-components=1
  rm -f "$TMP_TAR"
  NODE_BIN="$RUNTIME_NODE"
fi

if ! check_node_ver "$NODE_BIN"; then
  osascript -e 'display alert "啟動失敗" message "無法自動取得 Node.js v22 執行環境，請檢查網路連線。"'
  exit 1
fi

PORT=4000
URL="http://localhost:$PORT"
HEALTH_URL="http://127.0.0.1:$PORT/health"

if ! curl -sf "$HEALTH_URL" >/dev/null 2>&1; then
  cd "$APP_ROOT/server"
  nohup "$NODE_BIN" "$APP_ROOT/server/dist/index.js" > "$DATA_DIR/server.log" 2>&1 &
  echo $! > "$DATA_DIR/server.pid"

  for _ in $(seq 1 45); do
    if curl -sf "$HEALTH_URL" >/dev/null 2>&1; then
      break
    fi
    sleep 0.2
  done
fi

if [ -d "/Applications/Google Chrome.app" ]; then
  open -na "Google Chrome" --args --app="$URL" --new-window
elif [ -d "/Applications/Microsoft Edge.app" ]; then
  open -na "Microsoft Edge" --args --app="$URL" --new-window
else
  open "$URL"
fi
EOF
chmod +x "$MACOS_DIR/AetherWealth"

cat > "$PROJECT_ROOT/開啟瀏覽器連結.command" << 'EOF'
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
EOF
chmod +x "$PROJECT_ROOT/開啟瀏覽器連結.command"

cat > "$PROJECT_ROOT/停止背景服務.command" << 'EOF'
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
EOF
chmod +x "$PROJECT_ROOT/停止背景服務.command"

echo "Portable macOS app ready at $APP_DIR"
