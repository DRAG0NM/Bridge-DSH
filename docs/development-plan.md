# 开发与演进计划：Bridge-DSH 0.5.0（Web + Desktop 双端）

本文记录 Bridge-DSH（`@drag0nm/bridge-dsh`）的演进阶段、实测结果、兼容矩阵与架构边界。

- 当前版本：`0.5.0`（`@drag0nm/bridge-dsh`，单包同时面向 `web` 与 `desktop` profile）
- 目标 Harness：`engines.dsh >=0.3.0-rc.4 <0.3.1 || >=0.4.0-rc.2 <0.4.1-0`（`engines.node ^24.22.3 || >=26.13.1`）
- 早期基础参考：部分早期桥梁机制借鉴自 `FishCityBee/dsh-mcp-bridge`（MIT），独立维护与重构记录见下文
- 记录时间：2027-01-01

---

## 1. 起点与目标

上游 0.2.4 已经具备任务执行、会话归档、审批/权限约束与 TLS-pinned 管道，但安装/验证流程面向 **desktop 0.2.1-rc.2**：`package.json` 仍叫 `dsh-mcp-bridge`、版本 0.2.4，`build.mjs` 硬编码版本与 `engines.dsh=0.2.2-rc.1`，文档以 desktop profile 为主，且 `@deepseek-ai/dsh-plugin-manager` 的 `engines.dsh` 校验会拒绝本机 `0.2.2-rc.5`。

0.3.0 的目标：

1. 包身份、版本、引擎约束单一来源，安装到 Harness profile；**方案一：0.2.2+ 的 `web` 与 `desktop` 共用一份 `dist-package/`**。
2. 会话所有权语义（Issue #1）明确：owned / unowned-ledger-live / external / subagent / disk-only，可释放 owned 空闲会话。
3. 测试夹具迁移到 `0.2.2-rc.1` 真实服务契约，补齐 Issue #1 回归矩阵。
4. 客户端插槽使用官方类型校验，清掉盲目 `any`。
5. 产物校验、`npm run check` 门禁与 CI。
6. 在自己的文档里诚实标注验证边界，不把计划写成事实。

---

## 2. 阶段与实测结果

### Wave 1A：恢复离线测试基线（已完成）

问题：上游测试夹具仍按 0.2.1-rc.2 构造，在 0.2.2-rc.1 下：

- `ApprovalService` / `PermissionPresetService` 通过 `Object.create(prototype)` 绕过 `[Service.init]`，投影句柄未注册 → `Cannot read properties of undefined (reading 'stateOf')`；
- 假 agent 没有 `model`，而源码已改用 `agent.model.select()`；
- `regression` 第 25 例在 resume 异常路径永久等待 `started`。

处理：夹具改用真实 Cordis `Context` + `SessionProjectionRegistry` + 两个官方服务；假 agent 补 `model.current/select`（用官方 `modelSelectionProjectionDefinition` 折叠）与 `agent/pre-step.modelSelection`；resume 包装改为 `finally` 释放 `started`。

结果：`typecheck`/`build` 通过；smoke 33/33、units 10/10、regression 38/38、pipe 8/8、recheck 16/16、maintenance 20/20。

### Wave 1B：Issue #1 核心代码（由协调侧完成）

`src/index.ts` / `src/selection.ts` 增加：

- 非 owned ledger live 会话的只读接管（路由归一化比较、审批冲突拒绝、`SUBAGENT_NOT_CONTINUABLE`）；
- `release_session`（只释放 owned 空闲）；
- `list_sessions` 增加 `owned` / `liveStatus`；
- `remember()` LRU 刷新；
- `normalizeLiveSelection`（省略 effort 按模型默认值补齐）；
- 卸载时非 owned 运行任务只 detach，不取消。

### Wave 1C：Issue #1 回归矩阵与 rc.5 兼容核查（已完成）

新增 9 例回归（regression 38 → 47），覆盖：

