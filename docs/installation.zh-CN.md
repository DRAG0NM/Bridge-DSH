# 安装与客户端接入

[English](installation.md) | 简体中文 | [README](../README.zh-CN.md)

本文对应桥接插件 **0.5.0**，面向 DeepSeek Harness **`web` 与 `desktop` profile**（`0.3.0-rc.4` / `0.4.0-rc.2`）。同一份 `dist-package/` 同时用于两个 profile。

## 环境要求与兼容性

- DeepSeek Harness **0.3.0-rc.4** 或 **0.4.0-rc.2**，含你使用的 profile（`web` 或 `desktop`）与 CLI（`dsh`）。兼容范围为 **`engines.dsh >=0.3.0-rc.4 <0.3.1 || >=0.4.0-rc.2 <0.4.1-0`**（排除 `0.4.1-alpha.1` 及更高版本），`web` 与 `desktop` 均安装同一份 `@drag0nm/bridge-dsh` 产物。
- Node.js **24.22.3 或更高版本**（`^24.22.3 || >=26.13.1`），以及能够在 Harness 同一台电脑上启动本地 stdio 服务的 MCP 客户端；从源码构建时还需 npm 和 Git。

不意味着支持其他 Harness 版本、profile、客户端或操作系统。详见[兼容矩阵](development-plan.md#3-兼容矩阵)。

## 通过 npm 安装（推荐）

已发布的 `@drag0nm/bridge-dsh` npm 包直接包含预构建的 `lib/`、`bin/` 与 `cordis.patch.yml`，安装时无需在 profile 中授权构建脚本：

```sh
# Web profile
dsh plugin --profile web add @drag0nm/bridge-dsh
dsh --profile web

# Desktop profile（0.3.0-rc.4 / 0.4.0-rc.2 desktop 构建）
dsh plugin --profile desktop add @drag0nm/bridge-dsh
```

安装完成后，stdio 中转脚本位于 `~/.dsh/profiles/<profile>/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs`（也可直接运行 `bridge-dsh-stdio`）。

## 从源码构建（备选）

```sh
git clone https://github.com/DRAG0NM/Bridge-DSH.git
cd Bridge-DSH
npm ci
npm run build
```

`npm run build` 生成 `dist-package/`。`npm run check` 还会执行类型检查、七套离线测试和 `scripts/verify-dist.mjs`（产物清单、patch、client loader、README 校验以及两个 relay 脚本的 `node --check`）。请把源码和构建目录放在稳定的位置。

## 将源码产物安装到 Harness profile

使用 Harness CLI 把 `dist-package/` 加入你使用的 profile（`web` 或 `desktop`），然后重启对应宿主：

```sh
# Web profile
dsh plugin --profile web add "/绝对路径/Bridge-DSH/dist-package"
dsh --profile web

# Desktop profile（0.3.0-rc.4 / 0.4.0-rc.2 desktop 构建）
dsh plugin --profile desktop add "/绝对路径/Bridge-DSH/dist-package"
```

两种情况安装的是同一份产物；client manifest 声明 `dsh.client.platform: "web"`，0.3.0-rc.4 与 0.4.0-rc.2 的两个宿主都按此消费。插件包名为 `@drag0nm/bridge-dsh`，并在 profile 组合配置中插入 `id: mcp-bridge` 的桥接条目。`id` 为兼容既有设置命名空间而刻意保留。

首次成功启动后，插件创建 `$DSH_HOME/harness-mcp-token.txt` 并发布 `$DSH_HOME/mcp-bridge/endpoint.json`。`$DSH_HOME` 默认是 `~/.dsh`。MCP 中转脚本应使用相同账号和数据目录，或明确配置为连接目标实例。

不要打印 token，也不要把它复制到提示词、Issue 或共享配置中。中转脚本会自动读取默认 token 文件。

若安装被 `engines.dsh` 要求拒绝，先核对 Harness 版本；不要手改 profile 绕过。确有需要时，见[升级](#升级)中的精确版本豁免。

## Antigravity

使用 `agy mcp add` 注册 stdio 中转脚本。注意所有可选参数（例如 `-e KEY=value`）必须放在 `<name>` **之前**，然后接 `--` 与启动命令：

```sh
agy mcp add dsh-harness -- node "C:/path/to/Bridge-DSH/dist-package/bin/stdio.mjs"
agy mcp list
```

Antigravity 从 `~/.gemini/config/mcp_config.json`（用户级）或 `<workspace>/.agents/mcp_config.json`（工作区级）读取 MCP 服务配置。`agy mcp add` 不提供 `timeoutSeconds` 或 `eager` 命令行参数，这两个字段需在 `mcp_config.json` 中手动添加；后续执行 `agy mcp disable` / `agy mcp enable` 时会保留它们：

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

- `timeoutSeconds`：Antigravity 默认单次工具调用超时为 `180` 秒。可调高至 `600`（或设为 `-1` 取消单次限制）；若保持默认 180 秒，推荐用 `start_task` 配合 `wait_task(timeoutSec: 150)` 分段等待。
- `tools.<name>.eager`：可选。将高频核心工具设为常驻加载，无需等待延迟发现即可直接调用。

## Claude Code

注册中转脚本，把路径换成它的绝对路径：

```sh
claude mcp add --transport stdio --scope user dsh-harness -- node "C:/path/to/Bridge-DSH/dist-package/bin/stdio.mjs"
claude mcp list
```

user scope 会让服务在你的多个 Claude Code 项目中可用。可以在 Claude Code 内使用 `/mcp` 查看状态或重新连接。客户端和工作区策略仍需允许该服务。参阅 [Claude Code 官方 MCP 文档](https://code.claude.com/docs/en/mcp)。

较长调用可选择使用带毫秒超时的 JSON 定义。通过客户端的 JSON 配置流程添加，并替换已有条目，避免重复注册：

```json
{
  "type": "stdio",
  "command": "node",
  "args": ["C:/path/to/Bridge-DSH/dist-package/bin/stdio.mjs"],
  "timeout": 86400000
}
```

这表示客户端允许最多 24 小时，不是任务一定完成的保证。进度通知不会延长客户端的硬超时；自动转后台也取决于 Claude Code 版本和设置。参阅[官方超时与后台行为说明](https://code.claude.com/docs/en/mcp#automatic-backgrounding-of-long-tool-calls)。

## Codex

注册同一个 stdio 中转脚本：

```sh
codex mcp add dsh-harness -- node "C:/path/to/Bridge-DSH/dist-package/bin/stdio.mjs"
codex mcp list
```

也可以在 `~/.codex/config.toml` 添加以下配置，或修改上述命令已创建的条目：

```toml
[mcp_servers.dsh-harness]
command = "node"
args = ["C:/path/to/Bridge-DSH/dist-package/bin/stdio.mjs"]
startup_timeout_sec = 30
tool_timeout_sec = 3600
```

此示例允许启动等待 30 秒、单次工具调用一小时。按自己的流程调整，或使用 `start_task` 配合有时间上限的 `wait_task`。Codex TUI 中可以用 `/mcp` 查看服务。参阅 [Codex 官方 MCP 配置文档](https://developers.openai.com/codex/mcp/)。

Windows 路径使用正斜杠，可以避免 JSON 和 TOML 中的反斜杠转义问题。客户端找不到 `node` 时，可改用 Node 可执行文件的绝对路径。

以上是本地客户端接入方式。仅在本地配置文件中加入服务，并不会让远程或托管客户端获得访问本机管道的能力。

## 不启动模型任务的接入检查

让客户端依次调用 `harness_status`、`bridge_doctor`、`list_models` 和 `list_workspaces`，检查：

- `harness_status.enabled` 为 true，`startupError`／`storageError` 为空／null。
- `bridge_doctor.status` 为 `ok`（或在全新 home 中仅有“模型目录为空”等预期 `warn`）。
- 供应商、模型和工作区符合预期。
- `newSessionPermission` 和 `harnessDefaultPermission` 符合预期。

这些工具读取桥接／Harness 状态，不启动智能体任务。之后的 `run_task` 或 `start_task` 可能向所配置供应商发送内容并产生费用。

## 升级

1. 等待活动任务结束，或明确取消后检查状态。
2. 备份重要 Harness 数据，并记录当前可用的插件版本。
3. 替换已安装目录前，停止你使用的宿主（`dsh web` 或桌面应用）并断开客户端连接。
4. 更新源码、安装锁定依赖并重新构建；产物路径改变时重新 `add`。
5. 重启宿主（`dsh web` 或桌面应用）、重连客户端，并重复上述状态检查。

**插件与整个中转脚本 `bin/` 目录必须一起更新。** 0.5.0 使用 `tls-pinned-v3`，不会降级兼容旧明文或 PSK 握手。不能只复制 `stdio.mjs`，因为它还导入 `pipe-tls.mjs`。

### 版本要求与豁免

DSH 依据构建产物 `dist-package/package.json` 的 `engines.dsh` 判断（仅当它缺失时才看 `@deepseek-ai/dsh-*` peers）。不满足时，插件管理器会拒绝安装；CLI 安装的插件会在 profile 启动时被禁用，直到授予豁免。

当前范围 `>=0.3.0-rc.4 <0.3.1 || >=0.4.0-rc.2 <0.4.1-0` 接受 `0.3.0-rc.4` 到 `0.3.0` 与 `0.4.0-rc.2` 到 `0.4.0`（排除 `0.4.1-alpha.1`）。如确有需要运行范围外版本，可使用精确成对豁免：

```sh
# 换成你使用的 profile（web 或 desktop）
dsh plugin --profile web allow-version @drag0nm/bridge-dsh@0.5.0 --dsh-version 0.4.0-rc.2 --accept-risk
```

豁免写入 profile 的 `compatibility.json`，每对插件／运行时版本都要重新授予。能更新支持范围时，优先更新范围而不是授予豁免。

为排除连接问题而修改安全设置前，请先阅读[配置与权限](configuration.zh-CN.md)和[排障指南](troubleshooting.zh-CN.md)。
