# 任务、会话与工具

[English](usage.md) | 简体中文 | [README](../README.zh-CN.md)

本文对应桥接插件 **0.5.0**，面向 Harness **`web` 与 `desktop` profile**（`>=0.3.0-rc.4 <0.3.1 || >=0.4.0-rc.2 <0.4.1-0`）。两个 profile 暴露同一套 16 个工具；本仓离线验证已切至 `0.4.0-rc.2` 契约（并保留 `0.3.0-rc.4` 工作区兼容），历史 Web 浏览器实机记录保留在 `0.2.2-rc.5`（见[开发计划](development-plan.md)）。模型／审批配置见[配置与权限](configuration.zh-CN.md)；架构与会话所有权不变量见[设计文档](design.md)。

## 第一个任务

完成[状态检查](installation.zh-CN.md#不启动模型任务的接入检查)后，选择一个可丢弃的默认工作区，以及只读新会话预设。最小 `run_task` 输入示例：

```json
{
  "task": "Reply with BRIDGE_OK. Do not run tools or change files.",
  "title": "Connection check"
}
```

这会启动模型任务，可能产生供应商费用。省略模型／供应商／等级时使用[工具栏约束](configuration.zh-CN.md)，省略工作区时使用工具栏默认值。保留返回的 `taskId` 和 `sessionId`，它们不是同一个概念：

- **任务**是一次提交的工作及其状态／结果。
- **会话**保存对话上下文，可用于后续任务。

## 工具参考

共 16 个工具；所有错误都以 `isError: true` 的文本返回。

| 工具 | 参数 | 用途 |
| --- | --- | --- |
| `harness_status` | 无 | 开关、模型模式、权限、配置版本、启动／存储错误、归档与删除状态 |
| `bridge_doctor` | 无 | 只读健康快照（见下） |
| `list_models` | 无 | 工具栏当前允许选择的模型 |
| `list_workspaces` | 无 | Harness 工作区 ID、标题、路径、会话数、是否默认 |
| `list_sessions` | `workspace` 必填，`includeArchived?` | 会话行，含 `mcp`、`archived`、`pinned`、`live`、`owned`、`liveStatus` |
| `release_session` | `sessionId` | 释放桥接拥有的空闲 live agent；绝不处置其他 owner 的 agent |
| `run_task` | `task`，`workspace?`，`sessionId?`，`provider?`，`model?`，`reasoningEffort?`，`title?`，`verbose?` | 启动并等待一次任务；`verbose` 默认 `true` |
| `start_task` | 同上，无 `verbose` | 启动后返回 `taskId`，不等完成（完整视图） |
| `wait_task` | `taskId`，`timeoutSec?`，`verbose?` | 按 `taskId` 等待；超时只限制本次等待，不限制任务。`verbose` 默认 `true` |
| `get_task` | `taskId`，`verbose?` | 立即取得任务快照；`verbose` 默认 `true` |
| `wait_any` | `taskIds[]`，`timeoutSec?`，`verbose?` | 等待任一任务结束，其余任务继续运行。`verbose` 默认 `false` |
| `get_session_result` | `sessionId`，`verbose?` | 只读查询会话最近的结果或当前状态；`verbose` 默认 `false` |
| `list_tasks` | `activeOnly?`，`status?: TaskStatus[]`，`limit?` | 找回近期任务；默认 20 条 |
| `cancel_task` | `taskId` | 请求取消，并检查后续状态 |
| `delete_session` | `sessionId`，`confirm` | `confirm:false` 预览；`confirm:true` 始终拒绝永久删除 |
| `manage_sessions` | `workspace`，`action`，`mcpOnly?`，`olderThanDays?`，`includeArchived?`，`confirm?`，`previewToken?` | 预览／归档／取消归档；确认 `delete` 始终拒绝 |

使用桥接返回的 ID，不要自行编造会话 ID，也不要从文件路径推导它。

### `bridge_doctor`

返回结构化、只读的快照：

- `status`：`ok` | `warn` | `error`，以及 `issues[]`。
- `readyState`、`startupError`、`storageError`。
- `storage`：`dshHome`、`sessionsRoot`、`rootValid`，可选 `rootError`。
- `transport`：`pipePath`、`endpointFile`、`endpointReadable`、可选 `endpoint`、`tokenFile`、`tokenPresent`、可选 `tokenError`、`httpEnabled`、可选 `httpEndpoint`。
- `sessions`：`ledgerCount`、`liveCount`、`ownedLiveCount`、`unownedLedgerLiveCount`、`externalLiveCount`、`activeTasksCount`、`interruptedTasksCount`。
- `models`：`ok`、`providers`、`models`、`failedProviders`。
- `services`：`approvalAvailable`、`permissionPresetsAvailable`、`defaultPreset`。
- `pendingDeletes`。

它绝不输出 token，也不修改状态。全新 `DSH_HOME` 没有 sessions 目录、也没有模型目录时，报 `error`／`warn` 是符合事实的。

### `list_sessions`

每行包含 `sessionId`、`version`、`title`、`mcp`、`archived`、`pinned`、`live`、`owned`、`liveStatus`（`idle` / `running` / `null`）、`updatedAt`。`owned`/`liveStatus` 让[设计 §5](design.md#5-会话所有权状态机issue-1)的所有权状态可见，无需猜测。

### `release_session`

| 状态 | 结果 |
| --- | --- |
| owned 且空闲 | `{ sessionId, released: true }` —— dispose handle；会话文件与账本保留；不归档 |
| owned 但运行中／有活动任务 | `SESSION_BUSY` |
| live 但非 owned | `UNOWNED_LIVE_SESSION`（直接传 `sessionId` 续跑，或在 Harness 关闭它；插件不会处置它） |
| 无 live agent | `{ sessionId, released: false, reason: "not-live" }` |

### `list_tasks`

`status` 可多选：`queued`、`running`、`waiting_approval`、`done`、`failed`、`cancelled`、`interrupted`。行内包含 `taskId`、`status`、`task`（截断 80 字符）、`sessionId`、工作区标题、ISO `createdAt`；取消后 runtime 仍在收敛时带 `settling: true`，活动任务带 `summary`。

### 任务视图

`run_task`、`start_task`、`wait_task`、`get_task`、`cancel_task` 返回 `{ taskId, ...record, settling?, summary?, idleSec? }`。`run_task`、`wait_task`、`get_task` 接受 `verbose`，默认返回完整视图；`wait_any` 与 `get_session_result` 默认返回精简视图。传 `verbose: false` 时，视图用 `taskPreview`（任务文本前 120 字符）与 `result.recentTools`（最后 5 个工具名）代替完整 `task` 与 `result.toolCalls`。`wait_task` 在超时且任务仍活跃时附加 `nextAction: "wait_task"`；`wait_any` 返回 `{ timedOut, completed, pending, nextAction? }`，没有任何任务完成时附加 `nextAction: "wait_any"`。重要字段：

- `status`、`task`、`createdAt`/`startedAt`/`finishedAt`、`sessionId`、`workspace`、`cwd`。
- `provider`、`model`、`reasoningEffort`、`requestedSelection`、`effectiveSelection`、`configVersion`、`configSource`、`selectionEvidence`、`requestCount`。
- `progress`：`steps`、`toolCalls`、`lastTool?`、`lastText?`（最新文本尾部 300 字符）、`lastActivityAt`、`pendingApproval?`。
- `approval`、`approvalDiagnostics[]`（最多 40 条，仅本任务事件）。
- `termination`、`error`、`durability`、`persistenceError`、`baseline`、`eventBaseline`。
- `result`：`finalText`（≤20,000 字符）、`toolCalls`（最后 50 次，参数各 ≤1,000 字符）；被截断时附 `textTruncated` + `totalTextLength`、`toolCallsTruncated` + `totalToolCalls`。

截断元信息是权威的：没有标记就表示未被截断。

## 长任务、断线与取消

桥接不会因为任务耗时长而主动取消。MCP 客户端仍可能超时或断开；客户端提供 MCP progress token 时，桥接约每 30 秒发送进度，客户端不一定会显示。

对于单次工具调用存在超时限制的客户端（无论使用 Antigravity、Claude Code 还是 Codex）：

1. 只调用一次 `start_task`，保存 `taskId`。
2. 按客户端单次调用超时设置更低的 `timeoutSec` 调用 `wait_task`，例如在 Antigravity 默认 180 秒超时下传入 `{"taskId":"<返回的任务 ID>","timeoutSec":150}`（也可在 `mcp_config.json` 中调高 `timeoutSeconds`，或在 Codex / Claude Code 中调整对应超时）；单次等待建议不超过 300 秒。
3. 仍在执行时，按需要继续等待。避免高频调用 `get_task` 轮询。
4. 需要一次盯住多个任务时，把它们的 ID 与不超出客户端超时的 `timeoutSec` 传给 `wait_any`；任一任务结束即返回，已完成任务用精简视图，未完成任务给出简述；超时不会取消它们。
5. 之后要读取结果，或客户端只拿到会话时，用 `sessionId` 调用 `get_session_result`。它是只读的，默认精简视图，`verbose: true` 返回完整视图；只存在于磁盘的会话返回 `status: "disk-only"` 与 `result: null`。
6. 单次请求遇到 `TRANSPORT` 时会退避后自动重试 1 次，保留已完成的进展；连续两次 `TRANSPORT` 失败才把任务判为 `failed`。

在工具栏之外修改 `maxConcurrentTasks`（默认 `2`）或其他宿主配置会触发插件重载。重载会取消插件持有的任务（非自有附着任务 detach 并标为 `interrupted`），请在无活动任务时修改。

等待超时或客户端断线不会提出取消请求。重连后先用 `list_tasks`（可带 `status:["interrupted","failed"]`）找回任务，再决定是否重新提交。Harness 重启后，检查任务是否标为 `interrupted`；桥接不保证每个执行中的操作都能跨进程退出继续存活。

取消不是回滚。已经执行的文件操作、命令或供应商请求可能已经产生效果或费用。任务变为终态后检查结果，再管理会话或判断活动已完全停止。

任务状态包括 `queued`、`running`、`waiting_approval`、`done`、`failed`、`cancelled`、`interrupted`。按情况查看 `error`、`termination`、`approval` 和实际结果。`done` 不保证答案正确，也不保证达到你的验收标准。

官方 consumed-work fold 只处理本任务 `eventBaseline` 之后的事件。未运行输入被丢弃时映射为 `cancelled`，即使此前已消费的 turn 已 completed；`termination.droppedUnrun` 和完整 `consumedEnd` 保留这一区别。错误终态仍保留原错误详情及已有结果，桥接主动取消优先。普通 completed／error／blocked／max-tokens／aborted 保持既有映射，缺少有效结算终态时为 interrupted。

## 继续已有对话

在新任务中传入此前返回的 `sessionId`。桥接可继续以下状态：

- **owned**：handle 仍在，更新路由后执行。
- **disk only**（账本 + 会话文件）：从磁盘恢复，恢复后归插件所有。
- **unowned ledger live**：只读复用，仅当会话空闲且当前路由／审批策略与工具栏一致。

会拒绝：

- **external live**（不在插件账本）：`SESSION_NOT_MANAGED`。
- **subagent** 会话：`SUBAGENT_NOT_CONTINUABLE`。
- **运行中／busy**：`SESSION_BUSY`。
- 非 owned live 的**路由或审批冲突**：`CONFIG_CONFLICT`，错误文本给出实际路由。

应读取返回的 `effectiveSelection`，而不是仅凭工具栏显示就认定已实际发起对应模型请求。

## 归档与删除边界

**插件内不存在可执行的永久删除路径。** `delete_session` 和 `manage_sessions` 的 `action: "delete"` 保留兼容的只读预览接口；确认执行始终返回 `PERMANENT_DELETE_UNSUPPORTED`。令牌、`confirm: true`、工具栏命令或旧 pending 文件都不能授权删除。拒绝之前不会处置 owner、移除工作区归属或删除 ledger 记录。

旧待删除文件只读报告，绝不执行或改写。损坏或无法读取会明确报告，不能当作空队列。若仍运行旧插件，请先阅读[升级说明](troubleshooting.zh-CN.md#清理限制与待删除队列)。

归档保留会话文件、缓存、ledger 与工作区归属，可通过取消归档恢复。手动 `manage_sessions` 归档保留原有 `stopActivity: true` 行为：拒绝活动中的 MCP 任务后，可能请求停止其他本地可见活动，并取消置顶。自动路径独立实现，始终使用 `stopActivity: false`。

本进程没有 live agent 不证明所有 CLI／SDK 进程均空闲。如需永久删除，请在官方应用或工具中自行检查、手动处理，相关删除流程不在本次验证范围。

### 批量范围与预览

`manage_sessions` 接受：

- `workspace`：必填，工作区 ID、标题或路径。
- `action`：`archive`、`unarchive` 或 `delete`。
- `mcpOnly`：默认 `true`；设为 `false` 会包含个人／非 MCP 会话。
- `olderThanDays`：可选，有限且非负的天数过滤值。
- `includeArchived`：可选；删除默认包含已归档会话，取消归档始终考虑它们。
- `confirm`：省略或设为 `false` 表示预览。
- `previewToken`：操作范围包含非 MCP 会话时必填；其他预览也可使用。令牌不能启用永久删除。

下面只预览归档，不执行变更：

```json
{
  "workspace": "<list_workspaces 返回的工作区 ID>",
  "action": "archive",
  "mcpOnly": true,
  "confirm": false
}
```

预览返回 `{ workspace, action, dryRun: true, supported, mcpOnly, count, targets, previewToken, expiresInSec: 60, hint }`。决定前先查看具体目标 ID。得到授权后，在 **60 秒**内带同样的工作区／动作／范围、`confirm: true` 和返回的 `previewToken` 提交。令牌绑定具体 ID 及记录版本；之后新出现的匹配会话不会加入该预览。令牌过期或目标变化时，应重新预览和审阅，不要绕过检查。

`confirm: true` 是调用方提交的值，不是人已批准的独立证据；调用客户端仍需获得适当用户授权。单会话 `delete_session` 不使用批量预览令牌，应先核对具体会话并用 `confirm: false` 预览。

不再产生新的待删除记录。旧请求保持原样，包括无效或历史格式条目。所有永久删除执行在处置 owner 或消耗预览令牌之前就拒绝。

### 自动归档

兼容配置键 `autoCleanupDays` 默认 **0（关闭）**。正数表示仅自动归档旧 MCP 会话。插件启动 30 秒后运行，此后约每六小时一次；工具栏“立即自动归档”使用相同实现。修改天数在下一轮或立即操作时生效。MCP 启用开关不控制这个独立维护选项。

年龄依据可识别的当前最高代日志文件活动时间，不使用目录 mtime。已归档、本进程 live／busy、近期活动、未知／歧义活动或版本变化会跳过；身份、路径或官方活动检查失败会报告。异步读取后再次检查，向官方接口明确传入 `stopActivity: false`，由其拒绝已报告的活动，不请求停止任务。这不证明跨进程均空闲。

结果包含 `kind: "auto-archive"`、`schemaVersion: 1`、`archived`、`skipped`、`failed`；兼容字段 `deleted` 始终为 **0**。工具栏区分旧清理记录与新归档回执。归档保留日志、缓存、ledger 和工作区归属，可取消归档恢复，不释放会话文件占用的磁盘空间。仅支持已核对的 `$DSH_HOME/sessions` JSONL 根；自定义或大小写不同的其他根会拒绝。

## 本地数据与保留策略

`DSH_HOME` 默认是 `~/.dsh`。

| 路径 | 内容 |
| --- | --- |
| `$DSH_HOME/harness-mcp-token.txt` | 共享认证密钥 |
| `$DSH_HOME/mcp-bridge/bridge.log` | 桥接诊断日志 |
| `$DSH_HOME/mcp-bridge/tasks.json` | 活动任务与保留的终态历史，包括任务／结果元数据 |
| `$DSH_HOME/mcp-bridge/sessions.json` | MCP 创建会话的台账 |
| `$DSH_HOME/mcp-bridge/pending-deletes.json` | 历史删除请求：原样保留，只读诊断 |
| `$DSH_HOME/mcp-bridge/endpoint.json` | 已发布的本地端点信息 |
| `$DSH_HOME/sessions/` | Harness 会话存储，独立于桥接任务索引 |
| `$DSH_HOME/storages/session_projcache/sessions/` | 本版本使用的 Harness 会话投影缓存 |

任务索引保留全部活动记录，以及最近七天内最多 200 条终态记录。任务记录过期与删除 Harness 会话是两件事。写入失败时查看 `storageError`、`durability`、`persistenceError`；任务恢复依赖成功存储的状态。磁盘快照标记为 `durable`，内存记录只在匹配的写成功回执到达后才标为 durable；新写入与进度变化会作废旧回执，当前写失败会显示 degraded。冷加载只描述已保存的快照，不代表上次进程未落盘的后续进度。

把整个数据目录当作私密内容保护。任务记录可能包含提示词片段、路径、输出、工具参数和审批细节。删除一个会话，不会自动抹去已经发送到 MCP 客户端、模型供应商、备份或其他日志中的副本。
