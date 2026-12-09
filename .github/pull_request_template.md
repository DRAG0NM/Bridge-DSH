## Summary / 变更概要

<!-- English or Chinese is fine. / 中英文均可。 -->

## Why / 原因

Related issue / 关联 Issue：

## Behavior and compatibility / 行为与兼容性

<!-- Include changes to routing, permissions, task lifecycle, session ownership, persistence, packaging, or cleanup. / 说明模型路由、权限、任务生命周期、会话所有权、持久化、打包或清理方面的变化。 -->

- Package/version or `engines.dsh` change? / 包名、版本或 `engines.dsh` 是否变化：
- Does it change any public MCP tool or return field? / 是否改变公开 MCP 工具或返回字段：
- Profile impact (`web` / `desktop`, single bundle)? / profile 影响（`web` / `desktop`，单包双端）：

## Verification / 验证

<!-- List actual commands and results on this revision. Mark checks not run. Separate mocked tests from live integration. / 列出本提交实际运行的命令与结果，注明未运行项，区分模拟测试与真实集成验证。 -->

- `npm run check` result / 结果：
- Live Harness/MCP validation, if applicable (state rc.1/rc.5, isolated `DSH_HOME`) / 真实 Harness／MCP 验证（如适用，注明 rc.1/rc.5 与隔离 `DSH_HOME`）：
- Not run / 未运行项：

## Checklist / 检查清单

- [ ] I kept this PR focused. / PR 范围清晰。
- [ ] I added regression coverage, or explained why it is not needed. / 已补充回归测试，或说明无需补充的原因。
- [ ] I updated both English and Chinese documentation for user-facing changes, or explained why no update is needed. / 已为用户可见变化更新中英文文档，或说明无需更新的原因。
- [ ] I did not include credentials, personal session data, or private logs. / 未包含凭据、个人会话数据或私密日志。
- [ ] Destructive tests use temporary directories and synthetic data only. / 破坏性测试仅使用临时目录和模拟数据。
- [ ] I did not describe an unrun check as passing. / 未把未运行的检查写成通过。
