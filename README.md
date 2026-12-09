<p align="center">
  <img src="docs/images/en/banner.svg" alt="Bridge-DSH — Visible delegation control panel and TLS-pinned MCP bridge for DeepSeek Harness" width="100%">
</p>

<h1 align="center">Bridge-DSH</h1>

<p align="center">
  <b>English</b> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

<p align="center">
  <img alt="npm" src="https://img.shields.io/npm/v/@drag0nm/bridge-dsh?style=flat-square&color=4D6BFE&labelColor=1F2328">
  <img alt="DeepSeek Harness" src="https://img.shields.io/badge/DSH-0.2.2--rc.1..rc.5-334155?style=flat-square&labelColor=1F2328">
  <img alt="Profiles" src="https://img.shields.io/badge/profiles-Web%20%26%20Desktop-334155?style=flat-square&labelColor=1F2328">
  <img alt="MCP Tools" src="https://img.shields.io/badge/MCP%20tools-16-16A34A?style=flat-square&labelColor=1F2328">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-334155?style=flat-square&labelColor=1F2328">
</p>

Delegating coding work from Antigravity, Claude Code, or Codex into an external agent runtime breaks down fast when clients silently swap models mid-run, background tasks stall on invisible approvals or drop on a transport blip, and a host reload turns active sessions into `CONFIG_CONFLICT`.

**Bridge-DSH** places a native bottom-right control panel (`Settings`, `Tasks`, `Doctor`) directly inside DeepSeek Harness behind a mutually pinned local TLS 1.3 pipe (`tls-pinned-v3`). You lock routing, workspace defaults, and new-session permissions in one place, inspect live tasks or cancel and release handles right in the browser, and continue idle `[MCP]` sessions across restarts—delivered from a single `dist-package/` bundle for both `web` and `desktop` profiles (`0.2.2+`).

## Features

<table>
  <tr>
    <td width="33%" valign="top">
      <strong>Bottom-right control gate</strong><br>
      Lock one model and reasoning effort, or pin a provider with optional per-call overrides. New-session presets (<code>read-only</code>, <code>workspace-write</code>, <code>danger-full-access</code>, or default) apply only to newly created <code>[MCP]</code> sessions.
    </td>
    <td width="33%" valign="top">
      <strong>Mutually pinned TLS 1.3 pipe</strong><br>
      <code>bin/stdio.mjs</code> connects over a Windows named pipe or Unix domain socket with role-derived keys from <code>$DSH_HOME/harness-mcp-token.txt</code> (<code>tls-pinned-v3</code>). Optional HTTP stays off by default.
    </td>
    <td width="33%" valign="top">
      <strong>Restart adoption &amp; retry</strong><br>
      Idle <code>[MCP]</code> sessions reloaded after a restart resume cleanly whenever route and approval policy match. Single transient <code>TRANSPORT</code> failures retry once automatically, and <code>tasks.json</code> persists for 7 days.
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <strong>Lean scheduling &amp; <code>wait_any</code></strong><br>
      Fan out concurrent runs with <code>start_task</code>, catch whichever finishes first via <code>wait_any</code>, inspect <code>get_session_result</code>, and trim payloads with compact <code>verbose: false</code> views.
    </td>
    <td width="33%" valign="top">
      <strong>Live Tasks, Doctor &amp; archive safety</strong><br>
      Track active, approval-waiting, and interrupted tasks in real time, cancel runs or release idle handles in the UI, and run redacted <code>Doctor</code> checks. Non-destructive archive protection keeps all session files intact.
    </td>
    <td width="33%" valign="top">
      <strong>One bundle, both profiles</strong><br>
      Built for DeepSeek Harness <code>&gt;=0.2.2-rc.1 &lt;0.2.3</code>. The same compiled <code>dist-package/</code> installs directly into both <code>--profile web</code> and <code>--profile desktop</code>.
    </td>
  </tr>
</table>

