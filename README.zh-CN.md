# dsh-mcp-bridge-web

[English](README.md) | 简体中文

> **本仓库是 [FishCityBee/dsh-mcp-bridge](https://github.com/FishCityBee/dsh-mcp-bridge)（MIT）的 DeepSeek Harness Web profile 移植版**，面向 Harness `web` profile 的 **0.2.2-rc.1 至 0.2.2-rc.5**（`engines.dsh >=0.2.2-rc.1 <0.2.3`）。本页与历史 desktop 记录冲突时，以本页为准。

```sh
git clone https://github.com/DRAG0NM/dsh-mcp-bridge-web.git
cd dsh-mcp-bridge-web
npm ci
npm run build
dsh plugin --profile web add "/绝对路径/dsh-mcp-bridge-web/dist-package"
# 重启 `dsh web`，再把 dist-package/bin/stdio.mjs 注册到 MCP 客户端
```

**0.3.0 状态（2026-12-08）：** 离线门禁 `npm run check` 全绿（类型检查、构建、六套测试、产物校验）。插件已在隔离的 **0.2.2-rc.5** 宿主上完成安装、加载、pinned 管道 MCP 调用，并在真实浏览器中验证了右下角 Web 工具栏（`MCP` 胶囊、弹窗、单模型／供应商切换、`会话归档` 展开与开关切换）可正常渲染与交互且无界面报错。尚未在本仓库验证：带真实凭证的模型回合（隔离 home 无供应商凭证）、侧边栏会话菜单项实机交互、macOS/Linux 真机。详见[验证边界](docs/development-plan.md#4-未覆盖项诚实清单)。

为 Claude Code／Codex 调用 DeepSeek Harness 提供一个可视化控制台。在 Harness Web 工具栏中选择模型、供应商、工作区和新会话权限，通过 MCP 检查任务状态，并找回、继续、释放、归档这些调用产生的会话。

> 第三方非官方集成，与 DeepSeek、Anthropic、OpenAI 无隶属或背书关系。Harness 接口和 MCP 客户端可能变化，升级前请检查兼容性说明。

> **自动维护仅归档：** 插件所有永久删除执行入口均已关闭。兼容配置键 `autoCleanupDays` 只归档符合条件的 MCP 会话，保留文件，并使用官方非停止活动选项；`0` 关闭自动归档。旧待删除文件保持原样，绝不自动执行。详见[维护边界](docs/troubleshooting.zh-CN.md#清理限制与待删除队列)。

## 为什么做这个桥接？

- **有选择地委派。** 把范围清楚的审查、总结、文档或调查任务交给 Harness，再将结果带回主智能体。
- **明确谁负责。** 主智能体仍负责拆分任务、检查结果和整合可用的工作。
- **让控制可见。** 在 Harness Web 工具栏设置任务约束，在会话中查看上下文，并通过 MCP 状态和结果了解执行情况，减少不透明的交接。
- **管理反复委派。** 断线后找回任务 ID，继续桥接管理的会话，释放桥接自己拥有的空闲 agent，将需要保留的对话归档。

委派可能减少主模型承担的工作，但不保证固定比例的额度节省，也不保证总成本或耗时更低。DeepSeek 或所选供应商仍可能收费，协调、重试和审阅也会消耗资源。详见[如何选择和衡量委派任务](docs/delegation.zh-CN.md)。

## 它如何配合你的工作？

1. Claude Code、Codex 或其他兼容的 MCP 客户端发出工具请求。
2. `bin/stdio.mjs` 通过本机命名管道／socket（TLS 1.3 + 由 token 派生的公钥锁定）转发给 Harness `web` profile 中的插件。
3. Harness 智能体按配置的供应商、工作区和执行权限开展任务。
4. 客户端收到结果，再进行审阅和后续工作。

架构、信任边界、会话所有权状态机与错误分类见 [docs/design.md](docs/design.md)。

**本地桥接不代表模型在本地推理。** 提示词和相关工作区内容可能被发送到 Harness 中配置的供应商。委派私密内容前，请核对供应商条款和你自己的数据共享权限。

## 快速开始

桥接版本：**0.3.0**。需要 Node.js **22.19+**、npm，以及提供 `web` profile 的 DeepSeek Harness（已验证范围 `>=0.2.2-rc.1 <0.2.3`）。

```sh
git clone https://github.com/DRAG0NM/dsh-mcp-bridge-web.git
cd dsh-mcp-bridge-web
npm ci
npm run build
npm run check     # 可选：类型检查、构建、六套离线测试、产物校验
```

把构建产物装进 Web profile，然后重启 `dsh web`：

```sh
dsh plugin --profile web add "/绝对路径/dsh-mcp-bridge-web/dist-package"
dsh --profile web
```

在所用客户端中注册中转脚本，使用它的绝对路径：

```sh
# Claude Code
claude mcp add --transport stdio --scope user dsh-harness -- node "C:/path/to/dsh-mcp-bridge-web/dist-package/bin/stdio.mjs"

# Codex
codex mcp add dsh-harness -- node "C:/path/to/dsh-mcp-bridge-web/dist-package/bin/stdio.mjs"
```

先让客户端调用 `harness_status`、`bridge_doctor`、`list_models` 和 `list_workspaces`，再尝试一个不修改文件的小任务。模型任务可能产生供应商费用。完整安装、超时、环境变量和升级步骤见[安装指南](docs/installation.zh-CN.md)。

## 关键控制

- **模型约束：** 单模型模式锁定供应商、模型和等级；供应商模式默认也约束模型和等级，只有用户开启调用方覆盖后才可选择，供应商始终锁定。
- **执行证据：** 请求选择和实际选择分开记录；桥接观察到请求后才填写 `effectiveSelection`，不据此证明供应商接收或计费。
- **权限：** 新会话预设调用 Harness 官方权限服务，该选择器不改变已有会话。完全权限属于高风险选项，不是安装要求。
- **会话所有权：** 插件只为它创建／恢复的 agent 持有 `AgentHandle`（`owned`）。非它拥有的 live 会话在路由与审批策略一致时可被只读复用；`release_session` 拒绝处置它（`UNOWNED_LIVE_SESSION`）。子智能体会话不可继续。
- **任务生命周期：** 启动、等待、查看、按状态找回和取消任务；客户端断线与取消任务不同，取消不能撤销已经产生的效果。
- **会话：** 继续桥接管理的对话，释放桥接拥有的空闲 agent，归档或取消归档会话；自动维护只有归档，永久删除暂不可用。

默认通过 stdio 中转脚本和本机管道／socket 连接，不开启 TCP 端口；可选 HTTP 默认关闭。插件和整个中转脚本必须同步更新，0.3.0 使用 `tls-pinned-v3`，不降级兼容旧握手。

## MCP 工具

共 14 个：`harness_status`、`bridge_doctor`、`list_models`、`list_workspaces`、`list_sessions`、`release_session`、`run_task`、`start_task`、`wait_task`、`get_task`、`list_tasks`、`cancel_task`、`delete_session`、`manage_sessions`。任务结果带截断元信息（`textTruncated`/`totalTextLength`、`toolCallsTruncated`/`totalToolCalls`）；`list_tasks` 支持 `status[]` 过滤并返回 `settling`。完整契约见 [docs/usage.zh-CN.md](docs/usage.zh-CN.md#工具参考)。

## 文档

- [安装与 Claude Code／Codex 接入](docs/installation.zh-CN.md)
- [配置、模型默认规则与权限边界](docs/configuration.zh-CN.md)
- [工具参考、任务恢复、会话所有权与维护](docs/usage.zh-CN.md)
- [排障与常见问题](docs/troubleshooting.zh-CN.md)
- [架构与设计决策](docs/design.md)
- [开发历史与兼容矩阵](docs/development-plan.md)
- [如何委派合适的任务](docs/delegation.zh-CN.md)
- [第三方归属与依赖许可](THIRD_PARTY_NOTICES.md)
- [贡献指南](CONTRIBUTING.zh-CN.md)
- [安全与负责任报告](SECURITY.md#安全说明)

## 权限边界

MCP 客户端是否可以调用桥接工具，与 Harness 智能体是否可以执行某个操作，是两个独立的决定。客户端的 MCP 审批不能替代 Harness 的执行审批。选择工作区本身也不构成沙箱。

建议先在可丢弃的工作区试一个小型只读任务。不要在提示词、截图或 Issue 中提供凭据。接受变更前先审阅实质结果。请备份重要会话数据。在官方提供可靠的跨进程安全删除边界之前，插件永久删除保持关闭。

## 兼容性与验证范围

桥接依赖特定版本的 Harness API 和存储行为，目标为 `engines.dsh >=0.2.2-rc.1 <0.2.3`；不意味着已支持其他 Harness 版本、其他 profile 或所有客户端／平台组合。

实际跑过的内容：

- `0.2.2-rc.1`：完整离线门禁（`npm run check`：类型检查、构建、六套测试、`scripts/verify-dist.mjs`）。
- `0.2.2-rc.5`：隔离 `DSH_HOME` 安装（`dsh plugin --profile web add …`）、启动、pinned 管道、14 个 MCP 工具、`harness_status`/`bridge_doctor`/`list_models`/`list_workspaces`、Web 根 200、`dsh-mcp-bridge-web/client.js` 资产可获取，以及真实浏览器下 `shell.overlay` 工具栏渲染与交互无报错。
- 本仓库尚未跑：带真实凭证的模型／工具回合、侧边栏会话菜单实机点击、macOS/Linux 真机。

历史维护者记录保留在中文文档中：[可靠性改动](docs/audit-2026-10-17.md)、[桌面连接验证](docs/desktop-2026-10-18.md)、[新会话权限验证](docs/ui-permissions-2026-10-18.md)、[0.2.4 维护说明](docs/recheck-0.2.4.md)。它们描述旧版本；当前验证状态见 [docs/development-plan.md](docs/development-plan.md)。

## 参与贡献

欢迎用中文或英文提交缺陷报告、兼容性验证、翻译和范围清楚的 Pull Request。请先阅读[贡献指南](CONTRIBUTING.zh-CN.md)，不要把密钥和私密会话内容放进公开报告。CI 在 Ubuntu 与 Windows、Node 22 上运行 `npm ci` 与 `npm run check`。

## 许可证

[MIT](LICENSE)。上游归属与依赖许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
