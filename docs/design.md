# 架构设计：Bridge-DSH 0.5.0

本文是 Bridge-DSH（`@drag0nm/bridge-dsh`）的主架构设计稿。适用版本：`0.5.0`；目标 Harness：`web` 与 `desktop` profile（`0.3.0-rc.4` / `0.4.0-rc.2`），`engines.dsh >=0.3.0-rc.4 <0.3.1 || >=0.4.0-rc.2 <0.4.1-0`，`engines.node ^24.22.3 || >=26.13.1`，同一份 `dist-package/` 双端通用。

验证与覆盖说明：

- **离线实测**：仓库内 `npm run check`（7 套离线测试 + 类型检查 + 打包 + 产物校验）。
- **Web 隔离与浏览器实测**：在临时 `DSH_HOME` 中安装、启动、16 个 MCP 工具调用、Web 资源加载与真实浏览器 Style A 三视图渲染交互。
- **架构边界**：`web` 与 `desktop` 共享同一前端与核心契约；不支持跨进程永久删除与接管外部 live 会话。

---

## 1. 目标与非目标

### 目标

1. 让 Antigravity / Claude Code / Codex 等 MCP 客户端在**本机**驱动 DeepSeek Harness 中的智能体，并获得可检查的任务状态与结果。
2. 把模型、供应商、工作区、新会话权限等控制放在 Harness 的 Web 工具栏中，MCP 调用方默认只能使用这些约束。
3. 会话可续跑、可接管（只读接管）、可释放、可归档；任务可等待、可找回、可取消。
4. 对不能安全做的事**保守拒绝**，并把拒绝原因写清楚。

### 非目标

- 不是模型推理服务，不代理或绕过 Harness 的供应商计费。
- 不实现跨进程的永久删除；不试图把 Harness 的会话存储变成插件的私有数据库。
- 不接管其他组件持有的 live agent，也不承诺跨进程空闲判定。
- 不提供远程/多用户网络服务；默认只暴露本机管道。

---

## 2. 系统拓扑

```mermaid
graph LR
    subgraph Client["MCP 客户端（Antigravity / Claude Code / Codex / 其他）"]
        C[MCP client]
    end
    subgraph Local["本机"]
        R["stdio relay<br/>bin/stdio.mjs"]
        P["TLS 1.3 pinned pipe<br/>tls-pinned-v3"]
        subgraph Host["dsh --profile web / desktop（0.3.0-rc.4 / 0.4.0-rc.2 Harness 宿主）"]
            B["Bridge-DSH<br/>host half: src/index.ts"]
            A["Harness AgentRegistry<br/>live agents"]
            S["Session store / projections"]
            W["Shell + toolbar（Style A）<br/>client half: src/client/index.tsx"]
        end
    end
    C -->|stdio JSON-RPC| R
    R -->|token-derived pins| P
    P --> B
    B --> A
    B --> S
    W -->|remote.settings / remote.models| B
```

### 组件职责

| 组件 | 职责 | 不再负责 |
| --- | --- | --- |
| `bin/stdio.mjs` | stdio ↔ 本地管道字节转发；读取 `endpoint.json`/token；TLS 客户端 pin 校验 | 业务语义、任务状态 |
| `bin/pipe-tls.mjs` | 由共享 token 派生角色独立的签名密钥与证书，生成 TLS 选项 | 存储 token 明文 |
| `src/index.ts` | MCP 工具、任务生命周期、会话账本、模型/审批约束、管道与 HTTP 监听 | 模型调用本身 |
| `src/selection.ts` | 工具栏约束解析、配置版本、live 路由归一化比较 | 持久化 |
| `src/tasks.ts` | 任务记录、7 天/200 条保留、durability 回执 | 任务执行 |
| `src/ledger.ts` | `[MCP]` 会话账本（`sessions.json`） | 会话内容存储 |
| `src/session-files.ts` / `deletion.ts` | 存储根校验、活动读取、删除拒绝 | 实际删除 |
| `src/doctor.ts` | 只读健康自检（`bridge_doctor`） | 自动修复 |
| `src/client/index.tsx` | 工具栏与“…”菜单项；通过 `remote.settings` 读写配置 | 直接访问文件系统 |

### 单包双端（方案一）

