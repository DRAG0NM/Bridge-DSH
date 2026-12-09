# Third-party notices

`Bridge-DSH` (package `@drag0nm/bridge-dsh`) is developed and maintained by DRAG0NM and distributed under the MIT License (see [LICENSE](LICENSE)). Portions of early bridge code incorporate MIT-licensed work from [`FishCityBee/dsh-mcp-bridge`](https://github.com/FishCityBee/dsh-mcp-bridge); both copyright notices are retained in [LICENSE](LICENSE).

## Attributions

- **dsh-mcp-bridge** (early MIT-licensed components) — Copyright (c) 2026 FishCityBee, MIT License.
- **Bridge-DSH** (`DRAG0NM/Bridge-DSH`) — Copyright (c) 2026 DRAG0NM, MIT License. Includes the Web & Desktop unified bundle, Style A toolbar UI (`Settings` / `Tasks` / `Doctor`), session ownership & release controls, `bridge_doctor`, compact task views, `TRANSPORT` single retry, test suites, documentation, and CI described in [docs/development-plan.md](docs/development-plan.md).

No source code from `DRAG0NM/Pare-DSH` is included. That project is referenced only as an engineering-maturity benchmark (packaging and documentation completeness); its code and visual design are not part of this repository.

## Code bundled into `dist-package/lib/index.js`

The host bundle inlines its non-`@deepseek-ai/*` runtime dependencies. At `0.3.0` these include:

| Package | License | Role |
| --- | --- | --- |
| [`@modelcontextprotocol/sdk`](https://github.com/modelcontextprotocol/typescript-sdk) | MIT | MCP server and stdio client transport |
| [`zod`](https://github.com/colinhacks/zod) | MIT | Tool input schemas |

`@deepseek-ai/*` imports are deliberately external and resolved from the running DeepSeek Harness installation; they are not vendored into this package.

## Code bundled into `dist-package/lib/client.js`

The browser half externalizes the shell-provided platform modules and inlines the rest of the plugin's own client code. Shell-provided modules include:

- `react`, `react/jsx-runtime`, `react-dom`, `react-dom/client` — MIT
- `@deepseek-ai/cordis` — MIT
- `@deepseek-ai/schemastery` — MIT
- `@deepseek-ai/dsh-client-store`, `@deepseek-ai/dsh-client-ui-slots`, `@deepseek-ai/dsh-client-ui-primitives`, `@deepseek-ai/dsh-client-ui-dockkit` — MIT
- `@tanstack/react-virtual` — MIT

## Dependencies provided by DeepSeek Harness

The plugin declares `@deepseek-ai/dsh-agent`, `dsh-llm`, `dsh-session`, `dsh-user-approval`, `dsh-api-remotes`, `dsh-client-ui-layout`, `dsh-client-ui-workspace`, and related `@deepseek-ai/dsh-*` packages as peers. They are installed and licensed by the Harness distribution (all published as MIT at `0.2.2-rc.1` / `0.2.2-rc.5`). Their own notices apply.

## Build and development tooling (not shipped)

| Package | License | Role |
| --- | --- | --- |
| [`esbuild`](https://github.com/evanw/esbuild) | MIT | Bundling |
| [`typescript`](https://github.com/microsoft/TypeScript) | Apache-2.0 | Type checking |
| `@types/node`, `@types/react` | MIT | Type declarations |
| `vitest`-free test harness (`node:test`-style scripts) | — | Repository tests use Node built-ins |

Development dependencies are not part of the installed plugin bundle.

## Updating this file

When a dependency is added, removed, or upgraded, update the tables above from the dependency's own `package.json` `license` field and its published license text. Do not describe a dependency as verified unless the version in `package-lock.json` actually carries that license.
