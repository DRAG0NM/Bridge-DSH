<p align="center">
  <img src="docs/images/zh-CN/banner.svg" alt="Bridge-DSH — DeepSeek Harness 可视化控制面板与 TLS 双向认证 MCP 桥接" width="100%">
</p>

<h1 align="center">Bridge-DSH</h1>

<p align="center">
  <a href="README.md">English</a> · <b>简体中文</b> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

<p align="center">
  <img alt="npm" src="https://img.shields.io/npm/v/@drag0nm/bridge-dsh?style=flat-square&color=4D6BFE&labelColor=1F2328">
  <img alt="DeepSeek Harness" src="https://img.shields.io/badge/DSH-0.3.0--rc.4%20%7C%200.4.0--rc.2-334155?style=flat-square&labelColor=1F2328">
  <img alt="支持端" src="https://img.shields.io/badge/profiles-Web%20%26%20Desktop-334155?style=flat-square&labelColor=1F2328">
  <img alt="MCP 工具" src="https://img.shields.io/badge/MCP%20tools-16-16A34A?style=flat-square&labelColor=1F2328">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-334155?style=flat-square&labelColor=1F2328">
</p>

把代码任务从 Antigravity（反重力）、Claude Code 或 Codex 委派给外部智能体时，最头疼的是三件事：上游客户端私自切模型或换目录跑偏、长任务跑一半遇到隐形审批卡死或瞬断丢进度、Harness 重启重载后原有会话接不回来直接报错。

**Bridge-DSH** 在 DeepSeek Harness 右下角直接嵌了一套原生控制面板（设置、任务、诊断），并通过本地双向认证的 TLS 1.3 管道（`tls-pinned-v3`）对外暴露服务。模型路线、工作区和新建权限全部锁在控制面入口，网页端实时可观测队列、审批状态与自检结果，并支持单键取消、释放空闲句柄及跨重启续跑——同一份 `dist-package/` 产物同时适配 `web` 与 `desktop` 双端（`0.3.0-rc.4` / `0.4.0-rc.2`）。

## 功能亮点与核心能力

<table>
  <tr>
    <td width="33%" valign="top">
      <strong>右下角控制门禁</strong><br>
      单模型模式锁定模型与推理等级，供应商模式可按需放开同供应商选模。新建权限预设（只读、工作区访问、完全权限或默认）仅作用于新建的 <code>[MCP]</code> 会话。
    </td>
    <td width="33%" valign="top">
      <strong>TLS 双向认证管道</strong><br>
      <code>bin/stdio.mjs</code> 通过本地命名管道或 Unix socket 通信，由 <code>$DSH_HOME/harness-mcp-token.txt</code> 派生双方公钥 pin（<code>tls-pinned-v3</code>），可选 HTTP 默认关闭。
    </td>
    <td width="33%" valign="top">
      <strong>断线可续与瞬断重试</strong><br>
      Harness 重启或重载后，路由与审批策略一致的空闲 <code>[MCP]</code> 会话可直接接回续跑。单次 <code>TRANSPORT</code> 瞬断自动退避重试 1 次，任务索引本地持久化保留 7 天。
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <strong>精简调度与多任务 <code>wait_any</code></strong><br>
      用 <code>start_task</code> 并发派活、<code>wait_any</code> 等待任一任务先完成、<code>get_session_result</code> 读取最近产出；支持 <code>verbose: false</code> 精简返回，减少主智能体上下文开销。
    </td>
    <td width="33%" valign="top">
      <strong>网页实时可观测与归档保护</strong><br>
      网页端随时查看活跃／待审批／中断任务、点按取消或释放空闲句柄，并查看脱敏 <code>诊断</code> 快照。默认非破坏性归档保护，保留全部会话文件，绝不误删历史。
    </td>
    <td width="33%" valign="top">
      <strong>单包双端适配</strong><br>
      面向 DeepSeek Harness <code>&gt;=0.3.0-rc.4 &lt;0.3.1 || &gt;=0.4.0-rc.2 &lt;0.4.1-0</code> 构建，同一份 <code>dist-package/</code> 可直接装入 <code>--profile web</code> 与 <code>--profile desktop</code>。
    </td>
  </tr>
</table>