- 一份 `dist-package/`（`@drag0nm/bridge-dsh`）同时装进 `--profile web` 与 `--profile desktop`；不在构建期分叉。
- manifest 声明 `dsh.client.platform: "web"`，`engines.dsh` 统一为 `>=0.3.0-rc.4 <0.3.1 || >=0.4.0-rc.2 <0.4.1-0`；`cordis.patch.yml` 的 `id: mcp-bridge` 保持不变。
- `0.3.0-rc.4` / `0.4.0-rc.2` Desktop 与 Web 共享同一前端（`lib/client.js`）与核心接口契约（agent/session/approval/permission 服务、`workspaceRegistry.environments` 及 `remote.models.catalog()`）。

---

## 3. 传输与信任边界

- **默认传输**：stdio → relay → 管道。Windows 为 `\\.\pipe\dsh-mcp-bridge-<用户名>`；其他平台为 `$DSH_HOME/mcp-bridge/bridge.sock`。默认**不监听 TCP**。
- **TLS-pinned v3**：服务端与客户端都由同一 token 派生**角色独立**的密钥/证书；握手后双方校验对端公钥 pin，之后才转发 MCP 字节。认证的是「token 持有者」，不是 Windows 进程签名。
- **token 文件**：`$DSH_HOME/harness-mcp-token.txt`，插件首次启动生成（`0600`）。它不出现在日志中；relay 只读取，不打印。
- **端点发布**：`$DSH_HOME/mcp-bridge/endpoint.json`（`{pid, protocol, pipe, http?}`）供 relay 发现；插件原子写入（tmp + rename）。
- **可选 HTTP**：`httpEnabled=false` 默认关闭。开启后默认 `http://127.0.0.1:8090/mcp`，Bearer token 认证，**bridge 不为其提供 TLS**。loopback 不等于多客户端隔离。
- **信任边界**：MCP 客户端获得的是本机用户权限下的工具面；Harness 的 sandbox / approval 是第二层。客户端审批不能替代执行审批。

---

## 4. 数据与持久化

| 路径（`$DSH_HOME` 默认 `~/.dsh`） | 内容 | 写入策略 |
| --- | --- | --- |
| `harness-mcp-token.txt` | 共享认证 token | 首次生成，不覆盖已存在内容 |
| `mcp-bridge/bridge.log` | 诊断日志 | 追加；不含 token |
| `mcp-bridge/tasks.json` | 活动 + 最近 7 天最多 200 条终态任务 | 合并写、durability 回执 |
| `mcp-bridge/sessions.json` | MCP 创建会话账本 | 失败回滚，fail-closed |
| `mcp-bridge/endpoint.json` | 本地端点 | 原子写 |
| `mcp-bridge/pending-deletes.json` | 历史删除请求 | **只读**，原样保留 |
| `sessions/` | Harness 会话 JSONL | 由 Harness 管理；插件只校验根目录并读取 |

`tasks.json` 的 `durability` 语义：

- `pending`：有未完成的写；
- `durable`：与某次成功写回执匹配；
- `degraded`：最近一次写失败（`persistenceError` 给出原因）。

冷加载只反映已保存快照，不代表上次进程未落盘的进度。任务记录保留期与 Harness 会话删除是两件事。

---

## 5. 会话所有权状态机（Issue #1）

```mermaid
stateDiagram-v2
    [*] --> DiskOnly: 插件 create / resume 落盘
    DiskOnly --> OwnedIdle: resume 成功（handle 归插件）
    DiskOnly --> Subagent: header.origin === 'subagent'
    OwnedIdle --> OwnedRunning: followup
    OwnedRunning --> OwnedIdle: turn/end
    OwnedIdle --> Released: release_session（dispose + 出 LRU）
    Released --> DiskOnly: 记录仍在 ledger / 磁盘
    ExternalLive --> UnownedLedgerLive: 该会话在 ledger 中
    ExternalLive --> External: 不在 ledger
    UnownedLedgerLive --> UnownedLedgerLive: 续聊（只复用，不持有）
    OwnedIdle --> UnownedLedgerLive: HMR / Harness UI 重新加载后 handle 丢失
```

### 五类状态

