# 香港政府球場即日租訂地圖 (HK Court Map)

互動地圖顯示全港康文署（LCSD）**籃球場**及**草地足球場**即日（及未來 7 日）已被預訂（Book 滿）及空置時段。

🌐 **線上版（GitHub Pages）**：https://taiwaiho624.github.io/hk-court-map/

## 功能特色
- **全港互動地圖**：標示全港 159 個康文署籃球場館（101 個）及草地足球場（58 個），按租訂狀況分色顯示（🔴 全滿 / 🟠 大部分已訂 / 🟢 有空場）。
- **即日已被 Book 滿時段**：點選任何場地即時列出當日所有已被訂滿（0 空場）嘅時段，以及各分場完整時間表。
- **多維度篩選**：支援按球類、18 區、時段（全日／而家／早上／下午／晚上）、狀態及關鍵字搜尋。
- **自動定時更新**：透過 GitHub Actions 每 15 分鐘自動向康文署 SmartPLAY 公開數據拉取最新場地狀況並重新部署至 GitHub Pages。

## 資料來源
- [DATA.GOV.HK](https://data.gov.hk) — 康樂及文化事務署 SmartPLAY 公開數據：
  - `Available Session of Basketball Courts by Venue`
  - `Available Session of Turf Soccer Pitches by Venue`
- *註：系統反映 SmartPLAY 可預約場地之官方租訂狀態（「已 Book」代表該節可供租訂場數為 0）；免費戶外街場不包含於此實時數據介面內。*

## 本地運行
需要 Node.js 18+（無需安裝任何額外套件）：

```bash
node server.js
```

然後打開 `http://localhost:3456`。
