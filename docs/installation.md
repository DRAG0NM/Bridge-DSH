# Installation and client setup

English | [简体中文](installation.zh-CN.md) | [README](../README.md)

These instructions describe bridge **0.5.0** for DeepSeek Harness **`web` and `desktop` profiles** (`0.3.0-rc.4` / `0.4.0-rc.2`). One `dist-package/` serves both profiles.

## Requirements and compatibility

- DeepSeek Harness **0.3.0-rc.4** or **0.4.0-rc.2** with the profile you use (`web` or `desktop`) and the CLI (`dsh`). The verified range is **`engines.dsh >=0.3.0-rc.4 <0.3.1 || >=0.4.0-rc.2 <0.4.1-0`** (excluding `0.4.1-alpha.1` and later); both `web` and `desktop` profiles consume the same `@drag0nm/bridge-dsh` bundle.
- Node.js **24.22.3 or later** (`^24.22.3 || >=26.13.1`), and an MCP client that can launch a local stdio server on the same computer as Harness. Building from source additionally uses npm and Git.

Other Harness versions, profiles, clients, and operating systems are not implied to be supported. See [compatibility and design boundaries](development-plan.md#3-兼容矩阵).

## Install from npm (recommended)

The published `@drag0nm/bridge-dsh` package ships prebuilt `lib/`, `bin/`, and `cordis.patch.yml` assets directly inside the tarball, so no profile build approval is needed:

```sh
# Web profile
dsh plugin --profile web add @drag0nm/bridge-dsh
dsh --profile web

# Desktop profile (0.3.0-rc.4 / 0.4.0-rc.2 desktop build)
dsh plugin --profile desktop add @drag0nm/bridge-dsh
```

After installation, the stdio relay script is located at `~/.dsh/profiles/<profile>/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs` (or invoked directly via `bridge-dsh-stdio`).

## Build from source (alternative)

```sh
git clone https://github.com/DRAG0NM/Bridge-DSH.git
cd Bridge-DSH
npm ci
npm run build
```

`npm run build` writes `dist-package/`. `npm run check` additionally runs the type check, the seven offline test suites, and `scripts/verify-dist.mjs` (dist manifest, patch, client loader, README checks, and `node --check` on the relay scripts). Keep the checkout and its built bundle in a stable location.

## Install a source build into a Harness profile

Use the Harness CLI to add `dist-package/` to the profile you use (`web` or `desktop`), then restart that host:

```sh
# Web profile
dsh plugin --profile web add "/absolute/path/to/Bridge-DSH/dist-package"
dsh --profile web

# Desktop profile (0.3.0-rc.4 / 0.4.0-rc.2 desktop build)
dsh plugin --profile desktop add "/absolute/path/to/Bridge-DSH/dist-package"
```

The same bundle is installed in both cases; the client manifest declares `dsh.client.platform: "web"`, which both 0.3.0-rc.4 and 0.4.0-rc.2 hosts consume. The plugin publishes as `@drag0nm/bridge-dsh` and inserts a bridge entry with id `mcp-bridge` into the profile's composed config. `id` is intentionally kept for compatibility with existing settings namespaces.

On the first successful startup, the plugin creates `$DSH_HOME/harness-mcp-token.txt` and publishes `$DSH_HOME/mcp-bridge/endpoint.json`. `$DSH_HOME` defaults to `~/.dsh`. The MCP relay must use the same account and data home, or be explicitly configured to reach the intended instance.

Do not print or copy the token into a prompt, issue, or shared configuration. The relay reads the default token file automatically.

If your install is rejected with an unmet `engines.dsh` requirement, check the Harness version first. Do not bypass the check by editing the profile by hand; a deliberate exact-version exemption is described under [Upgrading](#upgrading).

## Antigravity

Register the stdio relay with `agy mcp add`. Place any flags (such as `-e KEY=value`) **before** `<name>`, followed by `--` and the command:

```sh
agy mcp add dsh-harness -- node "C:/path/to/Bridge-DSH/dist-package/bin/stdio.mjs"
agy mcp list
```

Antigravity reads MCP server definitions from `~/.gemini/config/mcp_config.json` (user scope) or `<workspace>/.agents/mcp_config.json` (workspace scope). `agy mcp add` does not provide CLI flags for `timeoutSeconds` or `eager`; add those two fields manually in `mcp_config.json` if needed. Subsequent `agy mcp disable` / `agy mcp enable` commands preserve both fields.

```json
{
  "mcpServers": {
    "dsh-harness": {
      "command": "node",
      "args": ["C:/path/to/Bridge-DSH/dist-package/bin/stdio.mjs"],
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

- `timeoutSeconds`: Antigravity defaults to `180` seconds per tool call. Set `600` (or `-1` to disable the per-call cap) for longer waits, or keep the default 180s limit and use `start_task` with `wait_task(timeoutSec: 150)`.
- `tools.<name>.eager`: Optional. Marks core tools as eagerly loaded so they stay immediately visible without deferred schema discovery.

## Claude Code

Register the relay, substituting its absolute path:

```sh
claude mcp add --transport stdio --scope user dsh-harness -- node "C:/path/to/Bridge-DSH/dist-package/bin/stdio.mjs"
claude mcp list
```

User scope makes the server available across your Claude Code projects. Use `/mcp` inside Claude Code to inspect or reconnect it. The server must be allowed by your client and workspace policies. See the [official Claude Code MCP guide](https://code.claude.com/docs/en/mcp).

For long calls, an optional server JSON definition can set a timeout in milliseconds. Add it through the client's JSON configuration flow, replacing the existing entry rather than registering a second copy:

```json
{
  "type": "stdio",
  "command": "node",
  "args": ["C:/path/to/Bridge-DSH/dist-package/bin/stdio.mjs"],
  "timeout": 86400000
}
```

This is a 24-hour client limit, not a task-completion guarantee. Progress notifications do not extend a hard client timeout. Automatic backgrounding depends on Claude Code version and settings. [Official timeout/background behavior](https://code.claude.com/docs/en/mcp#automatic-backgrounding-of-long-tool-calls).

## Codex

Register the same stdio relay:

```sh
codex mcp add dsh-harness -- node "C:/path/to/Bridge-DSH/dist-package/bin/stdio.mjs"
codex mcp list
```

Alternatively, add one table to `~/.codex/config.toml`, or edit the entry created by the command:

```toml
[mcp_servers.dsh-harness]
command = "node"
args = ["C:/path/to/Bridge-DSH/dist-package/bin/stdio.mjs"]
startup_timeout_sec = 30
tool_timeout_sec = 3600
```

The example allows 30 seconds for startup and one hour per tool call. Adjust the limits to your workflow, or use `start_task` with bounded `wait_task` calls. Codex's MCP view is available through `/mcp` in its TUI. [Official Codex MCP configuration](https://developers.openai.com/codex/mcp/).

On Windows, forward slashes avoid backslash-escaping problems in JSON and TOML paths. If the client cannot find `node`, use the absolute path to your Node executable.

These are local-client instructions. A remote or hosted client cannot reach a local pipe just because the server is listed in a local configuration file.

## Verify without submitting model work

Ask the client to call `harness_status`, then `bridge_doctor`, `list_models`, and `list_workspaces`. Check that:

- `harness_status.enabled` is true, and `startupError`/`storageError` are empty/null.
- `bridge_doctor.status` is `ok` (or `warn` with only expected issues such as an empty model catalog in a fresh home).
- The provider/model and workspace are the ones you intended.
- `newSessionPermission` and `harnessDefaultPermission` match your expectations.

These tools inspect bridge/Harness state; they do not launch an agent task. A subsequent `run_task` or `start_task` may send content to your configured provider and incur charges.

## Upgrading

1. Let active tasks finish, or deliberately cancel them and check their state.
2. Back up important Harness data and record the working bridge revision.
3. Stop the host you run (`dsh web` or the desktop app) and disconnect clients before replacing the installed bundle.
4. Update the checkout, install locked dependencies, rebuild, and re-add `dist-package/` if its path changed.
5. Restart the host (`dsh web` or the desktop app), reconnect the client, and repeat the state checks above.

Update the **plugin and the entire relay `bin/` directory together**. Version 0.5.0 uses `tls-pinned-v3`; it does not fall back to older plaintext or PSK handshakes. Copying only `stdio.mjs` is insufficient because it imports `pipe-tls.mjs`.

### Version requirements and exemptions

DSH evaluates `engines.dsh` from the built `dist-package/package.json` (falling back to `@deepseek-ai/dsh-*` peers only when `engines.dsh` is absent). An unmet requirement blocks installation in the plugin manager and leaves a CLI-installed plugin disabled at profile startup until an exemption is granted.

The current range `>=0.3.0-rc.4 <0.3.1 || >=0.4.0-rc.2 <0.4.1-0` accepts `0.3.0-rc.4` through `0.3.0` and `0.4.0-rc.2` through `0.4.0` (excluding `0.4.1-alpha.1`). If you deliberately run a version outside it, use the exact-pair exemption:

```sh
# Use the profile you run (web or desktop)
dsh plugin --profile web allow-version @drag0nm/bridge-dsh@0.5.0 --dsh-version 0.4.0-rc.2 --accept-risk
```

Exemptions are stored in the profile's `compatibility.json` and must be re-granted for each plugin/runtime version pair. Prefer updating the supported range over granting exemptions.

See [configuration and permissions](configuration.md) and [troubleshooting](troubleshooting.md) before changing security settings to solve a connection problem.
