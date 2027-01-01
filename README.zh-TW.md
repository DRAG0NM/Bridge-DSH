<p align="center">
  <img src="docs/images/zh-TW/banner.svg" alt="Bridge-DSH — DeepSeek Harness 視覺化控制面板與 TLS 雙向認證 MCP 橋接" width="100%">
</p>

<h1 align="center">Bridge-DSH</h1>

<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <b>繁體中文</b> · <a href="README.ja.md">日本語</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

<p align="center">
  <img alt="npm" src="https://img.shields.io/npm/v/@drag0nm/bridge-dsh?style=flat-square&color=4D6BFE&labelColor=1F2328">
  <img alt="DeepSeek Harness" src="https://img.shields.io/badge/DSH-0.3.0--rc.4%20%7C%200.4.0--rc.2-334155?style=flat-square&labelColor=1F2328">
  <img alt="支援環境" src="https://img.shields.io/badge/profiles-Web%20%26%20Desktop-334155?style=flat-square&labelColor=1F2328">
  <img alt="MCP 工具" src="https://img.shields.io/badge/MCP%20tools-16-16A34A?style=flat-square&labelColor=1F2328">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-334155?style=flat-square&labelColor=1F2328">
</p>

把程式任務從 Antigravity（反重力）、Claude Code 或 Codex 委派給外部代理時，最頭疼的是三件事：上游用戶端私自換模型或換目錄跑偏、長任務跑到一半遇到隱形審批卡死或瞬斷丟進度、Harness 重啟重載後原有會話接不回來直接報錯。

**Bridge-DSH** 在 DeepSeek Harness 右下角直接嵌入一套原生控制面板（設定、任務、診斷），並透過本機雙向認證的 TLS 1.3 管線（`tls-pinned-v3`）對外提供服務。模型路由、工作區與新會話權限全部鎖在控制面入口，網頁端可即時觀測佇列、審批狀態與自檢結果，並支援單鍵取消、釋放閒置控制碼及跨重啟續跑——同一份 `dist-package/` 產物同時適用於 `web` 與 `desktop` 雙端（`0.3.0-rc.4` / `0.4.0-rc.2`）。

## 功能亮點與核心能力

<table>
  <tr>
    <td width="33%" valign="top">
      <strong>右下角控制門禁</strong><br>
      單模型模式鎖定模型與推理等級，供應商模式可依需求放開同供應商選模。新建權限預設（唯讀、工作區寫入、完整權限或預設）僅作用於新建的 <code>[MCP]</code> 會話。
    </td>
    <td width="33%" valign="top">
      <strong>TLS 雙向認證管線</strong><br>
      <code>bin/stdio.mjs</code> 透過本機具名管線或 Unix socket 通訊，由 <code>$DSH_HOME/harness-mcp-token.txt</code> 衍生雙方公鑰 pin（<code>tls-pinned-v3</code>），可選 HTTP 預設關閉。
    </td>
    <td width="33%" valign="top">
      <strong>斷線可續與瞬斷重試</strong><br>
      Harness 重啟或重載後，路由與審批策略一致的空閒 <code>[MCP]</code> 會話可直接接回續跑。單次 <code>TRANSPORT</code> 瞬斷自動退避重試 1 次，任務索引本機持久化保留 7 天。
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <strong>精簡排程與多任務 <code>wait_any</code></strong><br>
      用 <code>start_task</code> 並行派活、<code>wait_any</code> 等待任一任務先完成、<code>get_session_result</code> 讀取最近產出；支援 <code>verbose: false</code> 精簡回傳，減少主代理上下文開銷。
    </td>
    <td width="33%" valign="top">
      <strong>網頁即時觀測與封存保護</strong><br>
      網頁端隨時查看活躍／待審批／中斷任務、點按取消或釋放閒置控制碼，並查看脫敏 <code>診斷</code> 快照。預設非破壞性封存保護，保留全部會話檔案，絕不誤刪歷史。
    </td>
    <td width="33%" valign="top">
      <strong>單包雙端適配</strong><br>
      面向 DeepSeek Harness <code>&gt;=0.3.0-rc.4 &lt;0.3.1 || &gt;=0.4.0-rc.2 &lt;0.4.1-0</code> 建置，同一份 <code>dist-package/</code> 可直接裝入 <code>--profile web</code> 與 <code>--profile desktop</code>。
    </td>
  </tr>
</table>

