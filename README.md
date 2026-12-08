# dsh-mcp-bridge-web

English | [简体中文](README.zh-CN.md)

> **This repository is the DeepSeek Harness Web-profile port of [FishCityBee/dsh-mcp-bridge](https://github.com/FishCityBee/dsh-mcp-bridge) (MIT).** It targets the `web` profile on Harness **0.2.2-rc.1 through 0.2.2-rc.5** (`engines.dsh >=0.2.2-rc.1 <0.2.3`). Where this page and the historical desktop notes differ, this page wins.

```sh
git clone https://github.com/DRAG0NM/dsh-mcp-bridge-web.git
cd dsh-mcp-bridge-web
npm ci
npm run build
dsh plugin --profile web add "/absolute/path/to/dsh-mcp-bridge-web/dist-package"
# restart `dsh web`, then register dist-package/bin/stdio.mjs in your MCP client
```

**Status at 0.3.0 (2026-12-08):** `npm run check` is green on the offline suite (type check, build, six test suites, dist verification). The plugin was installed, loaded, and exercised over the pinned pipe on an isolated **0.2.2-rc.5** host; its bottom-right Web toolbar (`MCP` pill, popover dialog, mode tabs, archive section, and enable toggle) was also rendered and interacted with in a real browser against that isolated host without UI errors. Not yet verified here: a real authenticated model round (the isolated home had no provider credentials), the sidebar session menu entry in a live session list, and macOS/Linux real hosts. See [verification boundaries](docs/development-plan.md#4-未覆盖项诚实清单).

A visible control panel for Claude Code and Codex delegation to DeepSeek Harness. Choose the model, provider, workspace, and new-session permissions in the Harness Web toolbar; inspect task state through MCP; find, continue, release, and archive the resulting sessions.

> Third-party, unofficial integration. Not affiliated with or endorsed by DeepSeek, Anthropic, or OpenAI. Harness interfaces and MCP clients can change; check the compatibility notes before upgrading.

> **Archive-only maintenance:** permanent deletion is disabled in every plugin entry point. The compatible `autoCleanupDays` setting archives eligible MCP-created sessions, keeps their files, and uses the official non-stopping option; `0` turns automatic archival off. Old pending-delete files are retained unchanged and never executed. See [maintenance boundaries](docs/troubleshooting.md#cleanup-limitation-and-pending-deletions).

## Why this bridge?

- **Delegate selectively.** Send a narrow review, summary, documentation task, or investigation to Harness, then bring the result back to your main agent.
- **Keep responsibility clear.** The main agent still scopes the task, checks the result, and integrates useful work.
- **Keep controls visible.** Use Harness's Web toolbar for task constraints and its conversations for context; use MCP status/results to inspect execution rather than relying on a silent handoff.
- **Manage repeated delegation.** Find task IDs after a disconnect, continue managed sessions, release a bridge-owned idle agent, and archive conversations you want to keep.

Delegation can reduce the amount of work the main model performs, but it does not guarantee a fixed quota reduction, lower total cost, or faster completion. DeepSeek or your chosen provider can still charge for delegated work, and coordination, retries, and review still consume resources. See [choosing and measuring delegated tasks](docs/delegation.md).

## How it fits together

1. Claude Code, Codex, or another compatible MCP client sends a tool request.
2. `bin/stdio.mjs` relays it over a local named pipe/socket (TLS 1.3 with token-derived pins) to the plugin running in the Harness `web` profile.
3. A Harness agent uses the configured provider, workspace, and execution permissions.
4. The client receives the task result for review and further work.

The architecture, trust boundaries, session-ownership state machine, and error taxonomy are documented in [docs/design.md](docs/design.md).

**A local bridge does not mean local model inference.** Prompts and relevant workspace content may be sent to the provider configured in Harness. Check your provider's terms and your own data-sharing permissions before delegating private material.

## Quick start

Bridge version: **0.3.0**. Requires Node.js **22.19+**, npm, and a DeepSeek Harness install that provides the `web` profile (the verified range is `>=0.2.2-rc.1 <0.2.3`).

```sh
git clone https://github.com/DRAG0NM/dsh-mcp-bridge-web.git
cd dsh-mcp-bridge-web
npm ci
npm run build
npm run check     # optional: type check, build, six offline suites, dist verification
```

Install the built bundle into the Web profile, then restart `dsh web`:

```sh
dsh plugin --profile web add "/absolute/path/to/dsh-mcp-bridge-web/dist-package"
dsh --profile web
```

Register the relay in the client you use, with its absolute path:

```sh
# Claude Code
claude mcp add --transport stdio --scope user dsh-harness -- node "C:/path/to/dsh-mcp-bridge-web/dist-package/bin/stdio.mjs"

# Codex
codex mcp add dsh-harness -- node "C:/path/to/dsh-mcp-bridge-web/dist-package/bin/stdio.mjs"
```

Ask the client to call `harness_status`, `bridge_doctor`, `list_models`, and `list_workspaces` before starting a task. Then try one small task with no file changes. Model tasks can incur provider charges. See [installation, client timeouts, and upgrade steps](docs/installation.md) for complete instructions.

## Controls that matter

- **Model constraints:** single-model mode locks provider/model/effort. Provider mode also locks model/effort unless the user enables caller overrides; the provider stays locked.
- **Execution evidence:** requested and effective model selections are separate. `effectiveSelection` is populated only after the bridge observes a request, and does not prove provider acceptance or billing.
- **Permissions:** new-session presets use Harness's official permission service; that selector leaves existing sessions unchanged. Full access is a high-risk option, not a setup requirement.
- **Session ownership:** the bridge holds an `AgentHandle` only for agents it created or resumed (`owned`). A live session it does not own can be reused read-only when its route and approval policy match; `release_session` refuses to dispose it (`UNOWNED_LIVE_SESSION`). Subagent sessions are not continuable.
- **Task lifecycle:** start, wait, inspect, find (including by status), and cancel tasks. Client disconnects are separate from task cancellation; cancellation cannot undo completed effects.
- **Sessions:** continue bridge-managed conversations, release idle bridge-owned agents, and archive/unarchive sessions. Automatic maintenance only archives; permanent deletion is unavailable.

The default connection uses a local pipe/socket with the stdio relay, without opening a TCP port. Optional HTTP is off by default. Update the plugin and the entire relay together; 0.3.0 uses `tls-pinned-v3` and does not fall back to older handshakes.

## MCP tools

14 tools: `harness_status`, `bridge_doctor`, `list_models`, `list_workspaces`, `list_sessions`, `release_session`, `run_task`, `start_task`, `wait_task`, `get_task`, `list_tasks`, `cancel_task`, `delete_session`, and `manage_sessions`. Task results carry truncation metadata (`textTruncated`/`totalTextLength`, `toolCallsTruncated`/`totalToolCalls`); `list_tasks` filters by `status[]` and reports `settling`. The full contract is in [docs/usage.md](docs/usage.md#tool-reference).

## Documentation

- [Installation and Claude Code / Codex setup](docs/installation.md)
- [Configuration, model defaults, and permission boundaries](docs/configuration.md)
- [Tool reference, task recovery, session ownership, and maintenance](docs/usage.md)
- [Troubleshooting and FAQ](docs/troubleshooting.md)
- [Architecture and design decisions](docs/design.md)
- [Development history and compatibility matrix](docs/development-plan.md)
- [Delegating useful work](docs/delegation.md)
- [Third-party notices](THIRD_PARTY_NOTICES.md)
- [Contributing](CONTRIBUTING.md)
- [Security and responsible reporting](SECURITY.md)

## Permission boundaries

There are two separate decisions: whether your MCP client may call a bridge tool, and whether the Harness agent may perform an operation. Client-side MCP approval is not a replacement for Harness execution approval. Choosing a workspace does not by itself sandbox an agent.

Start in a disposable workspace with a small, read-only task. Keep credentials out of prompts, screenshots, and issue reports. Review substantive results before accepting changes. Back up important session data. Plugin deletion stays disabled until an official safe cross-process deletion boundary is available.

## Compatibility and verification

This bridge relies on version-specific Harness APIs and storage behavior. It targets `engines.dsh >=0.2.2-rc.1 <0.2.3`; other Harness versions, alternate profiles, and all client/platform combinations are not implied to be supported.

What has actually been run:

- `0.2.2-rc.1`: the full offline gate (`npm run check`: type check, build, six suites, `scripts/verify-dist.mjs`).
- `0.2.2-rc.5`: isolated `DSH_HOME` install (`dsh plugin --profile web add …`), startup, pinned pipe, 14 MCP tools, `harness_status`/`bridge_doctor`/`list_models`/`list_workspaces`, Web root 200, served `dsh-mcp-bridge-web/client.js`, and real-browser `shell.overlay` toolbar rendering/toggling with no UI errors.
- Not run here: a real authenticated model/tool round, the sidebar session menu item in a live session list, and macOS/Linux real hosts.

Historical maintainer records remain in Chinese: [reliability changes](docs/audit-2026-10-17.md), [desktop transport checks](docs/desktop-2026-10-18.md), [new-session permission checks](docs/ui-permissions-2026-10-18.md), and the [0.2.4 maintenance notes](docs/recheck-0.2.4.md). They describe older versions; the current verification state is in [docs/development-plan.md](docs/development-plan.md).

## Contribute

Bug reports, compatibility checks, translations, and focused pull requests are welcome in English or Chinese. Please read the [contribution guide](CONTRIBUTING.md), and keep secrets and private session content out of public reports. CI runs `npm ci` and `npm run check` on Ubuntu and Windows with Node 22.

## License

[MIT](LICENSE). Upstream attribution and dependency licenses are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