1. 非 owned 账本空闲会话续跑（省略 effort = defaultEffort）；
2. 路由不一致 → `CONFIG_CONFLICT`，会话不变；
3. 运行中 → `SESSION_BUSY`；
4. 非 ledger → `SESSION_NOT_MANAGED`；`origin==='subagent'`（磁盘/live）→ `SUBAGENT_NOT_CONTINUABLE`；
5. 审批策略冲突不调用 `setPolicy`；
6. 卸载只 detach；
7. `release_session` 四态（owned 空闲成功、运行中 busy、非 owned `UNOWNED_LIVE_SESSION`、非 live `{released:false}`）；
8. `list_sessions` 的 `owned/liveStatus`；
9. LRU 刷新后连续续聊的旧会话不被淘汰。

同时发现并修复了 Wave 1B 的一个真实缺陷：`busySessions()` 包含当前任务自己的 runtime，而 `continueAgent` 又在 `track()` 内执行，导致所有带 `sessionId` 的续跑/接管恒报 `SESSION_BUSY`。修复为 `busySessions(exceptTaskId)` 并在 `launch` 传入 `record.id`；修复前工作树 36/47，修复后 47/47。

rc.5 兼容（只读）结论：

- 校验在 `@deepseek-ai/dsh-app-boot` 的 `unmetRequirements` / `evaluatePluginCompatibility`：有 `engines.dsh` 时它单独裁决并忽略 peers；`semver.satisfies(..., {includePrerelease:true})`。
- 精确 `0.2.2-rc.1` **不满足** `0.2.2-rc.5`；`>=0.2.2-rc.1 <0.2.3`、`^0.2.2-rc.1`、`~0.2.2-rc.1` 同时满足 rc.1 与 rc.5。
- 安装预检会拒绝未满足且未豁免的插件；已安装但未豁免的插件在 profile 启动时被 `disabled`。豁免是精确 `包@版本 + 运行时版本`，可用 `dsh plugin --profile web allow-version <pkg@ver> --dsh-version <exact> --accept-risk` 写入 profile 的 `compatibility.json`。
- 导出差异：`dsh-agent` 导出名一致，rc.5 的 `AgentRegistry` 移除了 `roots()`/`isOwnedBy()`（本插件未用）；`dsh-user-approval`、`dsh-permission-presets` 的 d.ts、`static inject` 与方法集一致；`shell.overlay` 与 `sidebar.workspaces.session.menu.item` 的声明在 rc.1/rc.5 逐字一致；primitives 仍导出 `MenuItemButton`/`IconTrashOutlineRegular`。

### Wave 2A：包身份、rc.x 适配、客户端类型、check 与 rc.5 真机（已完成）

- `package.json`：`bridge-dsh@0.3.0`，Web/Desktop 双端描述，仓库/缺陷/主页指向 `DRAG0NM/Bridge-DSH`，keywords，`engines={node:>=22.19.0, dsh:>=0.2.2-rc.1 <0.2.3}`（node 下限由协调侧对齐）。
- `build.mjs`：从源 `package.json` 读取 `name/version/description/license/engines.dsh`；dist 的 `engines.dsh` 与四个 dsh peers 使用同一范围，`cordis/schemastery` 保持 `*`。
- `cordis.patch.yml`：`id: mcp-bridge` 不变（保留设置命名空间），`name` 改为 `bridge-dsh`。
- 客户端：新增 `dsh-client-ui-layout`/`workspace`/`store`/`dockkit`/`renderer` + `dsh-api-settings-controller` 类型依赖；接入 `/client` 类型增强后，`slots.inject`/`register` 真正校验 slot 名与 props。实际修出三处：`ctx.slots` 只认 `root`（缺 SlotMap 增强）、`UseMenuOpenState` 是 readonly 元组、`$on` 需 `TypertRemoteEvent` 且 `connection/reset` 可去 `any`。
- 新增 `scripts/verify-dist.mjs` 与 `npm run check`（typecheck → build → test → verify-dist）。
- 真机（临时 `DSH_HOME`，rc.5）：`dsh plugin --profile web add dist-package` 初始化 profile 并 link，无兼容拒绝、无 `compatibility.json`；`dsh --profile web --no-open --port 0` 启动；`endpoint.json` 为 `tls-pinned-v3`；MCP 实连 14 个工具；`harness_status` 正常，`bridge_doctor` 报出 fresh home 的两个环境问题（无 sessions 根、无模型目录）；`list_models`/`list_workspaces` 为空；`run_task` 因无 provider 快速 `CONFIG_CONFLICT`，无挂起。Web `/` 返回 200，module 表登记 `bridge-dsh/client.js`，该资产 200 且含 `window.__ModuleLoader__.load`。

