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

# 2. Build portable Windows package (Zero-config auto-bootstraps Node v22 if missing)
cp -R "$PROJECT_ROOT/server/dist" "$WIN_STAGE/app/server/dist"
cp "$PROJECT_ROOT/server/package.json" "$WIN_STAGE/app/server/package.json"
cp -R "$PROJECT_ROOT/client/dist" "$WIN_STAGE/app/client/dist"
npm --prefix "$WIN_STAGE/app/server" install --omit=dev --silent >/dev/null 2>&1

cat > "$WIN_STAGE/啟動-AetherWealth.bat" << 'EOF'
@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
set "BASE_DIR=%~dp0"
set "DATA_DIR=%APPDATA%\AetherWealth"
if not exist "%DATA_DIR%" mkdir "%DATA_DIR%"
set "AETHER_DATA_DIR=%DATA_DIR%"
set "RUNTIME_NODE=%DATA_DIR%\runtime\node\node.exe"
set "NODE_BIN="

if exist "%RUNTIME_NODE%" (
  set "NODE_BIN=%RUNTIME_NODE%"
) else (
  for /f "delims=" %%i in ('where node 2^>nul') do (
    for /f "delims=" %%v in ('"%%i" -p "parseInt(process.versions.node.split('.')[0], 10)" 2^>nul') do (
      if %%v GEQ 22 (
        set "NODE_BIN=%%i"
        goto :node_ready
      )
    )
  )
)

:node_ready
if "%NODE_BIN%"=="" (
  echo [首次啟動] 正在自動下載可攜版 Node.js 執行環境，無須任何手動設定...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "New-Item -ItemType Directory -Force -Path '%DATA_DIR%\runtime' | Out-Null; $zip='%DATA_DIR%\runtime\node.zip'; Invoke-WebRequest -Uri 'https://nodejs.org/dist/v22.14.0/node-v22.14.0-win-x64.zip' -OutFile $zip; Expand-Archive -Path $zip -DestinationPath '%DATA_DIR%\runtime' -Force; Remove-Item $zip; Move-Item -Path '%DATA_DIR%\runtime\node-v22.14.0-win-x64' -Destination '%DATA_DIR%\runtime\node' -Force"
  set "NODE_BIN=%RUNTIME_NODE%"
)

if not exist "%NODE_BIN%" (
  echo [錯誤] 無法取得執行環境，請檢查網路後重試。
  pause
  exit /b 1
)

powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:4000/health' -UseBasicParsing -TimeoutSec 1; exit 0 } catch { exit 1 }"
if errorlevel 1 (
  start "AetherWealth Server" /min cmd /c "set AETHER_DATA_DIR=%DATA_DIR% && cd /d ""%BASE_DIR%app\server"" && ""%NODE_BIN%"" dist\index.js > ""%DATA_DIR%\server.log"" 2>&1"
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
AetherWealth Windows 可攜桌面版 (v1.1.1)
=========================================
1. 下載解壓後直接雙擊「AetherWealth-靜默啟動.vbs」或「啟動-AetherWealth.bat」即可開啟，無須任何設定。
   （若電腦尚未安裝 Node.js v22+，首次啟動時會自動下載官方可攜版執行環境。）
2. 本機帳號、密碼與資產資料庫皆安全儲存於 %APPDATA%\AetherWealth\（絕不公開）。
3. 日後有新版本發佈時，系統將提示「更新至新版本」，點擊即可自動下載更新並重啟。
EOF

(cd "$OUT_DIR" && zip -qry "$OUT_DIR/AetherWealth-Windows.zip" "AetherWealth-Windows")
echo "Created $OUT_DIR/AetherWealth-Windows.zip"
