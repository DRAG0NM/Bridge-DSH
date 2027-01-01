# Tasks, sessions, and tools

English | [简体中文](usage.zh-CN.md) | [README](../README.md)

This page documents bridge **0.5.0** for Harness **`web` and `desktop` profiles** (`>=0.3.0-rc.4 <0.3.1 || >=0.4.0-rc.2 <0.4.1-0`). Both profiles expose the same 16 tools; offline verification covers `0.4.0-rc.2` contracts (and retained `0.3.0-rc.4` workspace compatibility), and earlier Web browser verification was recorded on `0.2.2-rc.5` (see [development plan](development-plan.md)). For model/approval configuration see [configuration](configuration.md); for architecture and ownership invariants see [design](design.md).

## First task

After the [state checks](installation.md#verify-without-submitting-model-work), select a disposable default workspace and the read-only new-session preset. A minimal `run_task` input is:

```json
{
  "task": "Reply with BRIDGE_OK. Do not run tools or change files.",
  "title": "Connection check"
}
```

This launches model work and can incur provider charges. Omitted model/provider/effort use the [toolbar constraints](configuration.md); omitted workspace uses the toolbar default. Keep the returned `taskId` and `sessionId`: they identify different things.

- A **task** is one submitted unit of work and its result/status.
- A **session** holds conversation context and can be used for subsequent tasks.

## Tool reference

There are 16 tools. Every error is returned as an `isError: true` text result.

| Tool | Inputs | Purpose |
| --- | --- | --- |
| `harness_status` | none | Enabled state, model mode, permissions, config version, startup/storage errors, archive and deletion status |
| `bridge_doctor` | none | Read-only health snapshot (see below) |
| `list_models` | none | The model choices currently allowed by the toolbar |
| `list_workspaces` | none | Harness workspace IDs, titles, paths, session counts, default flag |
| `list_sessions` | `workspace` required, `includeArchived?` | Session rows with `mcp`, `archived`, `pinned`, `live`, `owned`, `liveStatus` |
| `release_session` | `sessionId` | Release an idle bridge-owned live agent; never disposes another owner's agent |
| `run_task` | `task`, `workspace?`, `sessionId?`, `provider?`, `model?`, `reasoningEffort?`, `title?`, `verbose?` | Start and wait for one task; `verbose` defaults to `true` |
| `start_task` | same, without `verbose` | Start a task and return its `taskId` without waiting (full view) |
| `wait_task` | `taskId`, `timeoutSec?`, `verbose?` | Wait by `taskId`; the timeout bounds this wait, not the task. `verbose` defaults to `true` |
| `get_task` | `taskId`, `verbose?` | Immediate task snapshot; `verbose` defaults to `true` |
| `wait_any` | `taskIds[]`, `timeoutSec?`, `verbose?` | Wait until any listed task finishes; the others keep running. `verbose` defaults to `false` |
| `get_session_result` | `sessionId`, `verbose?` | Read-only latest result or current state for a session; `verbose` defaults to `false` |
| `list_tasks` | `activeOnly?`, `status?: TaskStatus[]`, `limit?` | Find recent tasks; default limit 20 |
| `cancel_task` | `taskId` | Request cancellation; check the resulting state |
| `delete_session` | `sessionId`, `confirm` | `confirm:false` previews; `confirm:true` always refuses permanent deletion |
| `manage_sessions` | `workspace`, `action`, `mcpOnly?`, `olderThanDays?`, `includeArchived?`, `confirm?`, `previewToken?` | Preview/archive/unarchive; confirmed `delete` always refuses |

Use IDs returned by the bridge; never invent a session ID or derive one from a filesystem path.

### `bridge_doctor`

Returns a structured, read-only snapshot:

- `status`: `ok` | `warn` | `error`, plus `issues[]`.
- `readyState`, `startupError`, `storageError`.
- `storage`: `dshHome`, `sessionsRoot`, `rootValid`, optional `rootError`.
- `transport`: `pipePath`, `endpointFile`, `endpointReadable`, optional `endpoint`, `tokenFile`, `tokenPresent`, optional `tokenError`, `httpEnabled`, optional `httpEndpoint`.
- `sessions`: `ledgerCount`, `liveCount`, `ownedLiveCount`, `unownedLedgerLiveCount`, `externalLiveCount`, `activeTasksCount`, `interruptedTasksCount`.
- `models`: `ok`, `providers`, `models`, `failedProviders`.
- `services`: `approvalAvailable`, `permissionPresetsAvailable`, `defaultPreset`.
- `pendingDeletes`.

It never prints the token or modifies state. A fresh `DSH_HOME` with no sessions directory and no provider catalog legitimately reports `error`/`warn`.

### `list_sessions`

Each row: `sessionId`, `version`, `title`, `mcp`, `archived`, `pinned`, `live`, `owned`, `liveStatus` (`idle` / `running` / `null`), `updatedAt`. `owned`/`liveStatus` make the ownership state from [design §5](design.md#5-会话所有权状态机issue-1) visible without guessing.

### `release_session`

| State | Result |
| --- | --- |
| Owned and idle | `{ sessionId, released: true }` — disposes the handle; the session file and ledger remain; not archived |
| Owned but running / active task | `SESSION_BUSY` |
| Live but not owned | `UNOWNED_LIVE_SESSION` (reuse it with `sessionId`, or close it in Harness; the bridge will not dispose it) |
| No live agent | `{ sessionId, released: false, reason: "not-live" }` |

### `list_tasks`

`status` accepts any of `queued`, `running`, `waiting_approval`, `done`, `failed`, `cancelled`, `interrupted` (multi-select). Rows include `taskId`, `status`, `task` (truncated to 80 chars), `sessionId`, workspace title, ISO `createdAt`, plus `settling: true` while a cancelled task's runtime is still settling and `summary` for active tasks.

### Task view

`run_task`, `start_task`, `wait_task`, `get_task`, and `cancel_task` return `{ taskId, ...record, settling?, summary?, idleSec? }`. `run_task`, `wait_task`, and `get_task` accept `verbose` and default to the full view; `wait_any` and `get_session_result` default to the compact view. With `verbose: false` the view keeps `taskPreview` (the first 120 characters of the task) and `result.recentTools` (the last five tool names) in place of the full `task` and `result.toolCalls`. `wait_task` adds `nextAction: "wait_task"` when its timeout expires while the task is still active; `wait_any` returns `{ timedOut, completed, pending, nextAction? }` and adds `nextAction: "wait_any"` when nothing has finished. Important fields:

- `status`, `task`, `createdAt`/`startedAt`/`finishedAt`, `sessionId`, `workspace`, `cwd`.
- `provider`, `model`, `reasoningEffort`, `requestedSelection`, `effectiveSelection`, `configVersion`, `configSource`, `selectionEvidence`, `requestCount`.
- `progress`: `steps`, `toolCalls`, `lastTool?`, `lastText?` (latest text tail, 300 chars), `lastActivityAt`, `pendingApproval?`.
- `approval`, `approvalDiagnostics[]` (at most 40, this task's events only).
- `termination`, `error`, `durability`, `persistenceError`, `baseline`, `eventBaseline`.
- `result`: `finalText` (≤20,000 chars), `toolCalls` (last 50, each argument ≤1,000 chars), and when truncated: `textTruncated` + `totalTextLength`, `toolCallsTruncated` + `totalToolCalls`.

The truncation metadata is authoritative: a missing marker means the value was not truncated.

## Long tasks, disconnects, and cancellation

The bridge does not impose a duration-based task cancellation. MCP clients can still time out or disconnect. Progress is sent at roughly 30-second intervals when the client supplies an MCP progress token; a client may choose not to display it.

For clients with bounded per-call timeouts (regardless of whether you use Antigravity, Claude Code, or Codex):

1. Call `start_task` once and save its `taskId`.
2. Call `wait_task` with a `timeoutSec` below your client's per-call timeout, for example `{"taskId":"<returned task ID>","timeoutSec":150}` under Antigravity's default 180s call limit (or raise `timeoutSeconds` in `mcp_config.json`, `tool_timeout_sec` in Codex, or `timeout` in Claude Code). Keep a single wait at or below 300 seconds.
3. If the task is still active, wait again when appropriate. Avoid tight `get_task` polling.
4. To watch several tasks in one call, pass their IDs to `wait_any` with a `timeoutSec` inside your client's call limit; it returns as soon as one finishes, with compact views of finished tasks and brief rows for the pending ones. Its timeout does not cancel them.
5. To read a result later, or from a client that only has the session, call `get_session_result` with the `sessionId`. It is read-only and defaults to the compact view; `verbose: true` returns the full one. A session that exists only on disk returns `status: "disk-only"` with `result: null`.
6. A single request that fails with `TRANSPORT` is retried once after a short backoff, keeping work already completed. Two consecutive `TRANSPORT` failures end the task as `failed`.

Changing `maxConcurrentTasks` (default `2`) or another non-toolbar host setting triggers a plugin reload. A reload cancels tasks the plugin holds (non-owned attached work detaches as `interrupted`), so change such settings while no task is active.

A wait timeout or lost client connection does not request cancellation. Reconnect and use `list_tasks` (optionally `status:["interrupted","failed"]`) to find the task before submitting duplicate work. On a Harness restart, inspect whether a task is `interrupted`; the bridge does not promise that every in-flight operation survives a process exit.

Cancellation is not rollback. Files, commands, or provider requests already performed may have effects or charges. Wait until the task is terminal and inspect the result before managing its session or assuming all activity has stopped.

Task statuses are `queued`, `running`, `waiting_approval`, `done`, `failed`, `cancelled`, and `interrupted`. Review `error`, `termination`, `approval`, and the actual result as applicable. `done` is not a guarantee that the answer is correct or meets your acceptance criteria.

The official consumed-work fold is applied only to this task's `eventBaseline` suffix. A dropped unrun input maps to `cancelled`, including when an earlier consumed turn completed; `termination.droppedUnrun` and the full `consumedEnd` preserve that distinction. An error ending retains its error details and any result. Bridge-requested cancellation takes priority. Ordinary completed/error/blocked/max-tokens/aborted endings retain their mappings; an unaccounted ending is interrupted.

## Continuing a conversation

Supply the previously returned `sessionId` in a new task request. The bridge continues sessions in these states:

- **Owned**: the handle is still held; the route is updated and the task runs.
- **Disk only** (ledger + session file): the bridge resumes the session and then owns it.
- **Unowned ledger live**: read-only reuse, only while the session is idle and its current route/approval policy matches the toolbar.

It refuses:

- **External live** sessions (not in the bridge ledger): `SESSION_NOT_MANAGED`.
- **Subagent** sessions: `SUBAGENT_NOT_CONTINUABLE`.
- **Running/busy** sessions: `SESSION_BUSY`.
- **Route or approval conflicts** on unowned live sessions: `CONFIG_CONFLICT`, with the actual route in the message.

Read the returned `effectiveSelection` instead of assuming that a toolbar display alone proves a model request occurred.

## Archive and deletion boundaries

**There is no executable permanent-deletion path in the plugin.** `delete_session` and `manage_sessions` with `action: "delete"` remain compatible read-only preview interfaces; every confirmed execution returns `PERMANENT_DELETE_UNSUPPORTED`. Tokens, `confirm: true`, toolbar commands, and pending files cannot authorize deletion. No owner is disposed, workspace membership removed, or ledger entry deleted before refusal.

Old pending-delete files are only read and reported, never executed or rewritten. A malformed or unreadable file is reported explicitly rather than treated as an empty queue. See [upgrade notes](troubleshooting.md#cleanup-limitation-and-pending-deletions) if an older plugin is still running.

Archive keeps session files, cache, ledger, and workspace membership and can be reversed by unarchive. Manual `manage_sessions` archive retains its existing `stopActivity: true` behavior: after refusing active MCP tasks, it can request that other locally reported activity stop and drops the pin. The automatic path is separate and always uses `stopActivity: false`.

An absence of local live agents does not prove every CLI/SDK process is idle. For permanent deletion, inspect and handle the session yourself in the official application or tools; their deletion flows have not been verified here.

### Batch scope and preview

`manage_sessions` accepts:

- `workspace`: required workspace ID, title, or path.
- `action`: `archive`, `unarchive`, or `delete`.
- `mcpOnly`: defaults to `true`. Setting `false` includes personal/non-MCP sessions.
- `olderThanDays`: optional, finite nonnegative age filter.
- `includeArchived`: optional; deletion includes archived sessions by default, and unarchive always considers them.
- `confirm`: omit or set `false` to preview.
- `previewToken`: required for a batch that includes non-MCP sessions; available for other previews. It cannot enable permanent deletion.

A non-destructive archive preview example:

```json
{
  "workspace": "<workspace ID returned by list_workspaces>",
  "action": "archive",
  "mcpOnly": true,
  "confirm": false
}
```

The preview returns `{ workspace, action, dryRun: true, supported, mcpOnly, count, targets, previewToken, expiresInSec: 60, hint }`. Read the exact target IDs before deciding. For an approved execution, submit the same workspace/action/scope with `confirm: true` and the returned `previewToken` within **60 seconds**. The token binds concrete IDs and their recorded versions. New matching sessions are not added to that preview. If it expires or a target changes, preview and review again; do not bypass the check.

`confirm: true` is a caller-supplied value, not independent evidence that a person approved. The calling client must obtain the appropriate user authorization. The single-session `delete_session` flow does not use a batch preview token; review the specific session and use `confirm: false` first.

No new pending-delete records are created. Old pending requests stay untouched, including invalid or legacy entries. All permanent-delete execution refuses before acting on an owner or consuming a preview token.

### Automatic archival

The compatibility key `autoCleanupDays` defaults to **0 (off)**. A positive number enables archival of old MCP-created sessions only. Startup runs after 30 seconds; later passes run about every six hours. The toolbar's immediate-archive button uses the same routine. Changed days take effect on the next pass or immediate action. The MCP enabled switch does not control this separate maintenance setting.

The current recognized highest-generation log supplies the activity timestamp; directory mtime is ignored. Already archived, locally live/busy, recent, unknown/ambiguous, or changed sessions are skipped; failed identity/path/activity checks are reported. Checks repeat after asynchronous reads, and the official call receives `stopActivity: false`. The official registry may refuse reported activity; no stop is requested. This is not a cross-process idleness proof.

Results contain `kind: "auto-archive"`, `schemaVersion: 1`, `archived`, `skipped`, and `failed`; compatibility `deleted` is always **0**. The toolbar distinguishes old cleanup records from these receipts. Archive retains logs, cache, ledger, and workspace membership, supports unarchive, and does not reclaim session-file disk space. The checked JSONL root is `$DSH_HOME/sessions`; custom or case-distinct roots are refused.

## Local data and retention

`DSH_HOME` defaults to `~/.dsh`.

| Path | Contents |
| --- | --- |
| `$DSH_HOME/harness-mcp-token.txt` | Shared authentication secret |
| `$DSH_HOME/mcp-bridge/bridge.log` | Bridge diagnostic log |
| `$DSH_HOME/mcp-bridge/tasks.json` | Active tasks and retained terminal history, including task/result metadata |
| `$DSH_HOME/mcp-bridge/sessions.json` | Ledger of MCP-created sessions |
| `$DSH_HOME/mcp-bridge/pending-deletes.json` | Legacy deletion requests: retained unchanged, read-only diagnostics |
| `$DSH_HOME/mcp-bridge/endpoint.json` | Published local endpoint information |
| `$DSH_HOME/sessions/` | Harness session storage, separate from the bridge's task index |
| `$DSH_HOME/storages/session_projcache/sessions/` | Harness session projection cache used by this version |

The task index retains all active records plus at most 200 terminal records from the last seven days. Expiring a task record is separate from deleting a Harness session. Check `storageError`, `durability`, and `persistenceError` if writes fail; task recovery depends on successfully stored state. At-rest snapshots record `durable`; live records become durable only on a matching successful write receipt. New writes and progress mutations invalidate older receipts, and current write failures report degraded state. Cold load describes the saved snapshot, not unpersisted progress from a prior process.

Treat the entire data directory as private. Task records can contain prompt excerpts, paths, outputs, tool arguments, and approval details. Deleting a session does not by itself erase copies already sent to an MCP client, a model provider, backups, or other logs.