## 实景界面与架构流转

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/toolbar-settings.png" alt="DeepSeek Harness Web 右下角 Bridge-DSH 设置视图" width="100%">
      <br>
      <b>设置（Settings）</b> — 贴合底部 <code>MCP</code> 状态胶囊，集中锁定单模型／供应商、默认工作区、新会话权限与可逆归档策略。
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/toolbar-tasks.png" alt="DeepSeek Harness Web 右下角 Bridge-DSH 任务视图" width="100%">
      <br>
      <b>任务（Tasks）</b> — 实时聚合活跃、待审批、中断与可释放会话计数，支持在界面直接取消活跃任务并释放空闲自有句柄。
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/toolbar-doctor.png" alt="DeepSeek Harness Web 右下角 Bridge-DSH 诊断视图" width="100%">
      <br>
      <b>诊断（Doctor）</b> — 脱敏展示桥接开关、本地管道与令牌、存储根目录、模型目录、服务依赖及队列保留状态，绝不暴露密钥。
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/architecture.svg" alt="Bridge-DSH TLS 双向管道、三视图门禁与重启接管流转图" width="100%">
      <br>
      <b>管道与接管流转</b> — <code>tls-pinned-v3</code> 本地管道直连三视图控制门禁，串联跨重启会话接管（<code>owned</code> / <code>ledger</code> / <code>disk</code>）与归档保护。
    </td>
  </tr>
</table>

## 快速开始与安装