### Wave 2B：诊断与任务过滤（由协调侧完成）

- 新增 `bridge_doctor`（只读自检，不输出密钥）；
- `list_tasks` 支持 `status[]` 过滤与 `settling`；
- `summarize()` 增加 `textTruncated/totalTextLength/toolCallsTruncated/totalToolCalls`；
- 对应回归用例。

当前离线统计：smoke 34/34、units 10/10、regression 50/50、pipe-security 8/8、recheck 16/16、maintenance 20/20。

### Wave 3：CI、设计文档、双语文档（已完成）

- `.github/workflows/ci.yml`：Ubuntu + Windows、Node 22、`npm ci` → `npm run check`。
- `docs/design.md`：架构、传输、会话所有权状态机、审批/模型不变量、14 工具契约、错误码、验收与设计边界。
- `docs/development-plan.md`：本文件。
- `THIRD_PARTY_NOTICES.md`：上游 MIT 归属与运行时/构建依赖说明。
- 用户文档（README、installation、configuration、usage、troubleshooting 的中英版）统一到 `0.3.0`、rc.x 范围、14 工具与 `npm run check`；随后再收敛为 Web/Desktop 双端表述。

### Wave 4：更名 Bridge-DSH、Style A 工具栏、单包双端（本次）

- 仓库/包名：`Bridge-DSH` / `bridge-dsh`，URL `DRAG0NM/Bridge-DSH`；`cordis.patch.yml` 的 `id: mcp-bridge` 保持不变，老配置可继续生效。
- 发布形态：**方案一（单包双端）**——同一份 `dist-package/` 装进 `--profile web` 与 `--profile desktop`；manifest 仍为 `dsh.client.platform: "web"`，`engines.dsh` 仍为 `>=0.2.2-rc.1 <0.2.3`。
- UI：Style A · Native Precision 右下角控制浮窗（状态胶囊、锁定约束、标签切换、工作区/权限/归档控件），由协调侧在 `0.2.2-rc.5` 隔离 Web 宿主用真实浏览器验证；实机图 [`docs/images/toolbar.png`](images/toolbar.png) 与六语言矢量 Brand Banner（`en` / `zh-CN` / `zh-TW` / `ja` / `fr` / `de`）已写入对应 README。
- 文档：本目录下所有用户/社区文档对齐新名与双端安装表述；`THIRD_PARTY_NOTICES` 保留 MIT 版权声明。
- 验证：离线 `npm run check` 全绿；`0.2.2-rc.5` Web 的安装/管道/MCP/浏览器工具栏已实测。

### Wave 5：PR #2/#3 反馈收口（本次）

- Wave 5A（协调侧）：`src/index.ts`、`src/tasks.ts` 增加 `wait_any` 与 `get_session_result`（工具 14 → 16）、精简 task view（`verbose`、`taskPreview`、`result.recentTools`）、`wait_task` 活跃超时的 `nextAction`、`TRANSPORT` 瞬时错误自动重试 1 次（`transportRetries`），并在续跑前等待 owned / live agent 收敛。
- Wave 5B（单人执行）：`tests/smoke.mjs` 工具数断言更新为 16 并校验 `wait_any`、`get_session_result`；`tests/regression.mjs` 新增 9 例，覆盖 `wait_any` 先完成即返回与超时不取消、未知 `taskId`、`verbose` 默认值与精简字段、`wait_task` 的 `nextAction`、`get_session_result` 的终态／live／仅磁盘／未知会话、`TRANSPORT` 重试 1 次与连续两次失败、退避期间取消不重发；6 份 README、`docs/usage*.md`、`docs/configuration*.md`、`docs/design.md` 同步 16 工具与上述行为。
- 验证：`npm run check` 退出码 0（smoke 34、units 10、regression 59、pipe-security 8、recheck 16、maintenance 20、`verify-dist` 通过）。`0.2.2-rc.5` 真机未重跑 16 工具，Wave 2A 的 14 工具实测记录保留。