## 實景介面與架構流轉

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/toolbar-settings.png" alt="DeepSeek Harness Web 右下角 Bridge-DSH 設定視圖" width="100%">
      <br>
      <b>設定（Settings）</b> — 貼合底部 <code>MCP</code> 狀態膠囊，集中鎖定單模型／供應商、預設工作區、新會話權限與可逆封存策略。
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/toolbar-tasks.png" alt="DeepSeek Harness Web 右下角 Bridge-DSH 任務視圖" width="100%">
      <br>
      <b>任務（Tasks）</b> — 即時聚合活躍、待審批、中斷與可釋放會話計數，支援在介面直接取消活躍任務並釋放閒置自有控制碼。
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/toolbar-doctor.png" alt="DeepSeek Harness Web 右下角 Bridge-DSH 診斷視圖" width="100%">
      <br>
      <b>診斷（Doctor）</b> — 脫敏展示橋接開關、本機管線與權杖、儲存根目錄、模型目錄、服務相依及佇列保留狀態，絕不暴露金鑰。
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/architecture.svg" alt="Bridge-DSH TLS 雙向管線、三視圖門禁與重啟接管流轉圖" width="100%">
      <br>
      <b>管線與接管流轉</b> — <code>tls-pinned-v3</code> 本機管線直連三視圖控制門禁，串接跨重啟會話接管（<code>owned</code> / <code>ledger</code> / <code>disk</code>）與封存保護。
    </td>
  </tr>
</table>

## 快速開始與安裝

