#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT_DIR="$PROJECT_ROOT/release-dist"
MAC_STAGE="$OUT_DIR/Towa-macOS"
WIN_STAGE="$OUT_DIR/Towa-Windows"
ICON_SRC="$PROJECT_ROOT/client/public/icon-512.png"
CLOUD_URL="https://1cscar.github.io/aether-wealth/"
VERSION="1.5.3"

if [[ ! -f "$ICON_SRC" ]]; then
  echo "Missing icon source: $ICON_SRC" >&2
  exit 1
fi

rm -rf "$OUT_DIR"
mkdir -p "$MAC_STAGE" "$WIN_STAGE"

# 1. Generate macOS .icns (native iconutil on macOS, pure Python on Linux) and Windows .ico
APP_DIR="$MAC_STAGE/Towa.app"
mkdir -p "$APP_DIR/Contents/MacOS" "$APP_DIR/Contents/Resources"
ICONSET_DIR="$OUT_DIR/Towa.iconset"
mkdir -p "$ICONSET_DIR"

python3 - "$ICON_SRC" "$ICONSET_DIR" "$WIN_STAGE/Towa.ico" "$APP_DIR/Contents/Resources/AppIcon.icns" << 'PYEOF'
import io
import os
import struct
import sys
from PIL import Image

icon_src, iconset_dir, ico_out, icns_out = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
src = Image.open(icon_src).convert("RGBA")

iconset_specs = [
    ("icon_16x16.png", 16),
    ("icon_16x16@2x.png", 32),
    ("icon_32x32.png", 32),
    ("icon_32x32@2x.png", 64),
    ("icon_128x128.png", 128),
    ("icon_128x128@2x.png", 256),
    ("icon_256x256.png", 256),
    ("icon_256x256@2x.png", 512),
    ("icon_512x512.png", 512),
    ("icon_512x512@2x.png", 1024),
]