| 状态 | 判定 | 能否续跑 | 能否释放 | 插件是否持有 disposer |
| --- | --- | --- | --- | --- |
| `owned`（空闲/运行） | `owned` map 中有 handle | 能（运行中拒绝） | 空闲时能 | 是 |
| `unowned ledger live` | `c.agents.get(id)` 存在 + `ledger.get(id)` 存在 + 无 handle | 路由/审批匹配时能（只读复用） | **不能**（`UNOWNED_LIVE_SESSION`） | 否 |
| `external live` | live 但不在 ledger | 不能（`SESSION_NOT_MANAGED`） | 不能 | 否 |
| `subagent` | `header.origin === 'subagent'` | 不能（`SUBAGENT_NOT_CONTINUABLE`） | 取决于是否 owned | 仅 owned 可 |
| `disk only` | 只有 ledger + 文件，无 live | 能，`resume` 后变为 owned | `{released:false,reason:'not-live'}` | 否（resume 前） |

### 不变量

1. **只有创建/恢复该 agent 的一方能释放它**。官方 `AgentHandle.dispose()` 是能力（capability）；`ctx.agents.get()` 返回裸 `Agent`，没有 dispose。插件不伪造释放。
2. **插件绝不 dispose 非自己持有的 live agent**；插件卸载时，自己的 handle 被 dispose，别人的运行时任务只 `detach`（标记 `interrupted`），不取消。
3. **非 owned 续跑不改写外部配置**：只复用 live agent；不安装路由 hook、不改权限预设、不覆盖审批策略。审批冲突（`mode !== 'inherit'`）直接 `CONFIG_CONFLICT`。
4. **路由比较先归一化**：live 的省略 `reasoningEffort` 按模型 catalog 的 `defaultEffort` 补齐后再与工具栏 lock 比较（`normalizeLiveSelection`）。
5. **子智能体会话不可续**：无论磁盘还是 live，`origin === 'subagent'` 一律拒绝。
6. **释放只针对空闲 owned**：运行中或 busy 一律 `SESSION_BUSY`；`release_session` 不归档、不删文件、不删 ledger。

### 释放语义

`release_session` 的行为矩阵：

| 输入状态 | 返回 |
| --- | --- |
| owned 且空闲 | `{ sessionId, released: true }`（dispose，移出 LRU；文件与账本保留） |
| owned 但运行/有活动任务 | `SESSION_BUSY` 错误 |
| 非 owned 的 live | `UNOWNED_LIVE_SESSION` 错误（提示用会话续跑或等 Harness 重启） |
| 不存在 live | `{ sessionId, released: false, reason: 'not-live' }` |

---

## 6. 模型选择与审批不变量

### 模型

| 模式 | 供应商 | 模型/推理等级 |
| --- | --- | --- |
| `single` | 锁定 | 锁定 |
| `provider`，`providerAllowOverrides=false`（默认） | 锁定 | 工具栏默认值即约束 |
| `provider`，`providerAllowOverrides=true` | 锁定 | 调用方可在该供应商内选择 |

- 请求通常省略 `provider/model/reasoningEffort`；冲突返回 `CONFIG_CONFLICT`，**不发送模型请求**。
- 任务记录区分 `requestedSelection`、`effectiveSelection`、`configVersion`、`configSource`。`effectiveSelection` 只在 Harness `llm/stream` 观察到真实请求信封后写入；它证明桥接观察到了什么，不证明供应商接收/计费。
- 排队任务在获得并发额度与会话锁后重新解析配置；准备期间配置变化会导致冲突而不是含混启动。
- owned 续聊用 `agent.model.select()` 记录本任务的持久选择；磁盘恢复在 setup 中同样记录。

### 审批

- 新建会话：`newSessionPermission` 使用官方 `permissionPresets`（`default` / `read-only` / `workspace-write` / `danger-full-access`），只影响新会话，不改 Harness 全局默认。
- 续聊/恢复：不覆盖既有权限；旧 `approvalMode`（`inherit|ask|never`）仍可用于桥接管理的会话，显式选择新会话预设时 UI 会重置为 `inherit`。
- `never` = 需要审批的请求直接拒绝；**不是自动批准**。
- 只允许 `allowed-once`，不产生持久授权；`autoApprove` 已废弃且不是授权来源。
- 非 owned live：`mode !== 'inherit'` 且其有效策略不等于 `mode` 时拒绝，避免静默改写别人的保护。

