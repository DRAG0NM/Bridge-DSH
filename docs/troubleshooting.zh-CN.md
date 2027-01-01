# 排障与常见问题

[English](troubleshooting.md) | 简体中文 | [README](../README.zh-CN.md)

## 先检查这些

记录插件版本（`0.5.0` 或某个 commit）、Harness 版本与 profile（`web` 或 `desktop`）、Node 版本、操作系统和 MCP 客户端及版本。调用 `bridge_doctor`，并查看 `$DSH_HOME/mcp-bridge/bridge.log` 中相关的脱敏片段。不要共享 token 文件或整份私密会话存档。

`bridge_doctor` 会报告 `status`、`issues[]`、存储根是否有效、端点／令牌是否可读、账本与 live 计数（owned／unowned-ledger／external）、任务计数、模型目录、权限／审批服务以及待删除状态。它绝不输出密钥。

升级带有待删除队列的旧版本前，先阅读[清理限制与待删除队列](#清理限制与待删除队列)。

## 客户端无法连接

1. 确认目标 Harness 宿主正在运行（`dsh --profile web` 或桌面应用），且插件已加载。
2. 检查客户端是否指向真正的 `dist-package/bin/stdio.mjs`，同目录应有 `pipe-tls.mjs`。
3. 确认客户端能够启动 Node 24.22.3+；图形应用的 `PATH` 可能不同。
4. 确认中转脚本与 Harness 使用一致的账号、`DSH_HOME`、端点和 token 配置。
5. 升级后重连 MCP 客户端，旧中转进程不会自动变成新版。

出现 `PIPE_SERVER_AUTH_FAILED`、握手失败或缺失模块时，优先核对插件／中转脚本版本和路径，不要禁用 TLS 校验或对外暴露 HTTP 端点绕过问题。`TOKEN_EMPTY` 或 token 读取失败时，检查目标文件和权限，不要公开、盲目覆盖或重新生成凭据。

若 `bridge_doctor` 报告端点文件缺失，说明插件没有走到监听阶段。检查启动日志，以及插件是否因版本要求被禁用（见下）。

## 插件因 `engines.dsh` 被拒绝或禁用

DSH 依据构建产物 `dist-package/package.json` 的 `engines.dsh` 判断。当前范围是 `>=0.3.0-rc.4 <0.3.1 || >=0.4.0-rc.2 <0.4.1-0`。`0.5.0` 不支持旧版 `0.2.2-rc.x` 及 `0.4.1-alpha.1`；不满足的插件会在安装时被拒绝，或在 profile 启动时被禁用。

- 优先使用范围覆盖你所用 Harness 版本的构建。
- 如确需为某一对版本承担风险，显式授权：

  ```sh
  # 换成你使用的 profile（web 或 desktop）
  dsh plugin --profile web allow-version @drag0nm/bridge-dsh@0.5.0 --dsh-version 0.4.0-rc.2 --accept-risk
  ```

  豁免按“精确插件版本 + 精确运行时版本”生效；任一版本变化后要重新授予。不要手改 profile 绕过检查。

## `CONFIG_CONFLICT` 或模型选择不符合预期

读取 `harness_status` 和 `list_models`。供应商模式默认不允许调用方覆盖模型或推理等级。不要猜测并填写路由参数，让工具栏配置生效。确实需要调用方覆盖时，由你主动调整该设置，并选择受支持的值。

设置变化前排队的任务，若显式参数与新约束冲突，可能在启动检查时失败。另一种情况是**非插件拥有的 live 会话**：其当前路由（省略 effort 时先按模型默认值归一化）或审批策略与工具栏不一致时，桥接会返回 `CONFIG_CONFLICT`，而不是强行改写。重试前先看具体错误，不要重复提交已在运行的任务。

`effectiveSelection: null` 表示桥接尚未为该任务观察到匹配的模型请求，不能据此认定已使用某个供应商。

## 任务等待审批或操作被拒绝

打开对应 Harness 会话，检查实际权限预设和审批状态。MCP 客户端允许调用桥接，不代表智能体的文件或命令操作已经获得批准。

新会话选择器只影响以后新建的会话，改变它不会扩大已有会话权限。`never` 会拒绝需要审批的操作，不是自动批准模式。不要仅为去掉提示就选择完全权限。

## 调用超时或没有显示进度（Antigravity / Claude Code / Codex）

先通过 `list_tasks` 或 `get_task` 检查底层任务是否仍在活动，再用 `wait_task` 继续等待，不要直接重复提交。

- **Antigravity** 默认单次工具调用超时为 180 秒；超时中断不会取消 Harness 中的后台任务。先调用 `list_tasks`（可带 `activeOnly: true` 或 `status: ["running", "waiting_approval", "interrupted"]`）找回 `taskId`，再用 `wait_task(taskId, timeoutSec: 150)` 分段接续等待，或在 `mcp_config.json` 中调高 `timeoutSeconds`。
- **Claude Code** 或 **Codex** 可配合 `start_task` 与有上限的 `wait_task`，或调整各自客户端的超时配置。进度显示依赖客户端支持以及 MCP progress token。

客户端超时、桥接等待上限和取消任务是三件事，详见[长任务说明](usage.zh-CN.md#长任务断线与取消)。

## 工作区或会话错误

- **没有默认工作区：** 在工具栏选择，或明确传入目标工作区；不要自动替换成调用方当前目录。
- **`SESSION_NOT_MANAGED`：** 会话是 live 但不在桥接账本中，或对非桥接会话尝试了磁盘恢复。请使用桥接返回的会话。
- **`SESSION_BUSY`：** 会话正在运行，或仍被另一个桥接任务持有。等待其收敛，不要用删除强行处理。
- **`UNOWNED_LIVE_SESSION`：** live agent 属于 Harness 或其他组件，桥接不会处置它。可直接用其 `sessionId` 续跑，或先在 Harness 关闭它再重试释放。
- **`SUBAGENT_NOT_CONTINUABLE` / `NON_CONTINUABLE_ORIGIN`：** 子智能体会话（`origin: "subagent"`）及旁路／回溯会话（`"side"` / `"rewind"`）不能通过此桥接继续。
- **`SESSION_CHANGED`：** 准备期间 live 状态变化。重新读取 `list_sessions` 后重试。
- **`UNSUPPORTED_SESSION_STORAGE`：** 本版本的会话操作仅支持已核对的 `$DSH_HOME/sessions` 存储根（`0.3.0-rc.4` JSONL 或 `0.4.0-rc.2` SQLite）。不要移动文件或绕过校验来强行兼容。

## 存储错误

出现 `startupError`、`storageError`、`durability: degraded` 或 `persistenceError`，就不应假设任务索引已可靠保存。检查磁盘空间及目标数据目录访问权限，保留备份，并收集脱敏错误报告。不要在不理解后果时通过删除 `tasks.json`、`sessions.json` 或待删除状态来“修复”解析错误。

## 清理限制与待删除队列

**0.5.0 拒绝插件内所有永久删除执行。** `confirm: true`、预览令牌、工具栏、旧 mailbox 命令或自动维护都不能绕过。如需永久删除，请在官方应用或工具中自行检查、手动处理；相关删除流程不在本次验证范围，不提供 `rm` 绕过办法。

`autoCleanupDays` 现在只控制自动归档，`0` 关闭。旧 `pending-deletes.json` 保持原始字节，不执行、不清空、不迁移为已完成，MCP 和归档开关都不改变这一点。`harness_status.permanentDeletion.pending` 显示保留数量或明确的无法读取状态；JSON 损坏和读取错误不会当作空队列。

上述保证适用于本版修复后的 Web 构建，不适用于仍在运行的旧安装。旧版已有待删请求时，应先停止旧插件并保留备份，再升级／重载；不要为了隐藏警告清空队列。修复版无法恢复旧版本已经删除的数据。

自动归档保留日志、缓存、ledger 与工作区归属，使用 `stopActivity: false`，跳过本进程 live／busy 或不确定会话，并允许官方活动检查拒绝归档。这不证明跨进程均空闲，也不释放会话文件占用的磁盘空间。

## Harness 有 CLI 吗？

有。Harness 官方项目包含 CLI、headless、SDK、ACP 和 web 相关使用方式。本桥接现在面向 `web` profile，用 `dsh plugin --profile web add …` 安装，这是当前文档的主路径。

具体命令请以你所运行版本的官方 Harness CLI 文档为准。后台宿主或本文档之外的 profile 需要单独的配置与兼容性验证，不能从这些 profile 安装步骤直接推定可用。

## 免费吗？能绕过 Antigravity、Claude 或 Codex 额度吗？

不承诺固定节省比例或免费推理。桥接把任务交给 Harness 中配置的供应商，供应商费用和主智能体的协调／审阅开销仍然存在。它不改变供应商计费，也不增加 Antigravity、Claude 或 Codex 的账号权益。应衡量完整流程，而不是假设所有委派都更便宜。

## 适合我吗？

如果你已经使用 Harness、经常把边界清楚的任务交出去，并希望有可见的模型／权限控制和可继续、可释放的会话，这个流程更有价值。如果只需要一次直接模型调用，额外的插件、构建和运行中的 Harness 宿主可能没有必要。

尚未解决的问题可使用[缺陷模板](../.github/ISSUE_TEMPLATE/bug_report.md)，并参阅[贡献指南](../CONTRIBUTING.zh-CN.md)。安全问题遵循 [SECURITY.md](../SECURITY.md#安全说明)，不要公开利用细节。
