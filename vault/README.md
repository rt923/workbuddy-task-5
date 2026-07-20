# 審計追蹤層 vault

歡迎頁。本 vault 是 **meta-peg-agent** 的審計追蹤層：把 agent 運行期產生的閘口事件、自指提案、修復報告，從源目錄單向同步為**唯讀鏡像**，並原子重算聚合看板。

## 三層架構

```
源 (meta-peg-agent 根)
  logs/          →  _audit/_gate-events/   閘口事件（按事件月份分片）
  drafts/        →  _audit/_proposals/     自指提案
  fix_reports/   →  _audit/_fix-reports/   修復報告
                    _audit/_dashboards/     聚合看板（自動計算，非真相源）
```

- **源 = 真相源**：任何修正都回源改，再重跑 `sync-audit.js`。`_audit/` 是唯讀鏡像，不手改。
- **看板是計算出來的**：隨同步原子重算，標 `generated_at`，不手存。

## 快速使用

```bash
# 從 meta-peg-agent 根目錄同步到本 vault（默認 Dest = 本腳本上層 vault/）
node _scripts/sync-audit.js -Source /path/to/meta-peg-agent

# 預演（不落盤）
node _scripts/sync-audit.js -Source /path/to/meta-peg-agent --dry-run
```

詳見 `審計追蹤層架構設計.md` 與 `審計追蹤層設計評審_ArchQ.md`。