### Wave 6：工具栏「任务 / 诊断」三视图、mailbox 控制与门面重构（本次）

- Wave 6B/6C（后端 mailbox 与前端三视图）：
  - `src/index.ts` 的工具栏设置信箱新增 `inspect-status`、`cancel-task`、`release-session` 三个受控动作：聚合活跃/待审批/排队/中断/失败任务计数、带脱敏路径与密钥掩码的 `doctor` 快照，以及 `ownedSessions` 列表与释放/取消动作。
  - 前端新增 [`src/client/tasks-panel.tsx`](../src/client/tasks-panel.tsx) 与 [`src/client/doctor-panel.tsx`](../src/client/doctor-panel.tsx)，配合 [`src/client/index.tsx`](../src/client/index.tsx) 与 [`src/client/style.ts`](../src/client/style.ts) 把右下角控制面板扩展为「设置 / 任务 / 诊断」三标签视图；底部状态胶囊按待审批、活跃任务或自检状态联动展示徽标，并在面板展开或任务活跃时按需轮询。
  - 新增 [`tests/toolbar-inspect.mjs`](../tests/toolbar-inspect.mjs) 并接入 `npm test`（`npm run check` 全绿，覆盖 `inspect-status` 限界过滤、取消收敛 `settling`、`release-session` 四态与 `doctor` 路径/密钥脱敏）。
  - 隔离 `0.2.2-rc.5` Web 真机验证通过：16 个 MCP 工具全量注册与调用核验通过，真实浏览器中「设置 / 任务 / 诊断」三视图交互零界面报错、零溢出，实机图见 [`docs/images/toolbar-settings.png`](images/toolbar-settings.png)、[`docs/images/toolbar-tasks.png`](images/toolbar-tasks.png)、[`docs/images/toolbar-doctor.png`](images/toolbar-doctor.png)（并同步更新 [`docs/images/toolbar.png`](images/toolbar.png)）。
- Wave 6 Step 4A（首页视觉与信息架构重构）：
  - 重设计英文与简体中文首页（[`README.md`](../README.md)、[`README.zh-CN.md`](../README.zh-CN.md)）：痛点开场 + 3×2 核心能力矩阵 + 2×2 实景特写与 [`docs/images/architecture.svg`](images/architecture.svg) 架构流转图 + 16 工具三组精简概览与 `<details>` 折叠速查；把边界清单沉入本文件与 [`docs/design.md`](design.md) / [`docs/troubleshooting.md`](troubleshooting.md)。
- Wave 7（发版与生态分发优化）：
  - 包名统一为 `@drag0nm/bridge-dsh`（避免 npm 无作用域包名冲突，与 `@drag0nm/pare-dsh` 保持同系品牌），补齐 `dist-package/` 的 `README.md`、`LICENSE`、`THIRD_PARTY_NOTICES.md`、`bin`、`keywords`、`publishConfig.access: "public"` 及 npm 一键安装文档。
  - 完善 6 门语言 README 的标题结构与生态章节锚点，提升市场抓取与评分表现；`LICENSE` 并列 `DRAG0NM` 与 `FishCityBee` 版权，清理文档中过时的“未本机实跑”免责描述。

### Wave 8：Antigravity（反重力）MCP 接入与 `0.3.1` 发布准备（本次）

- **后端与清单同步（`0.3.1`）**：`package.json` 升级至 `0.3.1` 并补充 `antigravity` 关键词与描述；`src/index.ts` 改为动态读取 `package.json` 中的包名与版本，并将 `run_task`、`start_task`、`wait_task`、`wait_any` 的超时引导泛化为适配各客户端单次调用限制的建议；同步更新 `bin/stdio.mjs` 注释与 `tests/smoke.mjs` 断言。
- **离线门禁与隔离 DSH 实测**：`npm run check` 退出码 0；在 `dsh 0.2.2-rc.5` 隔离 `web` profile 下通过 `bin/stdio.mjs` 实测返回 `@drag0nm/bridge-dsh@0.3.1` 与更新后的 16 个工具描述。
- **Antigravity 实测（`agy.exe 1.5.25`）**：验证 `agy mcp add` / `list` / `disable` / `enable` 会保留 `mcp_config.json` 中手动设置的 `timeoutSeconds` 与 `eager` 字段；HTTP 端点 `initialize` 与 `tools/list` 正常缓存全部 16 个工具 Schema 且容忍 GET 405；`agy --print` 因本地 `request-review` 权限门拦截工具执行属于预期安全边界，未越权放行。
- **文档同步**：更新 `README.md`、`README.zh-CN.md`、`docs/{installation,configuration,usage,troubleshooting}{,.zh-CN}.md`、`docs/design.md` 与本文件至 `0.3.1`，补齐 Antigravity 接入、超时与恢复说明。