---

## 7. 任务生命周期与并发

- 状态：`queued → running ⇄ waiting_approval → done | failed | cancelled | interrupted`。
- 并发：`maxConcurrentTasks`（默认 2）信号量；同一 `sessionId` 由会话锁串行化。
- `run_task` 等待完成；`start_task` 立即返回；`wait_task` 可带 `timeoutSec`，超时不取消任务；`wait_any` 等待任一任务结束、其余继续运行；`get_task` 非阻塞；`cancel_task` 请求取消。
- 视图精简：`run_task` / `wait_task` / `get_task` 的 `verbose` 默认 `true`（兼容完整视图）；`wait_any` / `get_session_result` 的 `verbose` 默认 `false`。精简视图用 `taskPreview`（前 120 字符）与 `result.recentTools`（最后 5 个工具名）代替 `task` 与 `result.toolCalls`。
- 继续等待提示：`wait_task` 超时且任务仍活跃时返回 `nextAction: "wait_task"`；`wait_any` 在没有任务完成时返回 `nextAction: "wait_any"`。
- `TRANSPORT` 瞬时错误：单次请求以 `turn/end` 的 `error.code === 'TRANSPORT'` 结束时，退避约 500ms 后自动重试 1 次（记为 `transportRetries: 1`，已完成的进展与结果保留）；已有一次重试、输入被丢弃、任务已取消或配置版本变化时不重试，连续两次 `TRANSPORT` 失败如实判为 `failed`。
- `list_tasks` 支持 `activeOnly`、`status[]`（7 种状态多选）、`limit`（默认 20）；当已取消但 runtime 仍在收敛时返回 `settling: true`。
- MCP 进度：客户端提供 progress token 时约每 30 秒发送一次（`DSH_MCP_BRIDGE_PROGRESS_MS` 可调）。
- 终止判定基于 `foldConsumedWork` 对**本任务 `eventBaseline` 之后**事件的折叠：
  - 丢弃未运行输入 → `cancelled`（`termination.droppedUnrun`、`consumedEnd` 保留细节）；
  - `completed/error/blocked/max-tokens/aborted` 保持映射；
  - 无有效结算终态 → `interrupted`。
- 取消不是回滚。

### 结果与截断

`result` 只包含本任务 assistant 消息的摘要：

| 字段 | 含义 |
| --- | --- |
| `finalText` | 最后一段 assistant 文本，最多 20,000 字符 |
| `toolCalls` | 最后 50 次工具调用（参数各最多 1,000 字符） |
| `textTruncated` / `totalTextLength` | 文本被截断时出现 |
| `toolCallsTruncated` / `totalToolCalls` | 工具调用被截断时出现 |

`progress.lastText` 保留最新文本尾部 300 字符；`approvalDiagnostics` 最多 40 条，仅记录本任务基线之后的审批事件。

### 卸载与恢复

- 插件卸载：`unloading=true`；owned handle 全部 dispose；非 owned 的运行任务 `detach` 并把记录标为 `interrupted`；随后 flush。
- 冷启动：`recoverTasks` 加载记录；有 live 且记录了 baseline 的任务继续观察；否则标 `interrupted`，提示可用 `sessionId` 显式恢复。
- owned LRU 上限 8；`remember()` 会先删除再插入以刷新最近使用，运行中的会话不淘汰。

---

## 8. 16 个 MCP 工具契约

所有工具通过 stdio 的 MCP 工具面暴露；错误以 `isError: true` 的文本返回。除 `harness_status` 与 `bridge_doctor` 外，其余所有工具都受 `enabled` 开关约束（关闭时直接拒绝）。

