---
name: Bug report / 缺陷报告
about: Report a reproducible problem / 报告可复现的问题
title: ""
labels: ""
assignees: ""
---

<!-- English or Chinese is fine. / 中英文均可，不要求双语填写。 -->
<!-- Do not include tokens, private logs, or vulnerability details. Read SECURITY.md first for security issues. / 不要提供 token、私密日志或漏洞细节；安全问题请先阅读 SECURITY.md。 -->

## What happened? / 发生了什么？

Expected behavior / 预期行为：

Actual behavior / 实际行为：

## Safe reproduction / 安全复现步骤

1.
2.
3.

<!-- Use a disposable workspace and synthetic sessions. Do not reproduce data loss on real history. / 使用可丢弃工作区和模拟会话，不要拿真实历史复现数据丢失。 -->

## Environment / 环境

- Bridge version or commit (this repo is `Bridge-DSH` (package `@drag0nm/bridge-dsh`), current `0.3.0`) / 插件版本或 commit（本仓库为 `Bridge-DSH`（包名 `@drag0nm/bridge-dsh`），当前 `0.3.0`）：
- Harness version and profile (`web` or `desktop`, expected `engines.dsh >=0.2.2-rc.1 <0.2.3`) / Harness 版本与 profile（`web` 或 `desktop`，预期 `engines.dsh >=0.2.2-rc.1 <0.2.3`）：
- Operating system / 操作系统：
- Node.js version / Node.js 版本：
- MCP client and version / MCP 客户端及版本：
- Transport (stdio or HTTP) / 连接方式（stdio 或 HTTP）：
- Session state, if relevant (`owned` / `unowned ledger live` / `external` / `subagent` / disk-only) / 如相关请注明会话状态：

## Relevant settings / 相关设置

<!-- Include model/provider mode, workspace selection, and permission settings only when relevant. Never include credentials. / 按需提供模型／供应商模式、工作区选择、权限设置；绝不要贴凭据。 -->

## Redacted evidence / 脱敏信息

<!-- Paste the smallest relevant error excerpt. Include `bridge_doctor` (with secrets removed) when it helps. Remove prompts, source files, tokens, private paths, and personal information. / 只贴最小相关报错片段；如有帮助可附上去敏后的 `bridge_doctor`。去除提示词、源文件内容、token、私密路径和个人信息。 -->

## Checks / 提交前检查

- [ ] I searched existing issues. / 我已搜索已有 Issue。
- [ ] I removed secrets and private information. / 我已去除密钥和私密信息。
- [ ] My reproduction does not require real user data or destructive actions against it. / 复现不需要真实用户数据，也不对其执行破坏性操作。
- [ ] I stated which level I verified: offline test, isolated real host, or authenticated end-to-end. / 我注明了验证层级：离线测试、隔离真机，或带凭证的端到端。