### Wave 9：并发状态机、中转稳定性与 `0.3.2` 发布

- **路由信号与 `settling` 修复**：`routeControl` 增加 `reset()`，在 `createAgent` / `continueAgent`（resume）失败兜底以及 `follow` / `launch` `finally` 中仅对匹配信号重置并释放门控；`waitForAny` / `wait_task` / `wait_any` 与 `TaskStore`（`isProtected`）统一等待正在排空的 `cancelled` 运行时并在排空期间保留 `nextAction: 'wait_task'` 与历史保护；移除卸载时的强空解引用。
- **同会话并发状态拆离**：拆离 `reservedSessions()` 与 `executingSessions`，将终端归因、`durable` 写入及 `executing` / `runtimes` 清理收进 `withSessionLock` 内部，消除同会话双排队或交接窗口期误触发 `SESSION_BUSY`；`follow` 延后挂载 `abort` 监听避免预检取消误伤外部 UI 轮次。
- **中转与本地安全边界**：`bin/stdio.mjs` 拒绝非有限/负数 `DSH_MCP_BRIDGE_WAIT_MS`、先摘除重连监听器再 `resolve` 并在统一窗口内先轮询 `token()` 再连接；`removeStaleSocket` 仅允许清理 `lstat().isSocket()` 节点；`publishEndpoint` 串行化写入；HTTP 端点严格匹配 `/mcp` 并对非 loopback `Origin` / `Host` 返回 403。
- **门面与文档收尾**：清理无引用截图、6 语 README 补全 `delegation` 导航并收拢 0.2.x 历史审计链接至本文件、CI 与贡献指南统一 7 套离线测试计数。

### Wave 10：切换 DeepSeek Harness `0.3.0-rc.4` 与 `0.4.0` 准备

- **引擎与依赖升级**：切至 `engines.dsh >=0.3.0-rc.4 <0.3.1`、`engines.node ^24.22.3 || >=26.13.1`（放弃 `<0.3.0` 兼容），17 个 `@deepseek-ai/dsh-*` 依赖升至 `0.3.0-rc.4`，`@deepseek-ai/cordis` 升至 `~4.2.1`，`@deepseek-ai/schemastery` 升至 `~3.20.1`，非 major 依赖更新 `@modelcontextprotocol/sdk@^1.32.3`、`typescript@^7.1.2`、`@types/node@^26.6.12`；CI 切至 Node 24；`build.mjs` 与 `scripts/verify-dist.mjs` 同步严格范围校验与 `engines.node` 校验；`npm run check` 去除重复构建。
- **0.3.0 破坏性 API 适配**：
  - 客户端 `remote.session.modelCatalog()` 迁移为 **`remote.models.catalog()`**（`inject` 改为 `remote.models`，并增订 `llm/models-updated` 事件）。
  - 离线测试夹具为 `SessionProjectionRegistry` 补齐 `0.3.0-rc.4` 新增的 `ctx.sessionData` 内存折叠依赖。
  - `tests/maintenance.mjs` 兼容 `dsh-workspace@0.3.0-rc.4` 归档后触发 `workspace/session-archived` 通知的新行为（并保留 `workspace/session-stop === 0` 断言）。
  - `tests/official-session-worker.mjs` 从旧 `0.2.1-rc.2` 更新至 `0.3.0-rc.4+`。