png_by_size = {}
for filename, size in iconset_specs:
    if size not in png_by_size:
        resized = src.resize((size, size), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        resized.save(buf, format="PNG")
        png_by_size[size] = buf.getvalue()
    with open(os.path.join(iconset_dir, filename), "wb") as f:
        f.write(png_by_size[size])

# Always build standard PNG-chunk .icns via Python so Linux runners without /usr/bin/iconutil work identically
icns_chunks_spec = [
    (b"icp4", 16),
    (b"ic11", 32),
    (b"icp5", 32),
    (b"ic12", 64),
    (b"icp6", 64),
    (b"ic07", 128),
    (b"ic13", 256),
    (b"ic08", 256),
    (b"ic14", 512),
    (b"ic09", 512),
    (b"ic10", 1024),
]
chunks = bytearray()
for chunk_type, size in icns_chunks_spec:
    data = png_by_size[size]
    chunks.extend(chunk_type)
    chunks.extend(struct.pack(">I", 8 + len(data)))
    chunks.extend(data)

with open(icns_out, "wb") as f:
    f.write(b"icns")
    f.write(struct.pack(">I", 8 + len(chunks)))
    f.write(chunks)

src.save(
    ico_out,
    format="ICO",
    sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
)
PYEOF

# 2. Build macOS Towa.app bundle with native AppIcon.icns (prefer native iconutil on macOS when available)
if [[ -x /usr/bin/iconutil && "${FORCE_PYTHON_ICNS:-0}" != "1" ]]; then
  /usr/bin/iconutil -c icns "$ICONSET_DIR" -o "$APP_DIR/Contents/Resources/AppIcon.icns"
fi
rm -rf "$ICONSET_DIR"

cat > "$APP_DIR/Contents/Info.plist" << EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>Towa</string>
  <key>CFBundleDisplayName</key>
  <string>Towa</string>
  <key>CFBundleIdentifier</key>
  <string>io.github.1cscar.towa</string>
  <key>CFBundleVersion</key>
  <string>${VERSION}</string>
  <key>CFBundleShortVersionString</key>
  <string>${VERSION}</string>
  <key>CFBundleExecutable</key>
  <string>Towa</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>LSUIElement</key>
  <true/>
</dict>
</plist>
EOF

cat > "$APP_DIR/Contents/MacOS/Towa" << EOF
#!/usr/bin/env bash
open "${CLOUD_URL}"
EOF
chmod +x "$APP_DIR/Contents/MacOS/Towa"

cat > "$MAC_STAGE/Install-Towa-macOS.command" << EOF
#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="\$(cd "\$(dirname "\$0")" && pwd)"
SRC_APP="\$SCRIPT_DIR/Towa.app"
DEST_APP="\$HOME/Desktop/Towa.app"

rm -f "\$HOME/Desktop/Towa.webloc" "\$HOME/Desktop/AetherWealth.webloc"
rm -rf "\$DEST_APP"
cp -R "\$SRC_APP" "\$DEST_APP"
xattr -dr com.apple.quarantine "\$DEST_APP" 2>/dev/null || true
touch "\$DEST_APP"
echo "已在桌面建立具備原生圖示的 Towa.app，正在開啟雲端網頁版..."
open "\$DEST_APP"
EOF
chmod +x "$MAC_STAGE/Install-Towa-macOS.command"

cat > "$MAC_STAGE/README.txt" << EOF
Towa 雲端網頁版 · macOS 桌面捷徑包 (v${VERSION})

使用方式：
1. 雙擊「Install-Towa-macOS.command」（若系統提示未識別開發者，請右鍵 → 打開），
   即會在「桌面」建立具備 Towa 圖示的「Towa.app」並自動開啟系統網頁。
2. 也可直接將「Towa.app」拖曳到桌面、應用程式或 Dock，日後雙擊即可開啟。
3. 系統免安裝、無須任何背景程式：可不登入直接使用，或以 GitHub 登入跨裝置同步與啟用手機端連結。
EOF

(cd "$MAC_STAGE" && zip -qry "$OUT_DIR/Towa-macOS.zip" .)
echo "Created $OUT_DIR/Towa-macOS.zip"

# 3. Build Windows Shortcut Installer with strict CRLF, ASCII filenames, OneDrive Desktop & .ico support
python3 - "$WIN_STAGE" "$CLOUD_URL" "$VERSION" << 'PYEOF'
import os
import sys

win_stage, cloud_url, version = sys.argv[1], sys.argv[2], sys.argv[3]

bat_content = (
    "@echo off\r\n"
    "echo Installing Towa Desktop Shortcut...\r\n"
    'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Install-Towa.ps1"\r\n'
    "if errorlevel 1 (\r\n"
    "  echo.\r\n"
    "  echo Shortcut installation failed. Press any key to exit...\r\n"
    "  pause >nul\r\n"
    "  exit /b 1\r\n"
    ")\r\n"
)

ps1_content = (
    "$ErrorActionPreference = 'Stop'\r\n"
    "\r\n"
    "$desktop = [Environment]::GetFolderPath('Desktop')\r\n"
    "if ([string]::IsNullOrWhiteSpace($desktop)) {\r\n"
    "  $desktop = Join-Path $env:USERPROFILE 'Desktop'\r\n"
    "}\r\n"
    "if (-not (Test-Path -LiteralPath $desktop)) {\r\n"
    "  New-Item -ItemType Directory -Path $desktop -Force | Out-Null\r\n"
    "}\r\n"
    "\r\n"
    "$iconDir = Join-Path $env:LOCALAPPDATA 'Towa'\r\n"
    "New-Item -ItemType Directory -Path $iconDir -Force | Out-Null\r\n"
    "$iconSrc = Join-Path $PSScriptRoot 'Towa.ico'\r\n"
    "$iconDest = Join-Path $iconDir 'Towa.ico'\r\n"
    "Copy-Item -LiteralPath $iconSrc -Destination $iconDest -Force\r\n"
    "\r\n"
    "foreach ($legacy in @('Towa.url', 'AetherWealth.url', 'AetherWealth.lnk')) {\r\n"
    "  $legacyPath = Join-Path $desktop $legacy\r\n"
    "  if (Test-Path -LiteralPath $legacyPath) {\r\n"
    "    Remove-Item -LiteralPath $legacyPath -Force -ErrorAction SilentlyContinue\r\n"
    "  }\r\n"
    "}\r\n"
    "\r\n"
    "$wsh = New-Object -ComObject WScript.Shell\r\n"
    "$desktopLnk = Join-Path $desktop 'Towa.lnk'\r\n"
    "$shortcut = $wsh.CreateShortcut($desktopLnk)\r\n"
    "$shortcut.TargetPath = (Join-Path $env:SystemRoot 'explorer.exe')\r\n"
    f"$shortcut.Arguments = '{cloud_url}'\r\n"
    "$shortcut.WorkingDirectory = $iconDir\r\n"
    "$shortcut.IconLocation = \"$iconDest,0\"\r\n"
    "$shortcut.Description = 'Towa Cloud Portfolio'\r\n"
    "$shortcut.Save()\r\n"
    "\r\n"
    "$programs = [Environment]::GetFolderPath('Programs')\r\n"
    "if (-not [string]::IsNullOrWhiteSpace($programs) -and (Test-Path -LiteralPath $programs)) {\r\n"
    "  $menuLnk = Join-Path $programs 'Towa.lnk'\r\n"
    "  $menuShortcut = $wsh.CreateShortcut($menuLnk)\r\n"
    "  $menuShortcut.TargetPath = (Join-Path $env:SystemRoot 'explorer.exe')\r\n"
    f"  $menuShortcut.Arguments = '{cloud_url}'\r\n"
    "  $menuShortcut.WorkingDirectory = $iconDir\r\n"
    "  $menuShortcut.IconLocation = \"$iconDest,0\"\r\n"
    "  $menuShortcut.Description = 'Towa Cloud Portfolio'\r\n"
    "  $menuShortcut.Save()\r\n"
    "}\r\n"
    "\r\n"
    "$ie4u = Join-Path $env:SystemRoot 'System32\\ie4uinit.exe'\r\n"
    "if (Test-Path -LiteralPath $ie4u) {\r\n"
    "  Start-Process -FilePath $ie4u -ArgumentList '-show' -WindowStyle Hidden -ErrorAction SilentlyContinue\r\n"
    "}\r\n"
    "\r\n"
    'Write-Host "Towa desktop shortcut created at: $desktopLnk" -ForegroundColor Green\r\n'
    f"Start-Process '{cloud_url}'\r\n"
    "Start-Sleep -Seconds 2\r\n"
)

readme_content = (
    f"Towa 雲端網頁版 · Windows 桌面捷徑包 (v{version})\r\n"
    "\r\n"
    "使用方式：\r\n"
    "1. 請先將整包 ZIP 解壓縮到任意資料夾。\r\n"
    "2. 雙擊「Install-Towa.bat」，系統將自動偵測桌面路徑（包含 OneDrive 桌面）並安裝具備 Towa 專屬圖示的「Towa」桌面與開始功能表捷徑，同時開啟 Towa 雲端網頁版。\r\n"
    "3. 系統為純雲端網頁版，無須安裝 Node.js 或任何背景程式；可免登入使用或登入 GitHub 跨裝置同步。\r\n"
)

with open(os.path.join(win_stage, "Install-Towa.bat"), "wb") as f:
    f.write(bat_content.encode("ascii"))

with open(os.path.join(win_stage, "Install-Towa.ps1"), "wb") as f:
    f.write(ps1_content.encode("utf-8-sig"))

with open(os.path.join(win_stage, "README.txt"), "wb") as f:
    f.write(readme_content.encode("utf-8-sig"))
PYEOF

(cd "$WIN_STAGE" && zip -qry "$OUT_DIR/Towa-Windows.zip" .)
echo "Created $OUT_DIR/Towa-Windows.zip"
