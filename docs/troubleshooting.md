# Troubleshooting and FAQ

English | [简体中文](troubleshooting.zh-CN.md) | [README](../README.md)

## Start here

Record the bridge version (`0.5.0` or a commit), Harness version and profile (`web` or `desktop`), Node version, operating system, and MCP client/version. Call `bridge_doctor` and read the relevant, redacted portion of `$DSH_HOME/mcp-bridge/bridge.log`. Never share the token file or a complete private session archive.

`bridge_doctor` reports `status`, `issues[]`, storage-root validity, endpoint/token readability, ledger/live counts (owned / unowned-ledger / external), task counts, model catalog, permission/approval services, and pending deletions. It never prints the secret.

When upgrading an older installation with pending deletions, read [Cleanup limitation](#cleanup-limitation-and-pending-deletions) before restarting the old plugin.

## The client cannot connect

1. Confirm the intended Harness host is running (`dsh --profile web` or the desktop app) and the plugin loaded.
2. Check the client points to the actual `dist-package/bin/stdio.mjs`, with `pipe-tls.mjs` beside it.
3. Confirm the client can launch Node 24.22.3+; GUI applications may have a different `PATH`.
4. Confirm the relay and Harness use the same account, `DSH_HOME`, endpoint, and token configuration.
5. After an upgrade, reconnect the MCP client. Old relay processes do not automatically become new ones.

`PIPE_SERVER_AUTH_FAILED`, handshake failures, or missing-module errors commonly call for checking bundle/relay versions and paths. Do not disable TLS checks or expose the HTTP endpoint to work around them. `TOKEN_EMPTY` or token read errors require checking the intended file and its permissions; do not publish, overwrite, or regenerate credentials blindly.

If `bridge_doctor` says the endpoint file is missing, the plugin did not reach its listen step. Check startup logs and whether the package was disabled by a version requirement (below).

## The plugin was refused or disabled for its `engines.dsh`

DSH evaluates `engines.dsh` from the built `dist-package/package.json`. The current range is `>=0.3.0-rc.4 <0.3.1 || >=0.4.0-rc.2 <0.4.1-0`. Earlier `0.2.2-rc.x` and `0.4.1-alpha.1` builds are not supported by `0.5.0`, and an unsupported plugin is refused at install or disabled at profile startup.

- Prefer a bridge build whose range includes your Harness version.
- If you deliberately accept the risk for an exact pair, grant it explicitly:

  ```sh
  # Use the profile you run (web or desktop)
  dsh plugin --profile web allow-version @drag0nm/bridge-dsh@0.5.0 --dsh-version 0.4.0-rc.2 --accept-risk
  ```

  Exemptions are per exact plugin version and runtime version; re-grant after either changes. Do not hand-edit profile files to bypass the check.

## `CONFIG_CONFLICT` or unexpected model choices

Read `harness_status` and `list_models`. By default, provider mode does not let the caller override the model or reasoning level. Omit guessed route parameters and let the toolbar settings apply. If you intentionally need caller overrides, change that setting yourself and choose a supported value.

A task queued before a settings change can fail at admission if its explicit parameters conflict. A **live session the bridge does not own** is another case: if its current route differs from the toolbar (after normalizing an omitted effort to the model default) or its approval policy conflicts, the bridge refuses with `CONFIG_CONFLICT` rather than retargeting it. Inspect the error before retrying, and do not duplicate a task that is already active.

`effectiveSelection: null` means the bridge has not observed a matching model request for the task. It is not proof that a particular provider was used.

## The task waits for approval or an operation is rejected

Open the relevant Harness session and inspect its actual permission preset and approval state. The MCP client's permission to call the bridge does not approve the agent's file or command operations.

The new-session selector affects only future new sessions. Changing it does not broaden the permissions of an existing session. `never` rejects operations that require approval; it is not an automatic-approval mode. Do not select full access merely to suppress a prompt.

## Calls time out or no progress appears (Antigravity / Claude Code / Codex)

Check whether the underlying task is still active with `list_tasks` or `get_task`. Then use `wait_task` instead of resubmitting duplicate work.

- In **Antigravity** (default 180-second per-call timeout), a timed-out `run_task` or `wait_task` call does **not** cancel the Harness task. Call `list_tasks` (for example with `activeOnly: true` or `status: ["running", "waiting_approval", "interrupted"]`) to locate the `taskId`, then resume with `wait_task` using `timeoutSec: 150` (below 180s), or raise `timeoutSeconds` in `mcp_config.json`.
- In **Claude Code** or **Codex**, pair `start_task` with bounded `wait_task` calls or configure the client's own tool timeout. Progress display requires client support and an MCP progress token.

Client timeouts, bridge wait limits, and task cancellation are different. See [long-task guidance](usage.md#long-tasks-disconnects-and-cancellation).

## Workspace or session errors

- **No default workspace:** choose one in the toolbar, or explicitly specify the intended workspace. Do not substitute the caller's current directory automatically.
- **`SESSION_NOT_MANAGED`:** the session is live but not in the bridge ledger, or a disk restore was attempted for a non-bridge session. Use a session returned by the bridge.
- **`SESSION_BUSY`:** the session is running, or another bridge task still holds it. Wait for it to settle; do not force it with deletion.
- **`UNOWNED_LIVE_SESSION`:** the live agent belongs to Harness or another component. The bridge will not dispose it. Continue it with its `sessionId`, or close it in Harness before retrying a release.
- **`SUBAGENT_NOT_CONTINUABLE` / `NON_CONTINUABLE_ORIGIN`:** sessions created by a subagent (`origin: "subagent"`) or non-primary origin (`"side"`, `"rewind"`) cannot be continued through this bridge.
- **`SESSION_CHANGED`:** the live state changed during preparation. Re-read `list_sessions` and retry.
- **`UNSUPPORTED_SESSION_STORAGE`:** this version only supports the checked `$DSH_HOME/sessions` root (`0.3.0-rc.4` JSONL or `0.4.0-rc.2` SQLite) for session operations. Do not move files or bypass validation to force compatibility.

## Storage errors

`startupError`, `storageError`, `durability: degraded`, or `persistenceError` mean you should not assume the task index is durably saved. Check disk space and access to the intended data directory, preserve a backup, and collect a redacted error report. Do not “fix” a parse error by deleting `tasks.json`, `sessions.json`, or pending-delete state without understanding the consequences.

## Cleanup limitation and pending deletions

**0.5.0 refuses all plugin permanent-deletion execution.** Neither `confirm: true`, a preview token, the toolbar, a legacy mailbox command, nor automatic maintenance can bypass this. If permanent deletion is required, inspect and handle it yourself in the official application or tools; those deletion flows have not been verified here. No `rm` workaround is recommended.

`autoCleanupDays` now controls automatic archival only; `0` disables it. Old `pending-deletes.json` data is retained byte-for-byte and never executed, cleared, or migrated as completed, regardless of the MCP switch or archival setting. `harness_status.permanentDeletion.pending` reports its count or an explicit unreadable state. Invalid JSON and read errors are not treated as an empty queue.

These guarantees apply to this fixed Web build, not a still-running older installation. Before upgrading/reloading an older version with queued deletion requests, stop that old plugin and keep a backup. Do not erase its queue just to hide a warning. The fixed version does not repair data already deleted by an older version.

Automatic archival preserves logs, cache, ledger, and workspace accounting and uses `stopActivity: false`. It skips local live/busy and uncertain sessions and allows the official activity check to refuse archival. It does not prove cross-process idleness and does not reclaim session-file space.

## Does Harness have a CLI?

Yes. The official Harness project includes CLI, headless, SDK, ACP, and web-related workflows. This bridge targets the `web` profile and is installed with `dsh plugin --profile web add …`; that is the documented main path now.

See the official Harness CLI documentation for the release you run. A background host or a profile other than the one documented here would need its own configuration and compatibility validation; it is not established by these profile instructions.

## Is it free? Does it bypass Antigravity, Claude, or Codex quotas?

No fixed savings or free inference are promised. The bridge delegates work to the provider configured in Harness. Provider charges and the main agent's coordination/review costs still apply. It does not alter provider billing or grant extra Antigravity, Claude, or Codex entitlement. Measure the complete workflow rather than assuming every delegated task is cheaper.

## Is this the right workflow for me?

It is most useful when you already use Harness, repeatedly delegate bounded work, and want visible model/permission controls plus reusable, releasable sessions. If you only need a single direct model call, the additional plugin, build, and running Harness host may be unnecessary overhead.

For unresolved issues, use the [bug template](../.github/ISSUE_TEMPLATE/bug_report.md) and the [contribution guide](../CONTRIBUTING.md). For security problems, follow [SECURITY.md](../SECURITY.md) without posting exploit details publicly.