| # | 工具 | 输入 | 返回/行为 |
| --- | --- | --- | --- |
| 1 | `harness_status` | 无 | 开关、模式、模型、审批、权限、自动归档、永久删除支持、`startupError/storageError` |
| 2 | `bridge_doctor` | 无 | 只读自检：`status`(ok/warn/error)、`issues[]`、`storage`、`transport`、`sessions`、`models`、`services`、`pendingDeletes` |
| 3 | `list_models` | 无 | single/provider 模式下的允许模型与锁状态 |
| 4 | `list_workspaces` | 无 | `{id,title,path,sessions,isDefault}[]` |
| 5 | `list_sessions` | `workspace`，`includeArchived?` | `{workspace,sessions:[{sessionId,version,title,mcp,archived,pinned,live,owned,liveStatus,updatedAt}]}` |
| 6 | `release_session` | `sessionId` | 见 §5；只释放空闲 owned |
| 7 | `run_task` | `task`，`workspace?`，`sessionId?`，`provider?`，`model?`，`reasoningEffort?`，`title?`，`verbose?` | 阻塞到任务终态，返回 task view（`verbose` 默认 `true`） |
| 8 | `start_task` | 同上（无 `verbose`） | 立即返回完整 task view |
| 9 | `wait_task` | `taskId`，`timeoutSec?`，`verbose?` | 等待/超时返回 task view；不取消；活跃任务超时附 `nextAction: "wait_task"` |
| 10 | `get_task` | `taskId`，`verbose?` | 即时 task view（`verbose` 默认 `true`） |
| 11 | `wait_any` | `taskIds[]`，`timeoutSec?`，`verbose?` | 等待任一任务结束，返回 `{ timedOut, completed, pending, nextAction? }`；其余任务继续运行（`verbose` 默认 `false`） |
| 12 | `get_session_result` | `sessionId`，`verbose?` | 只读返回会话最近结果或状态；仅有磁盘会话返回 `status: "disk-only"`（`verbose` 默认 `false`） |
| 13 | `list_tasks` | `activeOnly?`，`status?: TaskStatus[]`，`limit?` | 任务摘要行（含 `settling?`） |
| 14 | `cancel_task` | `taskId` | 请求取消，返回 task view |
| 15 | `delete_session` | `sessionId`，`confirm` | `confirm:false` 预览；`confirm:true` 始终 `PERMANENT_DELETE_UNSUPPORTED` |
| 16 | `manage_sessions` | `workspace`，`action`，`mcpOnly?`，`olderThanDays?`，`includeArchived?`，`confirm?`，`previewToken?` | 归档/取消归档；`delete` 仅预览后拒绝 |

### task view（`run_task` / `start_task` / `wait_task` / `get_task` / `cancel_task`）

`{ taskId, ...record, settling?, summary?, idleSec? }`，其中 record 包含：`status`、`task`、`createdAt/startedAt/finishedAt`、`sessionId`、`workspace`、`cwd`、`provider/model/reasoningEffort`、`requestedSelection`、`effectiveSelection`、`configVersion/configSource`、`selectionEvidence`、`requestCount`、`eventBaseline`、`termination`、`approval`、`approvalDiagnostics`、`durability`、`persistenceError`、`baseline`、`progress`、`result`、`error`。

---

## 9. 错误码与失败处理

| 错误码 | 触发 | 调用方应做什么 |
| --- | --- | --- |
| `CONFIG_CONFLICT` | 路由/审批/配置版本冲突 | 对齐工具栏或去掉显式参数，不要猜测重试 |
| `SESSION_BUSY` | 会话运行中或有活动任务 | 等待/取消后再试 |
| `SESSION_NOT_MANAGED` | 磁盘恢复或接管非 ledger 会话 | 只恢复桥接管理的会话，或新建 |
| `SUBAGENT_NOT_CONTINUABLE` | `origin==='subagent'` | 不能通过此桥接继续 |
| `SESSION_CHANGED` | 准备期间 live 状态变化 | 重新检查后重试 |
| `UNOWNED_LIVE_SESSION` | 释放非 owned live | 直接传 sessionId 续跑，或在 Harness 关闭后重试 |
| `SESSION_NOT_FOUND` | 存储与内存都无法验证会话 | 确认 `sessionId` 与存储根 |
| `PERMISSION_PRESET_UNAVAILABLE` | 请求的预设不存在 | 在工具栏重选 |
| `APPROVAL_UNAVAILABLE` | approval 服务缺失 | 检查 Harness 服务 |
| `UNSUPPORTED_SESSION_STORAGE` | 存储根不是已核对的 `$DSH_HOME/sessions` JSONL | 不要移动文件绕过 |
| `PERMANENT_DELETE_UNSUPPORTED` | 任何确认删除 | 使用归档或官方工具手动处理 |
| `CONFIRMATION_REQUIRED` / `CONFIRMATION_EXPIRED` | 批量操作缺/过期 previewToken | 重新预览 |
| `INVALID_FILTER` / `PREVIEW_LIMIT` / `AMBIGUOUS_SESSION` / `INVALID_SESSION_ID` | 参数/范围问题 | 按错误文本修正 |
| `STORAGE_WRITE_FAILED` / `STORAGE_READ_FAILED` | `tasks.json`/ledger 写读失败 | 查磁盘与权限；保留备份 |
| `BRIDGE_UNLOADING` | HMR/卸载中 | 等待重载后重试 |
| `TOKEN_EMPTY` / `PIPE_SERVER_AUTH_FAILED` | relay 侧认证问题 | 检查 token/版本，不要关闭校验 |