运行环境：Node.js **24.22.3+**（`^24.22.3 || >=26.13.1`）与 DeepSeek Harness **0.3.0-rc.4 / 0.4.0-rc.2**（`>=0.3.0-rc.4 <0.3.1 || >=0.4.0-rc.2 <0.4.1-0`）。直接通过 npm 安装预构建好的 [`@drag0nm/bridge-dsh`](https://www.npmjs.com/package/@drag0nm/bridge-dsh)：

```sh
# Web 版
dsh plugin --profile web add @drag0nm/bridge-dsh

# Desktop 桌面端（0.3.0-rc.4 / 0.4.0-rc.2）
dsh plugin --profile desktop add @drag0nm/bridge-dsh
```

重启 Harness（`dsh web` 或桌面端），随后把已安装插件目录下的 stdio 中转脚本注册进你的 MCP 客户端（若自定义了 `DSH_HOME`，将 `~/.dsh` 换成实际路径）：

```sh
# Antigravity（以 Web profile 为例）
agy mcp add dsh-harness -- node "$HOME/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"

# Claude Code（以 Web profile 为例）
claude mcp add --transport stdio --scope user dsh-harness -- node "$HOME/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"

# Codex（以 Web profile 为例）
codex mcp add dsh-harness -- node "$HOME/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"
```

<details>
<summary><b>Antigravity <code>mcp_config.json</code> 超时与常用工具预设（可选）</b></summary>

`agy mcp add` 仅写入 stdio 启动命令；`timeoutSeconds` 与 `tools.<name>.eager` 需在 `~/.gemini/config/mcp_config.json`（或 `<workspace>/.agents/mcp_config.json`）中手动补充，后续执行 `agy mcp disable` / `enable` 会保留这两个字段。若保持 Antigravity 默认 180 秒单次调用超时，建议用 `start_task` 配合 `wait_task(timeoutSec: 150)`，或按需调高 `timeoutSeconds`（如 `600` 或 `-1`）：

```json
{
  "mcpServers": {
    "dsh-harness": {
      "command": "node",
      "args": ["/绝对路径/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"],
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

打开 Harness 右下角 **MCP** 胶囊确认开关已开启、选好默认工作区，并在客户端先调用 `harness_status`、`bridge_doctor` 与 `list_models` 确认连通后再派发任务。

<details>
<summary><b>从源码构建安装（可选）</b></summary>

```sh
git clone https://github.com/DRAG0NM/Bridge-DSH.git
cd Bridge-DSH
npm ci
npm run build
dsh plugin --profile web add "/绝对路径/Bridge-DSH/dist-package"
```

</details>

## 暴露的 16 个 MCP 工具

| 分组 | 工具 | 作用 |
|---|---|---|
| 诊断与查询（4） | `harness_status`、`bridge_doctor`、`list_models`、`list_workspaces` | 读取当前门禁约束与状态、运行脱敏管道／存储／模型目录自检、列出允许模型与工作区 |
| 任务执行（7） | `run_task`、`start_task`、`wait_task`、`get_task`、`wait_any`、`list_tasks`、`cancel_task` | 同步或后台启动任务、带 30 秒进度阻塞等待、等待任一任务先完成、按 `status` 过滤找回任务、查看 `settling` 与截断标记、取消任务 |
| 会话管理（5） | `list_sessions`、`release_session`、`get_session_result`、`manage_sessions`、`delete_session` | 查看 `owned` / `liveStatus` 归属状态、释放空闲的自有句柄、按会话读取最近产出、批量归档／取消归档（`delete_session` 仅预览并保护会话文件不被永久删除） |

<details>
<summary><b>工具速查与运行机制说明</b></summary>

- **诊断与查询**：`harness_status` 返回开关状态、模型／供应商锁、审批与权限预设、自动归档及启动或存储异常；`bridge_doctor` 对存储根、管道与端点、令牌可读性、会话账本、模型目录、服务依赖及待删除历史做只读自检（不输出密钥）；`list_models` 按当前锁范围列出可用模型；`list_workspaces` 列出可用工作区并标记默认项。
- **任务执行与精简视图**：`run_task` 阻塞等待终态，`start_task` 立即返回；`wait_task` 建议传入低于客户端单次调用超时的 `timeoutSec`（如默认 180 秒超时的客户端传 `150`，通常不超过 `300` 秒；超时不取消任务，仍在跑时附带 `nextAction: "wait_task"`）；`wait_any` 同样建议将 `timeoutSec` 设在客户端调用超时之内（超时未完成附带 `nextAction: "wait_any"`），等待 `taskIds[]` 中任一任务完成而其余继续运行；`get_task` 非阻塞读取当前快照；`list_tasks` 支持 `activeOnly` / `status[]` / `limit` 与 `settling` 标记；`cancel_task` 请求取消。传入 `verbose: false` 时以 `taskPreview` 和 `result.recentTools` 替代完整正文与调用列表（`run_task`、`wait_task`、`get_task` 默认 `true`，`wait_any` 与 `get_session_result` 默认 `false`）。
- **会话生命周期**：`list_sessions` 展示各工作区会话的 `owned`、`live` 与 `liveStatus`；`release_session` 释放空闲的自有 live 句柄并保留文件与账本；`get_session_result` 只读获取会话最近结果或 `disk-only` 状态；`manage_sessions` 支持预览后批量归档与取消归档；`delete_session` 默认执行归档保护，所有永久删除请求均安全拒绝（`PERMANENT_DELETE_UNSUPPORTED`）。
- **传输重试与双层审批**：单次请求若以 `TRANSPORT` 瞬时失败结束，桥接会在短暂退避后自动重试 1 次（`transportRetries: 1`），连续两次失败才判为 `failed`。客户端允许调用 MCP 工具与 Harness 内部工具／沙箱审批相互独立，不会绕过你在工具栏或会话里设定的权限边界；在工具栏之外修改宿主配置（如 `maxConcurrentTasks`，默认 `2`）会触发插件重载并取消当前持有任务（非自有任务则 detach 为 `interrupted`），请在无活动任务时调整。

</details>

## 配置与详细文档

- [安装与客户端接入](docs/installation.zh-CN.md)
- [配置、模型锁定与权限边界](docs/configuration.zh-CN.md)
- [工具参考、会话接管与恢复](docs/usage.zh-CN.md) · [如何委派合适的任务](docs/delegation.zh-CN.md)
- [故障排查与维护边界](docs/troubleshooting.zh-CN.md)
- [架构设计稿](docs/design.md) · [开发计划与兼容矩阵](docs/development-plan.md)
- [贡献指南](CONTRIBUTING.zh-CN.md) · [安全说明](SECURITY.md) · [第三方许可归属](THIRD_PARTY_NOTICES.md)

## 许可证

[MIT](LICENSE)。第三方与内置依赖许可详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## DRAG0NM 的更多项目

- [Pare-DSH](https://github.com/DRAG0NM/Pare-DSH) —— DeepSeek Harness 插件，将 Pare 的只读 AI 磁盘调查与需审批的可撤回隔离清理接入 DSH。
- [Protean-DSH](https://github.com/DRAG0NM/Protean-DSH) —— 以数据定义电路设计：集原理图、网表与 ERC 检查引擎于一体，为 DeepSeek Harness 智能体提供原生 EDA 工作流。
- [Matlab-DSH](https://github.com/DRAG0NM/Matlab-DSH) —— 在 DeepSeek Harness 中本地运行 MATLAB / GNU Octave，或控制已登录的 MATLAB Online 会话。
- [astro-theme-interleaf](https://github.com/DRAG0NM/astro-theme-interleaf) —— 注重安静阅读体验、精致排版与克制日式美学的 Astro 多语言博客主题。
- [Pare](https://github.com/DRAG0NM/Pare) —— 面向 Windows 的独立桌面版与 CLI AI 磁盘调查工具，提供可审查清理方案与可撤回隔离区。
- [heartwork](https://github.com/DRAG0NM/heartwork) —— 基于个人基线对比的本地优先健康画布，内置经证据门控的 AI 教练。
- [SiteMind](https://github.com/DRAG0NM/SiteMind) —— 面向设施资产的认知型多智能体，将手册、SOP、费率表与工单转化为可溯源的决策。
