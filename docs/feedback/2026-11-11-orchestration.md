# 2026-11-11 编排使用反馈（Claude 作为调度方）

背景：这一天用 `start_task / wait_task / get_task` 调度了 9 个 dsh 会话（改文案、实测后端链路、修审查意见、只读审查各 PR），其中 3 个是并行跑的。下面是使用中遇到的问题和改进建议，按影响排序。版本：`dsh-mcp-bridge` 0.2.4（profile web 链接 `dist-package`）。

## 1. 客户端断开会把正在跑的任务一起中止（影响最大）

- **现象**：`wait_task` 的 `timeoutSec` 设到 590 左右时，宿主侧两次报 `Connection closed`。之后 `get_task` 显示 `status: cancelled`，`termination: { kind: 'aborted', reason: { kind: 'disposed' } }`，任务停在一半，它开的队友也停了。用同一 `sessionId` 发一句“接着做”能续上，但已经丢了约 20 分钟的进度，需要重新核对现场。
- **期望**：任务标的是 `durability: durable`，调用方的 MCP 连接断开不应该中止 Harness 里正在跑的任务；断开只结束这一次 `wait_task`。
- **线索**：`src/index.ts` 里 socket `close` 触发 `mcp.close()`；`waitFor` 把 `extra.signal` 也放进了 race。需要确认连接关闭后，是否有路径把任务自己的 abort 也触发了。

## 2. 被中断的任务被标成 `cancelled`，而不是 `interrupted`

- `src/index.ts:542` 先判断 `signal.aborted || record.status === 'cancelled'`，后面 `reason.reason.kind === 'disposed' ? 'interrupted'` 这条分支就走不到了。
- 调用方据此会以为是被人主动取消，不会去续跑。建议 `disposed` 优先判成 `interrupted`，并在 `summary` 里写一句“宿主断开，可用 sessionId 续跑”。

## 3. 长时间 `wait_task` 的建议上限

- 实测 `timeoutSec ≤ 300` 一直稳定；590 两次断开。
- 建议在工具描述里写明推荐上限（例如 300 秒），或在服务端把单次等待截断到安全值，并在返回里给 `next: wait_task`，让调用方循环等待。

## 4. 返回内容太大，调度方的上下文很快被占满

- 每次 `get_task / wait_task` 都原样带回完整的 `task`（最长 2000 字）和 `result.toolCalls`（含每次调用的参数全文，常见 40～170 条）。一个审查任务的最终返回超过 20 KB，大部分是调度方不需要的工具调用参数。
- 建议：
  - 加 `verbose`（默认 false）。默认只返回 `status / progress / summary / result.finalText / termination`；
  - `toolCalls` 默认只给计数和最后几条的工具名；
  - `task` 正文只在 `start_task` 的回执里返回一次。

## 5. 上游传输错误没有自动重试

- 一次文案任务在读完代码、还没开始改时，因 `Connection error.`（`termination.error.code: TRANSPORT`）直接失败，`finalText` 为空。
- 建议对 `TRANSPORT` 这类瞬时错误自动重试一到两次（同一会话续跑），再报失败。

## 6. 跨会话引用结果

- 修审查意见的会话需要读“审查会话”的最终结论。现在只能由调度方把结论抄进新任务正文（容易漏、也占上下文）。
- 建议提供只读工具 `get_session_result(sessionId)`（返回该会话最近一次任务的 `finalText`），或允许 `start_task` 传 `contextFrom: [sessionId]`，由 Harness 把对方的最终回复注入新会话。

## 7. 小问题

- **路径解析**：`start_task` 的 `workspace` 传目录路径时，能自动建工作区并返回新的 id（这点很好）。但回执里的 `workspace` 字段有时缺失（`get_task` 才有），建议回执里也带上。
- **status 与 summary 不同步**：`durability: pending` 和 `durable` 在同一任务的相邻两次 `get_task` 之间来回切换，含义不清楚。建议在文档里说明这个字段，或不对外暴露。

## 做得好的地方

- 用同一 `sessionId` 续跑很顺，模型能自己核对现场、接着做。
- dsh 自己开队友并行（`spawn_teammate`）、跑 pr-check、开 PR、在 PR 里回复审查意见，全流程都能完成，调度方只需要验收。
- `wait_task` 在宿主侧被移到后台时任务不受影响，这个行为是对的；问题只在第 1 条的连接真正断开时。