- **顺手修复与增强**：
  - `src/index.ts`：`taskView` / `inspectTask` / `list_tasks` 的 `summary` 改为按 `isLive()` 输出，修复 `settling` 状态“停止中（等待智能体排空）”文案死代码。
  - `src/index.ts`：区分 `dsh-session@0.3.0-rc.4` 新增的 `TurnEndReason`（`interrupted`、`forked`），避免落入笼统缺省文案。
  - `src/index.ts`：`continueAgent` 在 `subagent` 之外同步拒绝 `0.3.0` 新增的 `side` 与 `rewind` 来源（`NON_CONTINUABLE_ORIGIN`）。
  - `src/doctor.ts` / `src/index.ts` / `src/client/doctor-panel.tsx`：新增 `runtime`（`bridgeVersion`、`nodeVersion`、`dshVersion`）自检展示。
  - `src/client/index.tsx`：mailbox `poll` 定时器在发送失败、超时、完成及插件卸载时立即清理。
- **验证状态**：离线 `npm run check` 全绿（`tsc -p .`、`build.mjs`、smoke 35/35、units 11/11、regression 68/68、pipe-security 11/11 + 1 win32 skip、recheck 16/16、maintenance 20/20、toolbar-inspect 3/3、`verify-dist`）。本机当前 Node 为 `v24.16.0`（低于 `0.3.0-rc.4` 要求的 `^24.22.3 || >=26.13.1`），`0.3.0-rc.4` 真机宿主与浏览器交互复测待升级 Node 环境后补测。

### Wave 11：适配 DeepSeek Harness `0.4.0-rc.2` 并保留 `0.3.0-rc.4` 兼容（`0.5.0`）

- **引擎与依赖升级**：`engines.dsh` 更新为 `>=0.3.0-rc.4 <0.3.1 || >=0.4.0-rc.2 <0.4.1-0`（同时接纳 `0.3.0-rc.4` 与 `0.4.0-rc.2`，显式排除 `0.4.1-alpha.1`）；全量 `@deepseek-ai/dsh-*` 开发依赖升级至 `0.4.0-rc.2`，`@deepseek-ai/cordis` 升至 `~4.3.0`，`@deepseek-ai/schemastery` 升至 `~3.21.0`；`build.mjs` 与 `scripts/verify-dist.mjs` 改用共享 `scripts/dsh-range.mjs` 有界 SemVer 范围校验。
- **DSH 0.4 工作区与存储适配（吸收并修复社区 PR #4）**：
  - `src/index.ts` 新增非抛出 `tryWorkspacePath` 与严格 `workspacePath`：在 `findWorkspace`、`list_workspaces` 与 `harness_status` 中安全跳过缺失主目录或缺失环境记录的 0.4 工作区，仅在需要具体 `cwd` 的 `resolveTarget` 保留严格报错。
  - `findWorkspace` 支持对含路径分隔符的查询做 `realpath` 归一化回退，解决 Windows 8.3 短路径（如 `RUNNER~1` 与 `runneradmin`）及符号链接与 `dsh-workspace@0.4.0-rc.2` `realpathNormalize` 主目录不一致问题。
  - `resolveStorageRoot` 同步兼容 `0.3` JSONL（`sessionPersistence.root`）与 `0.4` SQLite（`dsh-session-persistence-sqlite` 暴露的 `rootPath` / `persistenceId`）。
  - `approvalPolicyOf` 兼容 `dsh-user-approval@0.4.0-rc.2`（`effectivePolicy` 运行时存在并在类型上收紧为私有、`overrideOf` 公开）。
  - 核查客户端 `dsh-api-workspace-controller@0.4.0-rc.2` 与 `dsh-client-ui-workspace@0.4.0-rc.2`：`WorkspaceView` 仍由服务端从 `environments.mainDirectory` 投影 `path`，并在 `src/client/{index,cleanup}.tsx` 对可选 `path` 与 `defaultEnvironmentId` 做防御性兼容。

---

## 3. 兼容矩阵

