# CareFlow｜病房護理工作與交班系統

給一般病房護理師（特別是新人）使用的工作清單與 SBAR 交班原型。
**作品集專案，全部為虛構資料，不可用於真實臨床。**

![儀表板](docs/dashboard.png)

## 解決什麼問題
| 臨床風險 | 系統做法 |
|---|---|
| 病情惡化沒被注意 | 自動計算 NEWS2，排序、置頂警示、建立複評待辦，並寫進交班 |
| 給到過敏藥物 | 醫囑與給藥前後端都比對（含台灣常見商品名），交叉過敏需填理由 |
| 危急值漏通報 | 檢驗項目用固定代碼，未通報前持續置頂 |
| 口頭醫囑出錯 | 覆誦確認、醫師帳號補簽、停用需理由 |
| 高警訊藥物出錯 | 第二位護理師輸入帳密覆核 |
| 交班漏項 | SBAR 自動彙整、完整性提醒、接班者逐床確認 |
| 紀錄被覆蓋或遺失 | 版本號防覆蓋、斷線暫存後補送、後端稽核紀錄 |

![交班](docs/handover.png)

## 技術
React 18 + Vite｜Flask｜MySQL 8｜node:test、pytest｜GitHub Actions

```mermaid
flowchart LR
  UI[React 畫面] --> ACT[actions：操作規則]
  ACT --> DOMAIN[domain：NEWS2／過敏／危急值]
  UI --> SYNC[useStore：只送有變動的紀錄]
  SYNC -->|版本號| API[Flask API：登入・權限・驗證]
  API --> DB[(MySQL)]
  SYNC -.斷線暫存.-> LS[(sessionStorage)]
```

```mermaid
erDiagram
  users ||--o{ audit_log : writes
  users ||--o{ todos : assigned
  patients ||--o{ vitals : has
  patients ||--o{ lab_results : has
  patients ||--o{ todos : has
  users ||--o{ handovers : "sends / receives"
```

### 設計取捨
畫面資料以「一位病人／一項待辦／一筆交班」為單位存在 `records`（含版本號），
同一交易內同步到關聯式資料表供查詢（`db/queries.sql`）。
好處是整批操作（例如接班）要嘛全成功、要嘛全不存；代價是同一位病人同時被兩人修改時，後者需重做。

## 啟動
需要 Node 22、Python 3.11+、MySQL 8。

```bash
# 1. 用 root 建立專用帳號（密碼請自訂）
mysql -u root -p -e "CREATE USER 'careflow'@'localhost' IDENTIFIED BY '你的密碼';
  CREATE USER 'careflow'@'127.0.0.1' IDENTIFIED BY '你的密碼';
  GRANT ALL ON careflow4.* TO 'careflow'@'localhost'; GRANT ALL ON careflow4.* TO 'careflow'@'127.0.0.1';
  GRANT ALL ON careflow_test.* TO 'careflow'@'127.0.0.1';"
# 2. 安裝與建立示範資料
export CAREFLOW_DB_PASSWORD='你的密碼'      # PowerShell：$env:CAREFLOW_DB_PASSWORD='你的密碼'
npm ci
pip install -r server/requirements.txt
python server/init_db.py --demo             # 重置：加上 --reset
# 3. 兩個視窗分別啟動
python server/app.py
npm run dev
```

示範帳號（密碼 `demo1234`）：`lin` 護理長、`chen`／`wang` 護理師、`dr` 醫師。

不想裝資料庫：`VITE_DEMO=1 npm run dev`（PowerShell：`$env:VITE_DEMO=1; npm run dev`）。

## 測試
```bash
npm test                                # 臨床邏輯與同步
python -m pytest -q tests/test_rules.py      # 後端臨床規則（不需資料庫）
python -m pytest -q tests/test_api.py   # 權限、版本衝突、後端驗證（會清空 careflow_test）
```

## 建議展示流程（約 3 分鐘）
1. `lin` 登入，為張○明輸入異常生命徵象 → NEWS2 警示與複評待辦
2. 代登 Augmentin → 因 Penicillin 過敏被擋下
3. `dr` 登入補簽一筆口頭醫囑
4. `lin` 送出交班 → `chen` 登入逐床確認

## 已知限制
- NEWS2 門檻、檢驗參考值、危急值、藥物清單都是示範值，正式使用須依院方公告。
- NEWS2 不適用未滿 16 歲與孕婦；懷孕需手動勾選。
- 比最新量測早 4 小時以上的正常值不計入 NEWS2（示範值）。
- 給藥間隔與上限為示範值：固定頻次容許提早到一半間隔；每日上限只檢查 acetaminophen（4 g），未依肝功能、體重調整，複方或以顆數開立者須人工核算。
- 兒童與孕產婦只有單項警示，不是 PEWS 或產科預警分數；年齡以整歲計，無法區分新生兒。
- 斷線暫存放在分頁的 sessionStorage，未加密；離線時關閉分頁，未送出的修改會遺失。
- 過敏比對是關鍵字清單，不能取代藥師覆核與藥品資料庫。
- 時間取自使用者電腦；尚未處理時區。
- 僅供本機執行：沒有 HTTPS 與正式部署設定。展示版沒有後端，權限只由畫面模擬。
- 接班時「資料是否變動」由前端比對，後端只驗證身分與交班內容未被竄改。
