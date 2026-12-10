#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT_DIR="$PROJECT_ROOT/release-dist"
MAC_STAGE="$OUT_DIR/AetherWealth-macOS"
WIN_STAGE="$OUT_DIR/AetherWealth-Windows"
CLOUD_URL="https://1cscar.github.io/aether-wealth/"

rm -rf "$OUT_DIR"
mkdir -p "$MAC_STAGE" "$WIN_STAGE"

# 1. macOS Desktop Shortcut Package
cat > "$MAC_STAGE/AetherWealth.webloc" << EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>URL</key>
  <string>${CLOUD_URL}</string>
</dict>
</plist>
EOF

cat > "$MAC_STAGE/建立桌面捷徑.command" << EOF
#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="\$(cd "\$(dirname "\$0")" && pwd)"
cp "\$SCRIPT_DIR/AetherWealth.webloc" "\$HOME/Desktop/AetherWealth.webloc"
echo "已在桌面建立 AetherWealth.webloc 捷徑，正在開啟雲端網頁版..."
open "${CLOUD_URL}"
EOF
chmod +x "$MAC_STAGE/建立桌面捷徑.command"

cat > "$MAC_STAGE/使用說明.txt" << EOF
AetherWealth 雲端網頁版 · macOS 桌面捷徑包 (v1.3.1)

使用方式：
1. 雙擊「建立桌面捷徑.command」（若系統提示未識別開發者，請右鍵 → 打開），
   即會在您的「桌面」自動建立「AetherWealth.webloc」並開啟系統網頁。
2. 也可直接將「AetherWealth.webloc」拖曳到桌面或 Dock，日後雙擊即可開啟。
3. 系統免安裝、無須任何背景程式：可不登入直接使用，或以 GitHub 登入跨裝置同步與啟用手機端連結。
EOF

(cd "$MAC_STAGE" && zip -qry "$OUT_DIR/AetherWealth-macOS.zip" .)
echo "Created $OUT_DIR/AetherWealth-macOS.zip"

# 2. Windows Desktop Shortcut Package
cat > "$WIN_STAGE/AetherWealth.url" << EOF
[InternetShortcut]
URL=${CLOUD_URL}
EOF

cat > "$WIN_STAGE/建立桌面捷徑.bat" << EOF
@echo off
chcp 65001 >nul
set "SRC=%~dp0AetherWealth.url"
set "DEST=%USERPROFILE%\Desktop\AetherWealth.url"
copy /Y "%SRC%" "%DEST%" >nul
echo 已於桌面建立 AetherWealth 雲端網頁捷徑！
start "" "${CLOUD_URL}"
EOF

cat > "$WIN_STAGE/使用說明.txt" << EOF
AetherWealth 雲端網頁版 · Windows 桌面捷徑包 (v1.3.1)

使用方式：
1. 解壓縮後雙擊「建立桌面捷徑.bat」，即會在您的 Windows 桌面建立「AetherWealth」捷徑並開啟系統網頁。
2. 也可直接把資料夾內的「AetherWealth.url」拖曳到桌面，日後雙擊即可啟動。
3. 系統為純雲端網頁版，無須安裝 Node.js 或任何背景程式；可免登入使用或登入 GitHub 同步手機端。
EOF

(cd "$WIN_STAGE" && zip -qry "$OUT_DIR/AetherWealth-Windows.zip" .)
echo "Created $OUT_DIR/AetherWealth-Windows.zip"
