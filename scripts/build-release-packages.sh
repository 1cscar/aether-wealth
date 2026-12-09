#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT_DIR="$PROJECT_ROOT/release-dist"
MAC_STAGE="$OUT_DIR/stage-mac"
WIN_STAGE="$OUT_DIR/AetherWealth-Windows"

rm -rf "$OUT_DIR"
mkdir -p "$MAC_STAGE" "$WIN_STAGE/app/server" "$WIN_STAGE/app/client"

# 1. Build portable macOS package (if on macOS)
if [ "$(uname -s)" = "Darwin" ]; then
  bash "$SCRIPT_DIR/build-macos-app.sh" "$MAC_STAGE/AetherWealth.app"
  cp -R "$MAC_STAGE/AetherWealth.app" "$PROJECT_ROOT/AetherWealth.app"
  cp "$PROJECT_ROOT/停止背景服務.command" "$MAC_STAGE/停止背景服務.command"
  (cd "$MAC_STAGE" && zip -qry "$OUT_DIR/AetherWealth-macOS.zip" "AetherWealth.app" "停止背景服務.command")
  echo "Created $OUT_DIR/AetherWealth-macOS.zip"
fi

# 2. Build portable Windows package (cross-platform pure JS + node:sqlite)
cp -R "$PROJECT_ROOT/server/dist" "$WIN_STAGE/app/server/dist"
cp "$PROJECT_ROOT/server/package.json" "$WIN_STAGE/app/server/package.json"
cp -R "$PROJECT_ROOT/client/dist" "$WIN_STAGE/app/client/dist"
npm --prefix "$WIN_STAGE/app/server" install --omit=dev --silent >/dev/null 2>&1

cat > "$WIN_STAGE/啟動-AetherWealth.bat" << 'EOF'
@echo off
chcp 65001 >nul
setlocal
set "BASE_DIR=%~dp0"
set "DATA_DIR=%APPDATA%\AetherWealth"
if not exist "%DATA_DIR%" mkdir "%DATA_DIR%"
set "AETHER_DATA_DIR=%DATA_DIR%"

where node >nul 2>nul
if errorlevel 1 (
  echo [錯誤] 找不到 Node.js，請先至 https://nodejs.org 安裝 Node.js v22.5 以上版本。
  pause
  exit /b 1
)

powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:4000/health' -UseBasicParsing -TimeoutSec 1; exit 0 } catch { exit 1 }"
if errorlevel 1 (
  start "AetherWealth Server" /min cmd /c "set AETHER_DATA_DIR=%DATA_DIR% && cd /d ""%BASE_DIR%app\server"" && node dist\index.js > ""%DATA_DIR%\server.log"" 2>&1"
  timeout /t 2 /nobreak >nul
)

set "CHROME_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME_EXE%" set "CHROME_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
set "EDGE_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE_EXE%" set "EDGE_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"

if exist "%CHROME_EXE%" (
  start "" "%CHROME_EXE%" --app=http://localhost:4000 --new-window
) else if exist "%EDGE_EXE%" (
  start "" "%EDGE_EXE%" --app=http://localhost:4000 --new-window
) else (
  start "" "http://localhost:4000"
)
EOF

cat > "$WIN_STAGE/AetherWealth-靜默啟動.vbs" << 'EOF'
Set WshShell = CreateObject("WScript.Shell")
strPath = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
WshShell.Run Chr(34) & strPath & "\啟動-AetherWealth.bat" & Chr(34), 0, False
EOF

cat > "$WIN_STAGE/停止背景服務.bat" << 'EOF'
@echo off
chcp 65001 >nul
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 4000 -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"
echo AetherWealth 背景服務已停止。
pause
EOF

cat > "$WIN_STAGE/使用說明.txt" << 'EOF'
AetherWealth Windows 可攜桌面版
================================
1. 請確認電腦已安裝 Node.js (v22.5 或以上，https://nodejs.org)。
2. 雙擊「AetherWealth-靜默啟動.vbs」或「啟動-AetherWealth.bat」即可開啟獨立桌面視窗。
3. 您的本機資產資料庫與加密登入檔將安全儲存於 %APPDATA%\AetherWealth\（不與程式夾混放）。
4. 登入相同的 GitHub 帳號即可與手機端連結（https://1cscar.github.io/aether-wealth/）防衝突同步。
EOF

(cd "$OUT_DIR" && zip -qry "$OUT_DIR/AetherWealth-Windows.zip" "AetherWealth-Windows")
echo "Created $OUT_DIR/AetherWealth-Windows.zip"
