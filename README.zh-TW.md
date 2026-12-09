<p align="center">
  <img src="docs/images/zh-TW/banner.svg" alt="Bridge-DSH — DeepSeek Harness 視覺化控制面板與 TLS 雙向認證 MCP 橋接" width="100%">
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <b>繁體中文</b> · <a href="README.ja.md">日本語</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

<p align="center">
  <img alt="版本" src="https://img.shields.io/badge/version-0.3.0-4D6BFE?style=flat-square&labelColor=1F2328">
  <img alt="DeepSeek Harness" src="https://img.shields.io/badge/DSH-0.2.2--rc.1..rc.5-334155?style=flat-square&labelColor=1F2328">
  <img alt="支援環境" src="https://img.shields.io/badge/profiles-Web%20%26%20Desktop-334155?style=flat-square&labelColor=1F2328">
  <img alt="MCP 工具" src="https://img.shields.io/badge/MCP%20tools-16-16A34A?style=flat-square&labelColor=1F2328">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-334155?style=flat-square&labelColor=1F2328">
</p>

Bridge-DSH 透過本機 TLS 雙向認證管線，將 DeepSeek Harness 代理接給 Claude Code、Codex 等 MCP 客戶端，並在 Harness 右下角提供一個控制浮窗，用來鎖定供應商、模型、預設工作區與新會話權限。

支援 DeepSeek Harness **0.2.2+**（`engines.dsh >=0.2.2-rc.1 <0.2.3`），同一份建置產物同時適用於 `web` 與 `desktop` 兩個 profile。

> 第三方非官方專案，與 DeepSeek、Anthropic、OpenAI 無隸屬關係。Harness 外掛介面仍在預覽階段，升級前請確認相容範圍。

