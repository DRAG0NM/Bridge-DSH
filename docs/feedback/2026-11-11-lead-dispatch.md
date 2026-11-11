# 2026-11-11 调度反馈（Lead 会话，补充 #2）

Claude 作为 Lead 今天用 bridge 派了约 25 个任务（修复、并行双审查、合 main）。#2 已记录的断连中止、`cancelled` 误标、返回体过大、传输错误不重试不再重复，这里只补三条。

## 1. 改 `maxConcurrentTasks` 会取消所有在跑任务（含别的调用方的）

- 现象：把 `~/.dsh/profiles/web/cordis.patch.yml` 里 `maxConcurrentTasks` 从 6 改到 20 后，桥接重载，当时在跑的 5 个任务全部变成 `cancelled`，其中一个是另一个调用方派的（`HWICT-showcase-live`）。调用方的 `wait_task` 同时收到 `Connection closed`。
- 原因推测：配置文件变更触发插件重载，MCP 连接断开后走了 #2 第 1 条的中止路径。
- 建议：`maxConcurrentTasks` 只是 `Semaphore` 的上限（`src/index.ts:196` 已经用闭包读 `config.maxConcurrentTasks`），可以做成不重载即可生效；若必须重载，先等在跑任务结束或把它们标 `interrupted` 并可续跑。文档里注明“改配置会中断在跑任务”。

## 2. 桥接重启后，昨天自己创建的 `[MCP]` 会话续跑报 `CONFIG_CONFLICT`

- 现象：`start_task` 带 `sessionId`（`[MCP] 优化二轮 批H PR120`，本插件昨天创建），没有传任何 model/effort 覆盖，立即失败：`CONFIG_CONFLICT: 非本插件拥有的 live 会话不能安全切换模型或审批配置`。
- 原因：`owned` 是进程内 Map（`src/index.ts:366`），重启后丢失；同时网页端已把这个会话载入为 live，于是落到 `:375` 的分支。账本（`ledger`）里其实有这条记录。
- 建议：`ledger` 里有记录、且本次请求没有要求切换模型/审批时，允许接管 live 会话（或只追加消息，不改配置）；错误信息里说明“这是重启后丢失所有权”，并给出可执行的出路（例如“在网页关闭该会话后重试”或“开新会话”）。

## 3. 缺少“等任意一个完成”

- 现象：Lead 常同时挂 4～6 个任务（两条修复线 + 两位并行审查者），只能对某一个 `wait_task`，其他任务先完成也要等这一个返回，或者反复 `get_task` 轮询。
- 建议：加 `wait_any({taskIds, timeoutSec})`，返回第一个结束的任务（及其余任务的简短进度）。配合 #2 提到的精简返回体，调用方上下文消耗会小很多。

## 4. 任务因供应商传输错误失败后，会话不释放，续跑一律 `SESSION_BUSY`

- 现象：4 个审查任务同一时刻以 `termination.kind=error, code=TRANSPORT`（`Connection error.`）失败，状态 `failed`。随后对同一 `sessionId` 续跑，立即失败：`SESSION_BUSY: Harness 中的会话仍在运行`（`src/index.ts:368`），十几分钟后仍然如此。调用方只能换新会话，丢掉原会话的上下文和中间产物线索。
- 原因推测：bridge 把任务记录标成 `failed`，但 `owned` 里 agent 的 `status` 仍是 `running`，传输错误路径没有让 agent 回到空闲。
- 建议：传输错误终止时同步把 agent 置回空闲（或在 `continueAgent` 里发现记录已终态时先收尾再继续）；对 `TRANSPORT` 这类可重试错误，自动退避重试一两次再判失败（与 #2 的“传输错误不重试”合并处理）。
