<p align="center">
  <img src="docs/images/en/banner.svg" alt="Bridge-DSH — Visible delegation control panel and TLS-pinned MCP bridge for DeepSeek Harness" width="100%">
</p>

<p align="center">
  <b>English</b> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-0.3.0-4D6BFE?style=flat-square&labelColor=1F2328">
  <img alt="DeepSeek Harness" src="https://img.shields.io/badge/DSH-0.2.2--rc.1..rc.5-334155?style=flat-square&labelColor=1F2328">
  <img alt="Profiles" src="https://img.shields.io/badge/profiles-Web%20%26%20Desktop-334155?style=flat-square&labelColor=1F2328">
  <img alt="MCP Tools" src="https://img.shields.io/badge/MCP%20tools-16-16A34A?style=flat-square&labelColor=1F2328">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-334155?style=flat-square&labelColor=1F2328">
</p>

Bridge-DSH exposes DeepSeek Harness agents to Claude Code, Codex, and other MCP clients over a local TLS-pinned pipe, paired with an in-app bottom-right toolbar where you lock the provider, model, workspace, and new-session permissions.

Built for DeepSeek Harness **0.2.2+** (`engines.dsh >=0.2.2-rc.1 <0.2.3`), it ships as one bundle for both the `web` and `desktop` profiles.

> Third-party project, not affiliated with DeepSeek, Anthropic, or OpenAI. Harness APIs and MCP clients still change between releases; check the compatibility notes before upgrading.

> **Archive-only maintenance:** permanent deletion stays disabled across all plugin entry points. `autoCleanupDays` only archives idle MCP-created sessions using Harness's non-stopping option, keeps all session files, and leaves old pending-delete records untouched. See [maintenance boundaries](docs/troubleshooting.md#cleanup-limitation-and-pending-deletions).

## At a glance

<p align="center">
  <img src="docs/images/toolbar.png" alt="Bridge-DSH bottom-right control toolbar inside DeepSeek Harness Web" width="100%">
</p>
<p align="center"><sub>Bottom-right control panel in DeepSeek Harness Web 0.2.2-rc.5: status badge, locked constraints, mode switch, workspace/permission selectors, and archive controls.</sub></p>

## Why keep a control panel inside Harness?

- **Bound the model and provider in one place.** Lock a single model/reasoning effort, or lock a provider with optional per-call overrides. Callers cannot silently switch away from what you set in the UI.
- **Keep permissions explicit.** New-session presets (`read-only`, `workspace-write`, `danger-full-access`, or Harness default) only apply to newly created `[MCP]` sessions. Existing or resumed conversations keep their own permissions, and approvals stay one-shot.
- **Resume across restarts without losing context.** Idle `[MCP]` sessions reloaded by Harness after a restart or touched in the Web UI can still be continued when their route and approval policy match, instead of failing immediately with `CONFIG_CONFLICT`.
- **Inspect and recover long work.** Tasks persist locally (`tasks.json`) for 7 days, report progress notifications every 30s, expose `bridge_doctor` for read-only diagnostics, and let you release idle bridge-owned handles with `release_session`.

## Quick start

Requirements: Node.js **22.19+**, npm, Git, and DeepSeek Harness **0.2.2-rc.1 .. 0.2.2-rc.5**.

```sh
git clone https://github.com/DRAG0NM/Bridge-DSH.git
cd Bridge-DSH
npm ci
npm run build
```

Install `dist-package/` into the Harness profile you use (`web` or `desktop`):

```sh
# Web profile
dsh plugin --profile web add "/absolute/path/to/Bridge-DSH/dist-package"

# Desktop profile (0.2.2+ desktop build)
dsh plugin --profile desktop add "/absolute/path/to/Bridge-DSH/dist-package"
```

Restart Harness (`dsh web` or the desktop app), then register the stdio relay in your MCP client:

```sh
# Claude Code
claude mcp add --transport stdio --scope user dsh-harness -- node "/absolute/path/to/Bridge-DSH/dist-package/bin/stdio.mjs"

# Codex
codex mcp add dsh-harness -- node "/absolute/path/to/Bridge-DSH/dist-package/bin/stdio.mjs"
```