失败原则：**先拒绝、后解释**；不在不确定状态下扩大权限、删除数据或接管他人运行时。

---

## 10. 可观测性与诊断

- `bridge_doctor` 汇总：`status`、`issues`、`readyState`、`storage`（`dshHome`/`sessionsRoot`/`rootValid`）、`transport`（pipe/endpoint/token/http）、`sessions`（ledger/live/owned/unowned/external/active/interrupted 计数）、`models`（providers/models/failedProviders）、`services`、`pendingDeletes`。
- 它不输出 token，也不修改任何状态。
- `bridge.log` 记录 token 生成、管道监听、任务生命周期、审批事件与配置冲突；注意日志可能含会话 ID 与工具名，分享前脱敏。
- `harness_status` 适合快速读开关与模型；`bridge_doctor` 适合排查“为什么连不上/为什么任务没动”。

### 工具栏 UI（Style A · Native Precision）与三视图控制

- 位置：`shell.overlay` 的右下角浮动控制面板；收起时是 `MCP` 状态胶囊（随待审批、活跃任务或自检状态联动提示），展开后提供**设置 / 任务 / 诊断**三个标签视图。
- 设置视图（[`src/client/index.tsx`](../src/client/index.tsx)）：桥接总开关、单模型/供应商模式、默认工作区、新建 MCP 会话权限预设及会话归档区。
- 任务视图（[`src/client/tasks-panel.tsx`](../src/client/tasks-panel.tsx)）：通过设置信箱 `inspect-status` 实时获取活跃、待审批、中断与可释放自有会话，支持经 `cancel-task` / `release-session` 直接取消活跃任务或释放空闲句柄。
- 诊断视图（[`src/client/doctor-panel.tsx`](../src/client/doctor-panel.tsx)）：展示服务端脱敏后的只读自检快照（桥接开关、本地管道与令牌、存储根目录、模型目录、服务依赖与待删除队列状态），不传输也不显示原始令牌或绝对路径。
- 视觉：Style A · Native Precision——贴合 Harness 的克制排版与明暗主题，强调状态徽标与锁定约束，不使用第三方设计语言。
- 实测：`0.2.2-rc.5` 隔离 Web 宿主中用真实浏览器验证三视图渲染、展开/收起、标签与开关切换均零报错、零溢出；实机截图见 [`docs/images/toolbar-settings.png`](images/toolbar-settings.png)、[`docs/images/toolbar-tasks.png`](images/toolbar-tasks.png)、[`docs/images/toolbar-doctor.png`](images/toolbar-doctor.png)（完整窗口见 [`docs/images/toolbar.png`](images/toolbar.png)）。

---

## 11. 验收标准

一个版本要被称为“可交付”，至少满足：

1. `npm run typecheck`、`npm run build`、`npm run check` 退出码 0；7 套离线测试全绿；`scripts/verify-dist.mjs` 校验 dist 清单、patch、client loader 与 bin 语法。
2. `git status --short` 只包含预期的源码/测试/文档改动，没有 `dist-package/`、`node_modules/`。
3. 与目标 Harness 版本的兼容声明是**范围**（当前 `>=0.3.0-rc.4 <0.3.1 || >=0.4.0-rc.2 <0.4.1-0`），并按实际环境记录离线与真机验证范围。
4. 文档明确区分「离线门禁」「实机测试」与明确不支持的「架构边界」（跨进程永久删除等）。
5. 涉及会话所有权、审批或删除的改动有对应回归用例（见 `tests/regression.mjs` 的 Issue #1 矩阵）。