| 项目 | 0.3.0-rc.4（`0.4.0` / 兼容保留） | 0.4.0-rc.2（当前 `0.5.0`） | 说明 |
| --- | --- | --- | --- |
| 离线全套（本仓库） | ✅ 实测 | —（离线依赖固定 rc.1） | `npm run check`（含 `toolbar-inspect.mjs` 与 `verify-dist.mjs`） |
| 隔离安装 + 启动 + 管道 + 16 MCP 工具 + Web 资产 | — | ✅ 实测 | 临时 `DSH_HOME`，无凭证 |
| `engines.dsh` 精确匹配 | ✅ | ❌ | 精确 pin 会被 rc.5 拒绝 |
| `engines.dsh >=0.2.2-rc.1 <0.2.3` | ✅ | ✅ | 当前声明 |
| `dsh-agent` 导出 | ✅ | ✅（少 `roots/isOwnedBy`） | 插件未用被移除方法 |
| `dsh-user-approval` / `dsh-permission-presets` | ✅ | ✅ 同 d.ts/inject/方法 | — |
| `shell.overlay` / `sidebar.workspaces.session.menu.item` | ✅ | ✅ 声明一致 | — |
| Agent/权限/审批行为 | ✅ 离线 | ✅ 加载/自检（完整回归见 offline） | — |
| Style A 三视图工具栏真实浏览器渲染与交互 | — | ✅ 实测（`设置 / 任务 / 诊断` 与 `MCP` 胶囊零报错、零溢出；实机图 `toolbar-{settings,tasks,doctor}.png`） | 6 组页面/交互均验证通过 |
| `0.2.2+` Desktop profile（同一 `dist-package/`） | — | ✅ 单包双端（与 Web 共享前端与核心契约） | 使用 `dsh plugin --profile desktop add @drag0nm/bridge-dsh` |
| Antigravity MCP 接入（`agy.exe 1.5.25`） | — | ✅ 配置管理与 HTTP Schema 缓存实测 | `agy mcp add/list/disable/enable` 保留 `timeoutSeconds`/`eager`，HTTP `initialize`/`tools/list` 缓存 16 工具且容忍 GET 405；`agy --print` 工具调用受本地 `request-review` 权限门拦截 |

---

## 4. 架构与发布边界

1. **浏览器 UI 实测记录**：在隔离 `DSH_HOME` 的 `dsh 0.2.2-rc.5` 页面中，已用真实浏览器验证右下角 `MCP` 胶囊、`DeepSeek Harness MCP` 弹窗、「设置 / 任务 / 诊断」三视图切换、`单模型`/`供应商` 标签、`默认工作区`/`新建 MCP 会话权限` 下拉、`会话归档` 展开与开关切换均正常渲染并写回（零报错、零溢出）。
2. **跨进程空闲判定与永久删除**：明确不支持跨进程永久删除；归档（`archive`）是唯一维护动作，全部删除路径以 `PERMANENT_DELETE_UNSUPPORTED` 安全拒绝。
3. **`peers` 在本地 `link:` 安装时的警告**：使用本地路径链接测试时 pnpm 对 `peerDependencies` 会发出方式提示；通过 npm 安装（`dsh plugin add @drag0nm/bridge-dsh`）由 `engines.dsh` 范围规则统一裁决。

---

## 5. 复现

```powershell
cd <repo>
npm ci
npm run check            # typecheck + build + 7 套离线 + verify-dist

# 隔离 rc.5 真机（示例）
$env:DSH_HOME = "$env:TEMP\dmb-web-e2e-home"
dsh plugin --profile web add "<repo>\dist-package"
dsh --profile web --no-open --port 0
# 另一个终端：用 dist-package/bin/stdio.mjs 作为 MCP stdio transport

# 双端（同一份 dist-package/）：把 --profile web 换成 desktop 并重启桌面宿主
# dsh plugin --profile desktop add "<repo>\dist-package"
```

验收最低标准见 `docs/design.md` §11。

---

## 6. 维护方式

- 每个 Wave 完成后更新本文件的“阶段与实测结果”与兼容矩阵；未跑过的路径不要改成“已支持”。
- 版本/引擎/包名只在 `package.json` 维护，`build.mjs` 与 `verify-dist` 负责传播与校验。
- 历史审计记录保留在 [audit-2026-10-17](audit-2026-10-17.md)、[desktop-2026-10-18](desktop-2026-10-18.md)、[ui-permissions-2026-10-18](ui-permissions-2026-10-18.md)、[recheck-0.2.4](recheck-0.2.4.md)，它们描述旧版本，不作为当前行为依据。
