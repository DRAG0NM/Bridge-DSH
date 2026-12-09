<p align="center">
  <img src="docs/images/zh-CN/banner.svg" alt="Bridge-DSH — DeepSeek Harness 可视化控制面板与 TLS 双向认证 MCP 桥接" width="100%">
</p>

<p align="center">
  <a href="README.md">English</a> · <b>简体中文</b> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

<p align="center">
  <img alt="版本" src="https://img.shields.io/badge/version-0.3.0-4D6BFE?style=flat-square&labelColor=1F2328">
  <img alt="DeepSeek Harness" src="https://img.shields.io/badge/DSH-0.2.2--rc.1..rc.5-334155?style=flat-square&labelColor=1F2328">
  <img alt="支持端" src="https://img.shields.io/badge/profiles-Web%20%26%20Desktop-334155?style=flat-square&labelColor=1F2328">
  <img alt="MCP 工具" src="https://img.shields.io/badge/MCP%20tools-16-16A34A?style=flat-square&labelColor=1F2328">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-334155?style=flat-square&labelColor=1F2328">
</p>

Bridge-DSH 把 DeepSeek Harness 智能体通过本地 TLS 双向认证管道接给 Claude Code、Codex 等 MCP 客户端，并在 Harness 右下角放了一个控制浮窗，用来锁定供应商、模型、默认工作区和新会话权限。

面向 DeepSeek Harness **0.2.2+**（`engines.dsh >=0.2.2-rc.1 <0.2.3`），同一份构建产物同时适配 `web` 与 `desktop` 两个 profile。

> 第三方非官方项目，与 DeepSeek、Anthropic、OpenAI 无隶属关系。Harness 插件接口仍在预览迭代中，升级前请核对兼容范围。

