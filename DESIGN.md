---
version: 1.0
name: AetherWealth — Mercury × Linear Fintech Design System
description: >
  融合 VoltAgent/awesome-design-md 中 Linear 的深邃近黑四階表面層級與 1px 細微邊框，
  以及 Mercury 私人銀行級的靜謐深墨紫夜間氛圍、柔和膠囊控制項與克制排版，
  專為台股、美股、加密貨幣高頻 200ms 即時報價與個人資產管理打造。
---

# Design System (`DESIGN.md`)

## 1. Visual Philosophy
- **Quiet Precision**: 畫面以高對比但低噪點的深色表面層級構成，僅在主要行動按鈕與關鍵焦點使用品牌主色（Lavender-Indigo `#5e6ad2`），避免多餘漸層與霓虹雜訊。
- **Financial Legibility**: 所有金額、漲跌幅、成本、股數強制使用等寬數字字體（`JetBrains Mono` + `font-variant-numeric: tabular-nums`），確保每 200ms 報價更新時數字完全對齊不抖動。
- **Subtle Micro-Feedback**: 價格跳動採用 350ms 輕柔背景高光（`flash-up` / `flash-down`），不閃瞎雙眼卻能清楚感知亞秒級流動性。

## 2. Color Tokens
### Surfaces & Borders (Linear 4-step elevation + Mercury Ink-Violet undertone)
- `--bg-canvas`: `#08090d` (頁面最底層深墨黑畫布)
- `--bg-surface-1`: `#0f1016` (主卡片、側邊欄、表格容器)
- `--bg-surface-2`: `#151620` (懸浮卡片、抽屜面板、次級表頭)
- `--bg-surface-3`: `#1c1e2b` (Hover 狀態、選中項目背景、輸入框底色)
- `--border-hairline`: `#232532` (`1px` 卡片與分隔微邊框)
- `--border-strong`: `#34364a` (Focus / Active 邊框)

### Brand Accent
- `--accent-primary`: `#5e6ad2` (Linear Lavender-Indigo — 主要 CTA、啟用標籤、焦點線)
- `--accent-hover`: `#7380f0`
- `--accent-soft`: `rgba(94, 106, 210, 0.14)` (Mercury 風格半透明膠囊底色)
- `--accent-border`: `rgba(94, 106, 210, 0.35)`

### Typography Colors
- `--text-primary`: `#f7f8f8` (主標題、主要數值)
- `--text-muted`: `#d0d6e0` (次要文案、表格內文)
- `--text-subtle`: `#8a8f98` (欄位標籤、未選中導覽)
- `--text-tertiary`: `#5f6470` (註腳、時間戳)

### Semantic Market Colors (Configurable: US Default vs TW Convention)
- US / Crypto Convention (Default):
  - `--market-up`: `#27c281` / `--market-up-bg`: `rgba(39, 194, 129, 0.12)`
  - `--market-down`: `#ef5350` / `--market-down-bg`: `rgba(239, 83, 80, 0.12)`
- TW Convention (Toggleable):
  - `--market-up`: `#ef5350` / `--market-down`: `#27c281`

### Asset Category Colors
- 台股 (`tw_stock`): `#5e6ad2` (Indigo)
- 美股 (`us_stock`): `#38bdf8` (Sky)
- 加密貨幣 (`crypto`): `#a78bfa` (Violet)
- 現金與其他 (`cash`): `#94a3b8` (Slate)

## 3. Typography & Spacing
- **Sans Stack**: `'Inter', 'Noto Sans TC', -apple-system, BlinkMacSystemFont, sans-serif`
- **Mono Stack**: `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace`
- **Radii**: 卡片 `12px` (`--radius-lg`)、輸入框/小按鈕 `8px` (`--radius-md`)、膠囊切換器與標籤 `9999px` (`--radius-pill`)。
- **Card Chrome**: `1px solid var(--border-hairline)` + 無厚重陰影，僅在 Modal/Drawer 使用細微深色環境陰影。
