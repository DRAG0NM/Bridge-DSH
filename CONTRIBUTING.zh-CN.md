# 贡献指南

[English](CONTRIBUTING.md) | 简体中文

欢迎帮助改进 Bridge-DSH。可复现的缺陷报告、文档、翻译、兼容性验证、测试和范围清晰的修复，都很有价值。

## 提交 Issue 前

- 先搜索已有的 [Issue](https://github.com/DRAG0NM/Bridge-DSH/issues)。
- 提供桥接插件版本／commit、Harness 版本与 profile（`web` 或 `desktop`）、操作系统、Node.js 版本、MCP 客户端及版本。
- 说明预期与实际行为，再提供尽量小且安全的复现步骤。
- 涉及文件修改、权限、取消任务或会话清理时，使用可丢弃的工作区和模拟数据。不要在真实会话历史上复现破坏性行为。
- 从日志和截图中删除 token、供应商凭据、私密提示词、本机用户名、私密路径和敏感文件内容。只提供相关片段。
- 不要在公开 Issue 中披露漏洞细节，请参阅 [SECURITY.md](SECURITY.md)。

中英文报告都欢迎，不要求同时提供两种语言。

## 开发流程

1. Fork 仓库，并为单一目标创建分支。
2. 阅读相关代码、测试以及对应版本的 Harness API 契约；先读 [docs/design.md](docs/design.md) 中的所有权、传输与审批不变量。
3. 安装锁定依赖，运行完整离线门禁：

   ```sh
   npm ci
   npm run check
   ```

   `npm run check` 会执行类型检查、构建 `dist-package/`、运行七套离线测试（smoke、unit、regression、pipe-security、recheck、maintenance、toolbar-inspect；传输套件覆盖 Unix socket 与 Windows 命名管道），并用 `scripts/verify-dist.mjs` 校验产物清单。

   这些测试通过，**不等于**已经验证真实 Harness 安装、真实浏览器工具栏、所有 MCP 客户端或所有操作系统。请说明实际验证到哪一层：静态检查、离线／模拟测试、隔离真机安装，还是带凭证的端到端回合。

4. 为行为变更补充回归测试，同时覆盖成功路径和相关失败路径。
5. 用户可见行为改变时，同步更新中英文文档，并保持验证边界诚实（见 [docs/development-plan.md](docs/development-plan.md)）。
6. 在 Pull Request 中说明问题、处理方式、实际运行过的命令，以及未能运行的检查。

CI（`.github/workflows/ci.yml`）在 `ubuntu-latest` 与 `windows-latest`、Node 22 上运行 `npm ci` 与 `npm run check`。

## 需要格外谨慎的变更

- **任务生命周期：** 排队和启动期间的取消、同一会话的并发任务、断线重连、重启和终止错误的报告。
- **模型路由：** 新会话和续聊实际使用的供应商、模型与推理等级，而不只是任务记录中的字段；比较 live 会话时保持 `normalizeLiveSelection` 语义。
- **会话所有权：** `owned`、`unowned ledger live`、`external`、`subagent`、disk-only 五种状态；绝不 dispose 插件不拥有的 agent。Issue #1 矩阵位于 `tests/regression.mjs`。
- **权限：** MCP 客户端的调用审批与 Harness 的执行审批属于不同层次，不要默默扩大任一权限范围。
- **会话维护：** 预览与执行是否一致、是否保留活跃会话、过滤范围、最后活动时间是否准确，以及文件路径是否始终位于预期目录。
- **持久化：** 并发写入、中断写入、保留策略，以及数据目录不可用时的恢复。
- **前端：** slot 类型、连续修改、响应乱序和可见的错误提示。
- **打包：** `package.json` 是 name/version/`engines.dsh` 的唯一来源；`build.mjs` 与 `verify-dist` 必须一致。

删除和恢复测试必须使用临时目录及模拟记录。不要把真实凭据或个人 Harness 数据加入测试和样例。

## Pull Request 范围

每个 PR 保持清晰、可审阅的范围。说明用户可见变化和兼容性影响。只有在有助于理解 UI 变化时才添加截图，并先去除私密信息。

不要添加暗示未经验证的测试结果、节省幅度、官方背书或平台支持的徽章。性能与成本结论需要提供可复现方法及适用条件。

## 许可证

仓库沿用现有的 [MIT License](LICENSE)。请保留版权及许可声明；上游归属与依赖许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。不要提交无权贡献的代码、素材或数据。
