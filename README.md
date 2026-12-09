# AetherWealth — 跨平台整合資產管理系統

<div align="center">

### 立即免費下載使用（零設定、解壓雙擊即開）

[![下載 Windows 桌面版](https://img.shields.io/badge/⬇%EF%B8%8F_Windows_桌面版下載-0078D4?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/1cscar/aether-wealth/releases/latest/download/AetherWealth-Windows.zip)
[![下載 macOS 桌面版](https://img.shields.io/badge/⬇%EF%B8%8F_macOS_桌面版下載-000000?style=for-the-badge&logo=apple&logoColor=white)](https://github.com/1cscar/aether-wealth/releases/latest/download/AetherWealth-macOS.zip)
[![手機平板線上開啟](https://img.shields.io/badge/📱_手機／平板線上開啟_(PWA)-5E6AD2?style=for-the-badge)](https://1cscar.github.io/aether-wealth/)

</div>

---

## 核心特色

- **零設定即開即用**：下載對應系統壓縮檔解壓後雙擊啟動（若未安裝 Node.js，首次開啟會自動下載官方可攜式執行環境，無須額外設定）。
- **本機唯一帳號與隱私儲存**：使用者可自行建立專屬帳號與密碼，憑證與密碼雜湊（`scrypt`）僅存於該使用者本機系統目錄（macOS `~/Library/Application Support/AetherWealth/`、Windows `%APPDATA%\AetherWealth/`），絕不公開或上傳倉庫。
- **台股、美股、加密貨幣 0.2s 即時報價 + TradingView 頭像**：
  - 美股預設 `USD`、加密貨幣預設 `USDT`、台股預設 `TWD`；顯示自動依即時匯率換算為純淨台幣金額（亦可一鍵切換 USD）。
  - 採用 **OKX 薄荷綠／洋紅** 漲跌視覺配色，並支援 **純黑底 / 白底** 切換。
  - 投資組合歷史走勢新增 **`ALL`（All Time）**，並依所選時間區間即時變色與顯示區間漲跌金額及比率。
- **系統自動偵測更新**：發佈新版本時，開啟系統會自動提示「更新至新版本」，點擊即可自動下載更新並無縫重啟（保留所有本機帳密與資產資料）。
- **裝置自動適配數字字體**：Apple 裝置自動採用 SF Pro / 蘋果系統字體，Windows 裝置自動採用 Inter 等寬對齊數字。

---

## 下載與開啟說明

1. **Windows 使用者**：點擊上方 **「Windows 桌面版下載」** → 解壓縮 → 雙擊 `AetherWealth-靜默啟動.vbs`（或 `啟動-AetherWealth.bat`）。
2. **macOS 使用者**：點擊上方 **「macOS 桌面版下載」** → 解壓縮 → 雙擊 `AetherWealth.app`（首次開啟若遇到 macOS 未簽章提示，右鍵點選「打開」即可）。
3. **手機／平板使用者**：直接於 Safari / Chrome 開啟 [https://1cscar.github.io/aether-wealth/](https://1cscar.github.io/aether-wealth/)，可加入主畫面作為 App 使用。