## Inside Harness: toolbar &amp; architecture

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/toolbar-settings.png" alt="Bridge-DSH Settings view in DeepSeek Harness Web" width="100%">
      <br>
      <b>Settings</b> — Lock model or provider overrides, default workspace, new-session permissions, and reversible archive controls above the bottom <code>MCP</code> pill.
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/toolbar-tasks.png" alt="Bridge-DSH Tasks view in DeepSeek Harness Web" width="100%">
      <br>
      <b>Tasks</b> — Live counts for active, approval-waiting, interrupted, and releasable sessions, with one-click cancel and idle handle release.
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/toolbar-doctor.png" alt="Bridge-DSH Doctor view in DeepSeek Harness Web" width="100%">
      <br>
      <b>Doctor</b> — Redacted health snapshot across bridge toggle, local pipe and token, storage root, model catalog, and retained queue state.
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/architecture.svg" alt="Bridge-DSH TLS-pinned pipe, control gate, and restart adoption architecture" width="100%">
      <br>
      <b>Architecture &amp; adoption</b> — Mutually pinned <code>tls-pinned-v3</code> relay into the 3-tab control gate, with cross-restart session adoption and archive-only protection.
    </td>
  </tr>
</table>

## Quick start & installation

Requirements: Node.js **22.19+** and DeepSeek Harness **0.2.2+** (`>=0.2.2-rc.1 <0.2.3`). Install the prebuilt [`@drag0nm/bridge-dsh`](https://www.npmjs.com/package/@drag0nm/bridge-dsh) package into the Harness profile you run (`web` or `desktop`):

```sh
# Web profile
dsh plugin --profile web add @drag0nm/bridge-dsh

# Desktop profile (0.2.2+ desktop build)
dsh plugin --profile desktop add @drag0nm/bridge-dsh
```

Restart Harness (`dsh web` or the desktop app), then register the stdio relay in your MCP client (substitute `~/.dsh` if your `DSH_HOME` is custom):

```sh
# Antigravity (Web profile example)
agy mcp add dsh-harness -- node "$HOME/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"

# Claude Code (Web profile example)
claude mcp add --transport stdio --scope user dsh-harness -- node "$HOME/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"

# Codex (Web profile example)
codex mcp add dsh-harness -- node "$HOME/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"
```

<details>
<summary><b>Antigravity <code>mcp_config.json</code> timeout &amp; eager tools (optional)</b></summary>

`agy mcp add` writes the stdio command, while `timeoutSeconds` and `tools.<name>.eager` are edited manually in `~/.gemini/config/mcp_config.json` (or `<workspace>/.agents/mcp_config.json`) and preserved across `agy mcp disable` / `enable`. With Antigravity's default 180s call limit, raise `timeoutSeconds` (e.g. `600`, or `-1`) or pair `start_task` with `wait_task(timeoutSec: 150)`.

```json
{
  "mcpServers": {
    "dsh-harness": {
      "command": "node",
      "args": ["/path/to/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"],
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

Open the bottom-right **MCP** pill in Harness, confirm the bridge switch is on, pick a default workspace, and verify connectivity with `harness_status`, `bridge_doctor`, and `list_models`.

<details>
<summary><b>Build from source instead (optional)</b></summary>

```sh
git clone https://github.com/DRAG0NM/Bridge-DSH.git
cd Bridge-DSH
npm ci
npm run build
dsh plugin --profile web add "/absolute/path/to/Bridge-DSH/dist-package"
```

</details>

## MCP tool surface (16)

| Group | Tools | Purpose |
|---|---|---|
| Diagnostics &amp; discovery (4) | `harness_status`, `bridge_doctor`, `list_models`, `list_workspaces` | Inspect toolbar locks and bridge config, run redacted pipe/storage/catalog health checks, list allowed models and workspaces |
| Task execution (7) | `run_task`, `start_task`, `wait_task`, `get_task`, `wait_any`, `list_tasks`, `cancel_task` | Run sync or background tasks, wait with 30s progress updates, catch the first finished task across multiple IDs, filter by `status`, observe `settling` / truncation metadata, cancel active work |
| Session lifecycle (5) | `list_sessions`, `release_session`, `get_session_result`, `manage_sessions`, `delete_session` | Inspect `owned` / `liveStatus` flags, unload idle bridge-owned handles, read the latest session result, batch archive or unarchive (`delete_session` previews and protects files by refusing permanent deletion) |

<details>
<summary><b>Tool reference &amp; runtime behavior</b></summary>

- **Diagnostics &amp; discovery:** `harness_status` returns switch state, model/provider mode, approval/permission settings, archive config, and startup/storage errors. `bridge_doctor` runs read-only checks on storage root, pipe/endpoint/token, sessions, models, services, and pending-delete records without printing secrets. `list_models` lists permitted providers/models under the active lock; `list_workspaces` lists Harness workspaces and marks the default.
- **Task execution &amp; compact views:** `run_task` blocks until completion and `start_task` returns immediately. `wait_task` accepts `timeoutSec` (keep it below your client's per-call timeout—such as `150` under a default `180s` limit and typically `<= 300`; a timeout never cancels the task and returns `nextAction: "wait_task"` while active). `wait_any` accepts `timeoutSec` under the same rule and returns as soon as one of `taskIds[]` finishes while others keep running. `get_task` reads current state non-blockingly, `list_tasks` filters by `activeOnly` / `status[]` / `limit` and exposes `settling`, and `cancel_task` requests cancellation. Passing `verbose: false` returns `taskPreview` + `result.recentTools` instead of full `task` + `result.toolCalls` (`run_task`, `wait_task`, `get_task` default to `true`; `wait_any` and `get_session_result` default to `false`).
- **Session lifecycle:** `list_sessions` reports `owned`, `live`, and `liveStatus` flags per workspace. `release_session` disposes an idle bridge-owned handle and leaves session files intact. `get_session_result` returns the latest task summary, live state, or `disk-only` status. `manage_sessions` previews and executes reversible archive/unarchive actions; `delete_session` keeps session files protected and always refuses permanent deletion (`PERMANENT_DELETE_UNSUPPORTED`).
- **Transport &amp; approval layers:** A single `TRANSPORT` failure retries once automatically after a short backoff (`transportRetries: 1`); two consecutive failures mark the task `failed`. Client-side MCP tool approval and Harness execution approval stay separate layers—allowing `run_task` never bypasses Harness sandbox or approval gates. Changing non-toolbar host settings (such as `maxConcurrentTasks`, default `2`) reloads the plugin and cancels held tasks while detaching unowned work as `interrupted`.

</details>

## Configuration & documentation

- [Installation and client setup](docs/installation.md)
- [Configuration, model locking, and permissions](docs/configuration.md)
- [Tool reference, session ownership, and recovery](docs/usage.md)
- [Troubleshooting and maintenance boundaries](docs/troubleshooting.md)
- [Architecture and design specification](docs/design.md) · [Development plan and verification matrix](docs/development-plan.md)
- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

Historical records from the 0.2.x desktop baseline remain in Chinese: [audit-2026-10-17](docs/audit-2026-10-17.md), [desktop-2026-10-18](docs/desktop-2026-10-18.md), [ui-permissions-2026-10-18](docs/ui-permissions-2026-10-18.md), and [recheck-0.2.4](docs/recheck-0.2.4.md).

## License

[MIT](LICENSE). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for third-party and bundled dependency notices.

## More by DRAG0NM

- [Pare-DSH](https://github.com/DRAG0NM/Pare-DSH) — DeepSeek Harness plugin wrapping Pare's read-only AI disk investigation and approval-gated reversible cleanup.
- [Protean-DSH](https://github.com/DRAG0NM/Protean-DSH) — Circuit design as data: schematic, netlist, and ERC engine giving DeepSeek Harness agents a native EDA workflow.
- [Matlab-DSH](https://github.com/DRAG0NM/Matlab-DSH) — Run MATLAB / GNU Octave locally or control a signed-in MATLAB Online session from DeepSeek Harness.
- [astro-theme-interleaf](https://github.com/DRAG0NM/astro-theme-interleaf) — Multilingual Astro blog theme for quiet reading, refined typography, and restrained Japanese aesthetics.
- [Pare](https://github.com/DRAG0NM/Pare) — Standalone Windows desktop and CLI AI disk investigator with reviewable plans and reversible quarantine.
- [heartwork](https://github.com/DRAG0NM/heartwork) — Local-first health canvas measured against your own baseline, with an evidence-gated AI coach.
- [SiteMind](https://github.com/DRAG0NM/SiteMind) — Facility-asset cognitive multi-agent turning manuals, SOPs, tariffs, and work orders into provenance-tracked decisions.