執行環境：Node.js **24.22.3+**（`^24.22.3 || >=26.13.1`）與 DeepSeek Harness **0.3.0-rc.4 / 0.4.0-rc.2**（`>=0.3.0-rc.4 <0.3.1 || >=0.4.0-rc.2 <0.4.1-0`）。直接透過 npm 安裝預建置好的 [`@drag0nm/bridge-dsh`](https://www.npmjs.com/package/@drag0nm/bridge-dsh)：

```sh
# Web 版
dsh plugin --profile web add @drag0nm/bridge-dsh

# Desktop 桌面端（0.3.0-rc.4 / 0.4.0-rc.2）
dsh plugin --profile desktop add @drag0nm/bridge-dsh
```

重啟 Harness（`dsh web` 或桌面端），接著把已安裝外掛目錄下的 stdio 中繼腳本註冊進你的 MCP 用戶端（若自訂了 `DSH_HOME`，請將 `~/.dsh` 換成實際路徑）：

```sh
# Antigravity（以 Web profile 為例）
agy mcp add dsh-harness -- node "$HOME/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"

# Claude Code（以 Web profile 為例）
claude mcp add --transport stdio --scope user dsh-harness -- node "$HOME/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"

# Codex（以 Web profile 為例）
codex mcp add dsh-harness -- node "$HOME/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"
```

<details>
<summary><b>Antigravity <code>mcp_config.json</code> 逾時與常用工具預設（可選）</b></summary>

`agy mcp add` 僅寫入 stdio 啟動指令；`timeoutSeconds` 與 `tools.<name>.eager` 需在 `~/.gemini/config/mcp_config.json`（或 `<workspace>/.agents/mcp_config.json`）中手動補充，後續執行 `agy mcp disable` / `enable` 會保留這兩個欄位。若維持 Antigravity 預設 180 秒單次呼叫逾時，建議用 `start_task` 搭配 `wait_task(timeoutSec: 150)`，或視需要調高 `timeoutSeconds`（如 `600` 或 `-1`）：

```json
{
  "mcpServers": {
    "dsh-harness": {
      "command": "node",
      "args": ["/絕對路徑/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"],
      "timeoutSeconds": 600,
      "tools": {
        "harness_status": { "eager": true },
        "bridge_doctor": { "eager": true },
        "start_task": { "eager": true },
        "wait_task": { "eager": true }
      }
    }
  }
}
```

</details>

打開 Harness 右下角 **MCP** 膠囊確認開關已開啟、選好預設工作區，並在用戶端先呼叫 `harness_status`、`bridge_doctor` 與 `list_models` 確認連通後再派發任務。

<details>
<summary><b>從原始碼建置安裝（可選）</b></summary>

```sh
git clone https://github.com/DRAG0NM/Bridge-DSH.git
cd Bridge-DSH
npm ci
npm run build
dsh plugin --profile web add "/絕對路徑/Bridge-DSH/dist-package"
```

</details>

## 提供的 16 個 MCP 工具

| 分組 | 工具 | 作用 |
|---|---|---|
| 診斷與查詢（4） | `harness_status`、`bridge_doctor`、`list_models`、`list_workspaces` | 讀取目前門禁約束與狀態、執行脫敏管線／儲存／模型目錄自檢、列出允許模型與工作區 |
| 任務執行（7） | `run_task`、`start_task`、`wait_task`、`get_task`、`wait_any`、`list_tasks`、`cancel_task` | 同步或背景啟動任務、帶 30 秒進度阻塞等待、等待任一任務先完成、依 `status` 篩選找回任務、檢視 `settling` 與截斷標記、取消任務 |
| 會話管理（5） | `list_sessions`、`release_session`、`get_session_result`、`manage_sessions`、`delete_session` | 檢視 `owned` / `liveStatus` 歸屬狀態、釋放閒置自有控制碼、依會話讀取最近產出、批次封存／取消封存（`delete_session` 僅預覽並保護會話檔案不被永久刪除） |

<details>
<summary><b>工具速查與運行機制說明</b></summary>

- **診斷與查詢**：`harness_status` 回傳開關狀態、模型／供應商鎖、審批與權限預設、自動封存及啟動或儲存異常；`bridge_doctor` 對儲存根、管線與端點、權杖可讀性、會話帳本、模型目錄、服務相依及待刪除歷史做唯讀自檢（不輸出金鑰）；`list_models` 依目前鎖定範圍列出可用模型；`list_workspaces` 列出可用工作區並標記預設項。
- **任務執行與精簡檢視**：`run_task` 阻塞等待終態，`start_task` 立即回傳；`wait_task` 建議傳入低於用戶端單次呼叫逾時的 `timeoutSec`（如預設 180 秒逾時的用戶端傳 `150`，通常不超過 `300` 秒；逾時不取消任務，仍在執行時附帶 `nextAction: "wait_task"`）；`wait_any` 同樣建議將 `timeoutSec` 設在用戶端呼叫逾時之內（逾時未完成附帶 `nextAction: "wait_any"`），等待 `taskIds[]` 中任一任務完成而其餘繼續執行；`get_task` 非阻塞讀取目前快照；`list_tasks` 支援 `activeOnly` / `status[]` / `limit` 與 `settling` 標記；`cancel_task` 請求取消。傳入 `verbose: false` 時以 `taskPreview` 和 `result.recentTools` 取代完整正文與呼叫列表（`run_task`、`wait_task`、`get_task` 預設 `true`，`wait_any` 與 `get_session_result` 預設 `false`）。
- **會話生命週期**：`list_sessions` 展示各工作區會話的 `owned`、`live` 與 `liveStatus`；`release_session` 釋放閒置的自有 live 控制碼並保留檔案與帳本；`get_session_result` 唯讀取得會話最近結果或 `disk-only` 狀態；`manage_sessions` 支援預覽後批次封存與取消封存；`delete_session` 預設執行封存保護，所有永久刪除請求均安全拒絕（`PERMANENT_DELETE_UNSUPPORTED`）。
- **傳輸重試與雙層審批**：單次請求若以 `TRANSPORT` 瞬時失敗結束，橋接會在短暫退避後自動重試 1 次（`transportRetries: 1`），連續兩次失敗才判為 `failed`。用戶端允許呼叫 MCP 工具與 Harness 內部工具／沙箱審批相互獨立，不會繞過你在工具列或會話裡設定的權限邊界；在工具列之外修改宿主設定（如 `maxConcurrentTasks`，預設 `2`）會觸發外掛重新載入並取消目前持有任務（非自有任務則 detach 為 `interrupted`），請在無活動任務時調整。

</details>

## 設定與詳細文件

- [Installation & setup (EN)](docs/installation.md) · [安裝與用戶端接入 (简中)](docs/installation.zh-CN.md)
- [Configuration & permissions (EN)](docs/configuration.md) · [設定與權限邊界 (简中)](docs/configuration.zh-CN.md)
- [Tool reference & recovery (EN)](docs/usage.md) · [工具參考與恢復 (简中)](docs/usage.zh-CN.md) · [Delegating useful work (EN)](docs/delegation.md) · [如何委派合適的任務 (简中)](docs/delegation.zh-CN.md)
- [Troubleshooting (EN)](docs/troubleshooting.md) · [故障排查與維護邊界 (简中)](docs/troubleshooting.zh-CN.md)
- [架構設計稿 (简中)](docs/design.md) · [開發計畫與相容矩陣 (简中)](docs/development-plan.md)
- [Contributing (EN)](CONTRIBUTING.md) · [貢獻指南 (简中)](CONTRIBUTING.zh-CN.md) · [Security](SECURITY.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

## 授權條款

[MIT](LICENSE)。第三方與內建相依授權詳見 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## DRAG0NM 的更多專案

- [Pare-DSH](https://github.com/DRAG0NM/Pare-DSH) —— DeepSeek Harness 外掛，將 Pare 的唯讀 AI 磁碟調查與需逐次核准的可撤回隔離清理接入 DSH。
- [Protean-DSH](https://github.com/DRAG0NM/Protean-DSH) —— 以資料定義電路設計：整合原理圖、網表與 ERC 檢查引擎，為 DeepSeek Harness 代理提供原生 EDA 工作流程。
- [Matlab-DSH](https://github.com/DRAG0NM/Matlab-DSH) —— 在 DeepSeek Harness 中於本機執行 MATLAB / GNU Octave，或控制已登入的 MATLAB Online 工作階段。
- [astro-theme-interleaf](https://github.com/DRAG0NM/astro-theme-interleaf) —— 著重安靜閱讀體驗、精緻排版與克制日式美學的 Astro 多語言部落格主題。
- [Pare](https://github.com/DRAG0NM/Pare) —— 面向 Windows 的獨立桌面版與 CLI AI 磁碟調查工具，提供可審查的清理方案與可撤回的隔離區。
- [heartwork](https://github.com/DRAG0NM/heartwork) —— 以個人基線對照的本地優先健康畫布，內建經證據門控的 AI 教練。
- [SiteMind](https://github.com/DRAG0NM/SiteMind) —— 面向設施資產的認知型多代理，將手冊、SOP、費率表與工單轉化為可溯源的決策。