### 已验证项目与架构边界

| 验证 / 能力项 | 状态 |
| --- | --- |
| 0.4.0-rc.2 离线全套（typecheck / build / 7 套测试含 `toolbar-inspect.mjs` / `verify-dist`） | 已通过（`0.5.0`） |
| 0.3.0-rc.4 离线全套（typecheck / build / 7 套测试） | 历史通过（`0.4.0`） |
| 0.2.2-rc.5 隔离安装、启动、管道、16 个 MCP 工具全过、Web client 资源 200 | 历史记录（Wave 6） |
| 0.4.0-rc.2 真机启动与浏览器 UI 复测 | 待 Node `>=24.22.3` 环境补测 |
| Style A 三视图工具栏真实浏览器渲染与交互（`设置 / 任务 / 诊断` 与 `MCP` 胶囊零报错、零溢出） | 已通过（实机图 `toolbar-{settings,tasks,doctor}.png`） |
| 跨进程永久删除 | **明确不支持（设计保护边界）** |

---

## 12. 设计决策记录（简）

1. **archive-only**：官方存储 API 没有可验证的跨进程安全删除边界，所有删除入口 fail-closed；归档保留文件/账本/工作区归属且可逆。
2. **不伪造释放能力**：官方 disposer 是创建者持有的 capability；对非 owned live 只做只读复用，另设 `UNOWNED_LIVE_SESSION` 解释原因。
3. **范围化 engines**：`engines.dsh` 被 DSH 的 `evaluatePluginCompatibility` 单独裁决；`0.5.0` 同时保留 `0.3.0-rc.4` 并适配 `0.4.0-rc.2`（排除 `0.4.1-alpha.1`），故使用 `>=0.3.0-rc.4 <0.3.1 || >=0.4.0-rc.2 <0.4.1-0`，并保持 `engines.node` 为 `^24.22.3 || >=26.13.1`。
4. **截断元信息**：结果长度上限保护上下文，同时显式给出 `textTruncated/totalTextLength` 等字段，避免调用方误以为拿到全量。
5. **`settling` 与 `status[]`**：取消后的收敛与“按 interrupted/failed 找回”是断线恢复的真实需求，状态过滤与收敛标志比反复轮询更可靠。
6. **保留 `id: mcp-bridge`**：设置命名空间与既有用户的 `cordis.patch.yml` 兼容；改名只动 repo/package/brand，不动 id。
7. **单包双端（方案一）**：0.2.2+ Web 与 Desktop 共用一份 `dist-package/`、同一前端与核心契约；用 `engines.dsh` 范围表达兼容窗口，而不是为两个 profile 分别构建。
8. **Style A · Native Precision**：工具栏贴合宿主原生排版与主题，优先呈现“当前锁定约束 + 状态”，避免把控制面板做成独立视觉产品；验证以真实浏览器截图（`docs/images/toolbar.png`）为准。

---

## 13. 参考

- 早期组件版权声明：[`FishCityBee/dsh-mcp-bridge`](https://github.com/FishCityBee/dsh-mcp-bridge)（MIT，见 `THIRD_PARTY_NOTICES.md`）。
- Harness 官方包：`@deepseek-ai/dsh-agent`、`dsh-user-approval`、`dsh-permission-presets`、`dsh-session-projection`、`dsh-workspace`（`0.4.0-rc.2`）。
- 工程成熟度参照（**仅规范，不取设计**）：[`DRAG0NM/Pare-DSH`](https://github.com/DRAG0NM/Pare-DSH)。
- 版本演进与实测记录：[`docs/development-plan.md`](development-plan.md)。
- Style A 三视图实机图：[`docs/images/toolbar-settings.png`](images/toolbar-settings.png)、[`docs/images/toolbar-tasks.png`](images/toolbar-tasks.png)、[`docs/images/toolbar-doctor.png`](images/toolbar-doctor.png)（完整窗口见 [`docs/images/toolbar.png`](images/toolbar.png)，`0.2.2-rc.5` Web 真实浏览器验证）。
