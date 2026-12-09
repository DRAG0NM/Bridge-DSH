# Security

English | [简体中文](#安全说明)

## Reporting a vulnerability

Do not publish exploit details, credentials, private session data, or sensitive logs in an issue or pull request.

Check the repository's [Security page](https://github.com/DRAG0NM/Bridge-DSH/security) for an available private reporting channel. If a private reporting option is shown, use it. If none is available, open an issue that only asks the maintainer to arrange a private contact channel, without technical details or attachments. This document does not promise that private reporting is enabled or specify an email address or response deadline.

Once a private channel is established, include the affected bridge commit, Harness version, platform, impact, and a minimal reproduction using synthetic data. Do not reproduce data loss against a real installation.

## Security boundaries (0.3.0, web and desktop profiles)

- This is a third-party integration, not an official DeepSeek, Anthropic, or OpenAI product.
- The default transport is local stdio → relay → Windows named pipe / Unix socket with TLS 1.3 and token-derived, role-specific public-key pins (`tls-pinned-v3`). It does not open a TCP port by default. The pins authenticate possession of the shared token, not a process signature.
- Optional Streamable HTTP (`httpEnabled: false` by default) is **not** TLS-terminated by the bridge. Do not expose it to an untrusted network, and do not treat loopback as per-client isolation.
- Connecting an MCP client grants it access to the bridge's exposed tools. An authenticated connection is not proof of human approval for each operation.
- A client's permission to call an MCP tool is separate from the permissions of the Harness agent that performs the delegated work. Review both.
- Workspace selection and instructions such as “read only” are not substitutes for an execution sandbox or an access-control policy.
- **Live-session ownership:** the plugin only releases (`release_session`) agents it created or resumed and holds an `AgentHandle` for. It does not dispose a live agent owned by Harness or another component; such calls fail with `UNOWNED_LIVE_SESSION`. Non-owned live sessions are reused read-only and their approval policy/model are not silently rewritten.
- **Permanent deletion is unavailable.** The pinned official storage API has no verified safe cross-process deletion boundary. All plugin deletion paths fail closed with `PERMANENT_DELETE_UNSUPPORTED`; automatic maintenance only archives (`stopActivity: false`). Old `pending-deletes.json` data is read and reported, never executed or rewritten. This does not prove external writers are idle.
- **Subagent sessions** (`origin: "subagent"`) cannot be continued through this bridge.
- The plugin targets `engines.dsh >=0.2.2-rc.1 <0.2.3` and ships one bundle for the `web` and `desktop` profiles. Other Harness versions, other profiles, and client/platform combinations are not implied to be supported. Offline tests exercise `0.2.2-rc.1`; an isolated `0.2.2-rc.5` Web install/MCP/browser-toolbar check was also run, but a real authenticated model round and a `0.2.2+` Desktop binary were not.
- Prompts, files, results, and session metadata can contain private information. Share only what you are authorized to send to the selected model provider and MCP client.
- Protect bridge credentials and local state with appropriate operating-system access controls. Do not commit them or paste them into reports.
- Prefer archiving over permanent deletion when you may need a session again. Back up important data before testing cleanup features.

See the user guide for the exact behavior and data locations of the revision you are running. Review compatibility and permissions again when upgrading Harness or this bridge.

---

## 安全说明

### 报告漏洞

请勿在公开 Issue 或 Pull Request 中披露利用细节、凭据、私密会话数据或敏感日志。

先查看仓库的 [Security 页面](https://github.com/DRAG0NM/Bridge-DSH/security) 是否提供私密报告渠道；只有在实际显示该入口时才使用它。若没有可用入口，可以提交一个仅请求维护者提供私密联系方式的 Issue，不附技术细节或附件。本文不承诺已经启用私密报告，也不指定邮箱或响应期限。

建立私密渠道后，请提供受影响的插件 commit、Harness 版本、平台、影响和使用模拟数据的最小复现。不要在真实安装环境中复现数据丢失。

### 安全边界（0.3.0，web 与 desktop profile）

- 这是第三方集成，并非 DeepSeek、Anthropic 或 OpenAI 官方产品。
- 默认传输为本地 stdio → 中转脚本 → Windows 命名管道／Unix socket，使用 TLS 1.3 与由 token 派生的角色独立公钥锁定（`tls-pinned-v3`）。默认不监听 TCP。锁定认证的是共享 token 的持有者，不是进程签名。
- 可选 Streamable HTTP（默认 `httpEnabled: false`）**不由桥接提供 TLS**。不要暴露到不可信网络，也不要把 loopback 当成不同客户端之间的隔离。
- 接入 MCP 客户端意味着它可以访问桥接公开的工具。连接通过认证，不等于每次操作都已经得到人的批准。
- 客户端调用 MCP 工具的许可，与实际执行委派任务的 Harness 智能体权限是两层不同控制，需要分别审阅。
- 工作区选择以及“只读”等文字指令不能替代执行沙箱或访问控制策略。
- **live 会话所有权：** 插件只释放自己创建／恢复并持有 `AgentHandle` 的 agent（`release_session`）。它不会处置 Harness 或其他组件持有的 live agent；这类调用返回 `UNOWNED_LIVE_SESSION`。非 owned live 会话只被只读复用，其审批策略／模型不会被静默改写。
- **永久删除不可用：** 固定版本的官方存储 API 没有已验证的跨进程安全删除边界。插件内所有删除入口都以 `PERMANENT_DELETE_UNSUPPORTED` 拒绝；自动维护只归档（`stopActivity: false`）。旧 `pending-deletes.json` 只读报告，绝不执行或改写。这不证明外部写入者空闲。
- **子智能体会话**（`origin: "subagent"`）不能通过此桥接继续。
- 目标 Harness 为 `engines.dsh >=0.2.2-rc.1 <0.2.3`，同一份产物面向 `web` 与 `desktop` profile。不意味着支持其他 Harness 版本、其他 profile、客户端或平台组合。离线测试针对 `0.2.2-rc.1`；另在隔离环境完成了 `0.2.2-rc.5` Web 的安装／MCP／浏览器工具栏检查，但未验证真实凭证的模型回合与 `0.2.2+` Desktop 二进制。
- 提示词、文件、结果和会话元数据可能包含私密信息。只向所选模型供应商和 MCP 客户端共享你有权提供的内容。
- 用适当的操作系统访问控制保护桥接凭据和本地状态，不要提交进仓库或粘贴到报告中。
- 将来可能需要的会话优先归档，不要永久删除。测试清理功能前先备份重要数据。

具体行为和数据位置请以所运行版本的用户指南为准。升级 Harness 或桥接插件后，应重新检查兼容性和权限。