Open the bottom-right **MCP** pill in Harness, verify it is turned on, pick a default workspace, and check `harness_status`, `bridge_doctor`, and `list_models` from your client before running a task.

## Exposed MCP tools (16)

| Group | Tools | What they do |
|---|---|---|
| Diagnostics & discovery | `harness_status`, `bridge_doctor`, `list_models`, `list_workspaces` | Inspect bridge config, run read-only storage/pipe/catalog health checks, list allowed models and workspaces |
| Task execution | `run_task`, `start_task`, `wait_task`, `get_task`, `wait_any`, `list_tasks`, `cancel_task` | Run sync or background tasks, wait with progress updates, wait for whichever task finishes first, filter tasks by `status`, observe `settling` / truncation metadata, cancel work |
| Session lifecycle | `list_sessions`, `release_session`, `get_session_result`, `manage_sessions`, `delete_session` | Inspect `owned` / `liveStatus` flags, unload idle bridge-owned handles, read a session's latest result, batch archive/unarchive (permanent deletion always refuses) |

- A single `wait_task` call should use a `timeoutSec` of at most 300 seconds. A timeout never cancels the task, so wait again with the same `taskId`.
- `verbose: false` returns a compact view (`taskPreview` plus `result.recentTools`) instead of the full `task` and `result.toolCalls`. `run_task`, `wait_task`, and `get_task` default to the full view; `wait_any` and `get_session_result` default to the compact view.
- One failed request with `TRANSPORT` is retried once after a short backoff. Two consecutive `TRANSPORT` failures end the task as `failed`.
- Changing non-toolbar host settings (such as `maxConcurrentTasks`, default `2`) reloads the plugin and cancels tasks the plugin holds; attached work owned by another component detaches as `interrupted`. Change them while no task is active.

## How connections and permissions work

1. Your MCP client launches `dist-package/bin/stdio.mjs` over stdio.
2. The relay authenticates to the host plugin over a local Windows named pipe or Unix domain socket using mutually pinned TLS 1.3 keys derived from `$DSH_HOME/harness-mcp-token.txt` (`tls-pinned-v3`; optional HTTP stays off by default).
3. Client-side MCP tool approval and Harness execution approval are separate layers: allowing a client to call `run_task` does not bypass Harness tool/sandbox approvals inside the delegated session.

## Verification status

- **Offline gate (`npm run check`):** passes on `0.2.2-rc.1` (`tsc -p .`, `build.mjs`, `smoke`, `units`, `regression`, `pipe-security`, `recheck`, `maintenance`, and `scripts/verify-dist.mjs`). CI runs this on both `ubuntu-latest` and `windows-latest` (Node 22).
- **Isolated `0.2.2-rc.5` Web host:** verified `dsh plugin --profile web add`, server startup, TLS-pinned stdio relay, 16 MCP tools, `harness_status` / `bridge_doctor` / `list_models` / `list_workspaces`, Web client loading, and real-browser `shell.overlay` toolbar rendering and toggles with no UI errors.
- **Not run locally:** a full model/tool round with live provider credentials, clicking the sidebar session `...` menu entry, a `0.2.2+` Desktop binary, and macOS/Linux real hosts. Details live in [docs/development-plan.md](docs/development-plan.md).

## Documentation

- [Installation and client setup](docs/installation.md)
- [Configuration, model locking, and permissions](docs/configuration.md)
- [Tool reference, session ownership, and recovery](docs/usage.md)
- [Troubleshooting and maintenance boundaries](docs/troubleshooting.md)
- [Architecture and design specification](docs/design.md) · [Development plan and verification matrix](docs/development-plan.md)
- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

Historical records from the 0.2.x desktop baseline remain in Chinese: [audit-2026-10-17](docs/audit-2026-10-17.md), [desktop-2026-10-18](docs/desktop-2026-10-18.md), [ui-permissions-2026-10-18](docs/ui-permissions-2026-10-18.md), and [recheck-0.2.4](docs/recheck-0.2.4.md).

## License

[MIT](LICENSE). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for third-party and bundled dependency notices.
