# AetherWealth — 跨平台整合資產管理系統

整合 **台股、美股、加密貨幣** 0.2 秒（200ms）即時報價、**TradingView** 標的頭像、**純黑／白底**雙主題、**Lightsplit** 帳本串接，以及 **統一帳號本機加密儲存＋防衝突跨裝置同步** 的全端 PWA 桌面／行動應用程式。

## 立即使用方式

### 1. 下載電腦桌面版（macOS / Windows）
前往 [GitHub Releases](https://github.com/1cscar/aether-wealth/releases) 下載對應版本：
- **macOS (`AetherWealth-macOS.zip`)**：解壓後雙擊 `AetherWealth.app` 即可啟動獨立桌面視窗（需本機已安裝 Node.js v22.5+）。
- **Windows (`AetherWealth-Windows.zip`)**：解壓後雙擊 `AetherWealth-靜默啟動.vbs` 或 `啟動-AetherWealth.bat` 即可開啟獨立桌面視窗（需本機已安裝 Node.js v22.5+）。

### 2. 手機／平板 24 小時雲端連結開啟（電腦關機也可用）
直接以手機或平板瀏覽器開啟：
👉 **https://1cscar.github.io/aether-wealth/**

可於 Safari「分享 → 加入主畫面」或 Chrome「安裝應用程式」安裝為原生風格桌面 App。

---

## 統一帳號源與防衝突雲端同步（重要安全設計）

- **私密本機登入檔**：登入資訊不會進入程式碼倉庫，也不會公開。電腦版採用 **AES-256-GCM 機器金鑰加密**，將登入憑證安全存放於本機系統專屬目錄：
  - macOS：`~/Library/Application Support/AetherWealth/account.enc.json`（權限 `0600`）
  - Windows：`%APPDATA%\AetherWealth\account.enc.json`
- **私密雲端空間（Secret Gist）**：使用您的 GitHub 帳號（僅需最小 `gist` 權限）登入，系統自動建立並同步至您帳號專屬的 **私密 Secret Gist (`aetherwealth-sync-v1.json`)**。
- **防衝突合併引擎（CRDT / LWW + Tombstone）**：每筆持倉、交易與收支具備全局唯一 `sync_id`、毫秒時間戳與軟刪除 Tombstone 標記，並在寫入前檢查遠端版本號自動重試，確保電腦與手機離線分別編輯後上線也不會互相覆蓋或衝突。

---

## 本地開發

```bash
npm install
npm --prefix server install
npm --prefix client install
npm run dev
```