> **自动维护仅归档：** 插件里所有永久删除入口均保持关闭。`autoCleanupDays` 只会用官方非停止选项归档符合条件的老 `[MCP]` 会话，原有文件、日志与待删除历史记录全部原样保留。详见[维护边界](docs/troubleshooting.zh-CN.md#清理限制与待删除队列)。

## 界面实拍

<p align="center">
  <img src="docs/images/toolbar.png" alt="DeepSeek Harness Web 0.2.2-rc.5 中的 Bridge-DSH 右下角控制浮窗" width="100%">
</p>
<p align="center"><sub>DeepSeek Harness Web 0.2.2-rc.5 实机截图：顶部状态与约束徽章、单模型／供应商切换、工作区与新会话权限选择，以及折叠归档区。</sub></p>

## 为什么把控制面留在 Harness 里

- **模型和供应商由你锁死**：单模型模式下连同推理等级一起锁定；供应商模式下默认也锁模型和等级，只有在工具栏主动打开开关后，调用方才能在同一供应商内选择模型。
- **权限只管新建，不乱改老会话**：新会话权限预设（只读、工作区访问、完全权限或跟随 Harness 默认）只作用于新建的 `[MCP]` 会话；续聊和恢复保留会话原本权限，审批保持单次有效。
- **重启后也能接着跑旧会话**：Harness 重载或网页打开过的空闲 `[MCP]` 会话，只要模型路由和审批策略不冲突，就能直接续跑，不再一上来就报 `CONFIG_CONFLICT`。
- **任务可找回、状态可自检**：任务记录本地持久化 7 天（`tasks.json`），等待期间每 30 秒回传进度，提供 `bridge_doctor` 只读体检和 `release_session` 空闲句柄释放。

## 快速上手

需要环境：Node.js **22.19+**、npm、Git，以及 DeepSeek Harness **0.2.2-rc.1 .. 0.2.2-rc.5**。

```sh
git clone https://github.com/DRAG0NM/Bridge-DSH.git
cd Bridge-DSH
npm ci
npm run build
```

按你使用的 Harness 环境，将 `dist-package/` 安装到对应 profile（同一份产物通用）：

```sh
# Web 版
dsh plugin --profile web add "/绝对路径/Bridge-DSH/dist-package"

# Desktop 桌面端（0.2.2+）
dsh plugin --profile desktop add "/绝对路径/Bridge-DSH/dist-package"
```

重启 Harness（`dsh web` 或桌面客户端），再把 stdio 中转脚本注册进你的 MCP 客户端：

```sh
# Claude Code
claude mcp add --transport stdio --scope user dsh-harness -- node "/绝对路径/Bridge-DSH/dist-package/bin/stdio.mjs"

# Codex
codex mcp add dsh-harness -- node "/绝对路径/Bridge-DSH/dist-package/bin/stdio.mjs"
```

打开 Harness 右下角的 **MCP** 胶囊确认开关已打开、选好默认工作区，然后从客户端先调用 `harness_status`、`bridge_doctor` 和 `list_models` 确认连通再派发任务。

## 暴露的 16 个 MCP 工具

| 分类 | 工具 | 作用 |
|---|---|---|
| 诊断与查询 | `harness_status`、`bridge_doctor`、`list_models`、`list_workspaces` | 查看当前约束配置、运行只读存储／管道／模型目录自检、列出可用模型和工作区 |
| 任务执行 | `run_task`、`start_task`、`wait_task`、`get_task`、`wait_any`、`list_tasks`、`cancel_task` | 同步或后台启动任务、带进度阻塞等待、等待任一任务先完成、按 `status` 过滤找回任务、查看 `settling` 与截断标记、取消任务 |
| 会话管理 | `list_sessions`、`release_session`、`get_session_result`、`manage_sessions`、`delete_session` | 查看 `owned` / `liveStatus` 归属状态、释放空闲的自有句柄、按会话读取最近结果、批量归档／取消归档（永久删除始终拒绝） |

- 单次 `wait_task` 的 `timeoutSec` 建议不超过 300 秒；超时不会取消任务，可用同一 `taskId` 再次等待。
- `verbose: false` 返回精简视图（`taskPreview` 与 `result.recentTools`），不返回完整 `task` 和 `result.toolCalls`。`run_task`、`wait_task`、`get_task` 默认完整视图，`wait_any` 与 `get_session_result` 默认精简视图。
- 单次请求遇到 `TRANSPORT` 瞬时错误会自动重试 1 次；连续两次 `TRANSPORT` 失败才把任务判为 `failed`。
- 在工具栏之外修改宿主配置（如 `maxConcurrentTasks`，默认 `2`）会触发插件重载，并取消插件持有的在跑任务；由其他组件拥有的附着任务会 detach 并标为 `interrupted`。请在无活动任务时修改。

## 通信与权限边界

1. MCP 客户端通过 stdio 启动 `dist-package/bin/stdio.mjs`。
2. 中转脚本读取 `$DSH_HOME/harness-mcp-token.txt` 派生双向证书密钥，通过本地命名管道（Windows）或 Unix socket 建立 TLS 1.3 加密连接（`tls-pinned-v3`；可选 HTTP 默认关闭）。
3. **客户端允许调 MCP 工具 ≠ Harness 允许智能体执行危险操作**：MCP 侧授权和 Harness 内部沙箱／人工审批是两道独立关卡，后者仍受你在工具栏或会话里设定的权限约束。

## 已验证与未覆盖范围

- **离线门禁（`npm run check`）**：在 `0.2.2-rc.1` 依赖上全量通过（`tsc -p .`、`build.mjs`、`smoke`、`units`、`regression`、`pipe-security`、`recheck`、`maintenance` 与 `scripts/verify-dist.mjs`），GitHub Actions 在 Ubuntu 与 Windows（Node 22）双平台运行。
- **隔离 `0.2.2-rc.5` Web 真机**：实测完成 `dsh plugin --profile web add`、启动、TLS 管道连接、16 个工具注册、`harness_status` / `bridge_doctor` / `list_models` / `list_workspaces`，以及真实浏览器内 `shell.overlay` 浮窗渲染与切换交互（无界面报错）。
- **本机尚未覆盖**：带真实供应商凭证的模型／工具完整回合、侧边栏会话 `…` 菜单点击、`0.2.2+` Desktop 真机二进制与 macOS/Linux 真机宿主，详见 [docs/development-plan.md](docs/development-plan.md)。

## 详细文档

- [安装与客户端接入](docs/installation.zh-CN.md)
- [配置、模型锁定与权限边界](docs/configuration.zh-CN.md)
- [工具参考、会话接管与恢复](docs/usage.zh-CN.md)
- [故障排查与维护限制](docs/troubleshooting.zh-CN.md)
- [架构设计稿](docs/design.md) · [开发计划与兼容矩阵](docs/development-plan.md)
- [贡献指南](CONTRIBUTING.zh-CN.md) · [安全说明](SECURITY.md) · [第三方许可归属](THIRD_PARTY_NOTICES.md)

早期 0.2.x 桌面端历史验证记录仍保留中文原档：[可靠性改动](docs/audit-2026-10-17.md)、[桌面连接验证](docs/desktop-2026-10-18.md)、[新会话权限验证](docs/ui-permissions-2026-10-18.md)、[0.2.4 维护说明](docs/recheck-0.2.4.md)。

## 许可证

[MIT](LICENSE)。第三方与内置依赖许可详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