> **自動維護僅封存：** 外掛內所有永久刪除入口均已停用。`autoCleanupDays` 只會以官方非停止選項封存符合條件的舊 `[MCP]` 會話，保留所有會話檔案，也不會更動舊版待刪除紀錄。詳見[維護邊界](docs/troubleshooting.zh-CN.md#清理限制与待删除队列)。

## 介面實拍

<p align="center">
  <img src="docs/images/toolbar.png" alt="DeepSeek Harness Web 0.2.2-rc.5 中的 Bridge-DSH 右下角控制浮窗" width="100%">
</p>
<p align="center"><sub>DeepSeek Harness Web 0.2.2-rc.5 實機畫面：頂部狀態與限制標籤、單模型／供應商切換、工作區與新會話權限設定，以及摺疊封存區。</sub></p>

## 為什麼把控制面留在 Harness 裡

- **模型與供應商集中在 UI 鎖定**：單模型模式連同推理等級一起鎖定；供應商模式預設同樣鎖定，只有在浮窗主動開啟覆寫開關後，呼叫端才能在同一供應商內挑選模型。
- **權限只套用在新會話**：新會話權限預設（唯讀、工作區存取、完整權限或跟隨 Harness 預設）只影響新建的 `[MCP]` 會話；續聊與恢復保留既有權限，審批維持單次有效。
- **重啟後仍可接續舊會話**：Harness 重啟載入或網頁端開啟過的閒置 `[MCP]` 會話，只要模型路由與審批策略相符就能直接續跑，不會一律回報 `CONFIG_CONFLICT`。
- **任務可追蹤、狀態可自檢**：任務紀錄本機保存 7 天（`tasks.json`），等待期間每 30 秒回傳進度，並提供 `bridge_doctor` 唯讀診斷與 `release_session` 閒置控制碼釋放。

## 快速開始

需求環境：Node.js **22.19+**、npm、Git，以及 DeepSeek Harness **0.2.2-rc.1 .. 0.2.2-rc.5**。

```sh
git clone https://github.com/DRAG0NM/Bridge-DSH.git
cd Bridge-DSH
npm ci
npm run build
```

依你使用的 Harness 環境將 `dist-package/` 安裝到對應 profile（同一份產物共用）：

```sh
# Web 版
dsh plugin --profile web add "/絕對路徑/Bridge-DSH/dist-package"

# Desktop 桌面版（0.2.2+）
dsh plugin --profile desktop add "/絕對路徑/Bridge-DSH/dist-package"
```

重啟 Harness（`dsh web` 或桌面應用程式），再將 stdio 中繼腳本註冊進 MCP 客戶端：

```sh
# Claude Code
claude mcp add --transport stdio --scope user dsh-harness -- node "/絕對路徑/Bridge-DSH/dist-package/bin/stdio.mjs"

# Codex
codex mcp add dsh-harness -- node "/絕對路徑/Bridge-DSH/dist-package/bin/stdio.mjs"
```

打開 Harness 右下角的 **MCP** 膠囊確認已開啟、選好預設工作區，並先從客戶端呼叫 `harness_status`、`bridge_doctor` 與 `list_models` 確認連線後再執行任務。

## 提供的 16 個 MCP 工具

| 分類 | 工具 | 用途 |
|---|---|---|
| 診斷與查詢 | `harness_status`、`bridge_doctor`、`list_models`、`list_workspaces` | 檢視橋接設定、執行唯讀儲存／管線／模型目錄檢查、列出可用模型與工作區 |
| 任務執行 | `run_task`、`start_task`、`wait_task`、`get_task`、`wait_any`、`list_tasks`、`cancel_task` | 同步或背景執行任務、帶進度等待、等待任一個任務先完成、依 `status` 篩選找回任務、檢視 `settling` 與截斷標記、取消任務 |
| 會話生命週期 | `list_sessions`、`release_session`、`get_session_result`、`manage_sessions`、`delete_session` | 檢視 `owned` / `liveStatus` 狀態、釋放閒置自有控制碼、依會話讀取最近結果、批次封存／取消封存（永久刪除一律拒絕） |

- 單次 `wait_task` 的 `timeoutSec` 建議不超過 300 秒；逾時不會取消任務，可用同一 `taskId` 再次等待。
- `verbose: false` 回傳精簡檢視（`taskPreview` 與 `result.recentTools`），不包含完整 `task` 與 `result.toolCalls`。`run_task`、`wait_task`、`get_task` 預設完整檢視，`wait_any` 與 `get_session_result` 預設精簡檢視。
- 單次請求遇到 `TRANSPORT` 暫時性錯誤會自動重試 1 次；連續兩次 `TRANSPORT` 失敗才把任務判為 `failed`。
- 在工具列之外修改宿主設定（如 `maxConcurrentTasks`，預設 `2`）會觸發外掛重新載入，並取消外掛持有中的執行任務；由其他元件擁有的附著任務會 detach 並標為 `interrupted`。請在沒有活動任務時修改。

## 連線與權限邊界

1. MCP 客戶端透過 stdio 啟動 `dist-package/bin/stdio.mjs`。
2. 中繼腳本讀取 `$DSH_HOME/harness-mcp-token.txt` 衍生雙向憑證金鑰，經由本機具名管線（Windows）或 Unix socket 建立 TLS 1.3 加密通道（`tls-pinned-v3`；選用 HTTP 預設關閉）。
3. **允許客戶端呼叫 MCP 工具不等同允許 Harness 智能體執行高風險操作**：MCP 呼叫許可與 Harness 內部的沙箱／人工審批分屬兩層控制。

## 驗證現況

- **離線門禁（`npm run check`）**：於 `0.2.2-rc.1` 相依套件全量通過（`tsc -p .`、`build.mjs`、`smoke`、`units`、`regression`、`pipe-security`、`recheck`、`maintenance` 與 `scripts/verify-dist.mjs`）；CI 於 Ubuntu 與 Windows（Node 22）執行。
- **隔離 `0.2.2-rc.5` Web 實機**：實測通過 `dsh plugin --profile web add`、啟動、TLS 管線連線、16 個工具註冊、`harness_status` / `bridge_doctor` / `list_models` / `list_workspaces`，以及真實瀏覽器內 `shell.overlay` 工具列渲染與切換（無介面錯誤）。
- **本機尚未涵蓋**：帶真實供應商憑證的模型／工具完整回合、側邊欄會話 `…` 選單實機點擊、`0.2.2+` Desktop 二進位實機，以及 macOS/Linux 實機。細節見 [docs/development-plan.md](docs/development-plan.md)。

## 相關文件

- [Installation & setup (EN)](docs/installation.md) · [安装与客户端接入 (简中)](docs/installation.zh-CN.md)
- [Configuration & permissions (EN)](docs/configuration.md) · [配置与权限边界 (简中)](docs/configuration.zh-CN.md)
- [Tool reference & recovery (EN)](docs/usage.md) · [工具参考与恢复 (简中)](docs/usage.zh-CN.md)
- [Troubleshooting (EN)](docs/troubleshooting.md) · [故障排查 (简中)](docs/troubleshooting.zh-CN.md)
- [架構設計稿 (简中)](docs/design.md) · [開發計畫與相容矩陣 (简中)](docs/development-plan.md)
- [Contributing (EN)](CONTRIBUTING.md) · [贡献指南 (简中)](CONTRIBUTING.zh-CN.md) · [Security](SECURITY.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

## 授權條款

[MIT](LICENSE)。第三方與相依授權詳見 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
