# PROPOSAL-0002：HUD 编排覆盖层边界（M3，拟议中）

- **Status**：方向已选定（用户 2026-12-21 选 HUD-A）；实施 ADR 见 [ADR-0005](../decisions/ADR-0005-hud-orchestration-overlay-implementation.md)（Proposed；**不改 HUD 代码/UI/默认/依赖**）
- **Owner**：lead　**日期**：2026-12-21
- **触发**：用户选定 Host-first（ADR-0002）并加选 M；omd HUD 经 hud-cockpit 多轮扩张后与官方会话面板/投影及 `dsh-context` 出现重叠；M2 发现 `dsh-context` 有外联/缓存写入，不能作为默认依赖。
- **相关**：[ADR-0002](../decisions/ADR-0002-host-first-thin-orchestration.md)、[ADR-0004](../decisions/ADR-0004-default-surface-measurement-and-packaging.md)、[dsh-context 审计卡](../audits/2026-12-21-dsh-context.md)、[hud 技能](../../../assets/skills/hud/SKILL.zh.md)、`.omd/plans/hud-cockpit.md`

## 1. 问题与已有证据

omd HUD 目前（`assets/skills/hud/SKILL.zh.md` 与 `lib/client.js`、`lib/hud-route.js`）已不只是一个五要素状态牌，而是包含以下卡片的驾驶舱：

- 主模式/次要模式/阶段/轮次/stale、PRD 进度（`prd_path` 的 story 计数）；
- 「需要你」（宿主 questions + omd interventions）；「目标与任务」（宿主 goal/todos 投影）；
- 「谁在干活」（宿主 subagent/timing + omd 干预台账）；
- 「上下文」（宿主 `contextPressure`/`contextBreakdown`，视觉沿用第一方 ContextMeter；无投影回退静态字符面）；
- 「代价」（宿主 tokenUsage/modelSelection）；「活动时间线」（omd 自有投影 `omdActivity`、最近事件、已加载技能）；
- 「计数」（进程内 interventions 台账的工具/错误/子代理/技能计数）；「记忆」（notepad 三区计数）；「数据面」（omd 静态协议/技能字符数）；「编队泳道」（team 阶段/交接/队员）。

另一方面，DSH 0.3 已有官方会话状态面板/时间线/token/model/goal/todos/subagent 等投影（EV-02/04、`.omd/plans/hud-cockpit.md` §0 E3 记录宿主 23 个投影），而 `dsh-context` 覆盖上下文仪表盘、逐请求时间线/事件、Agent 家族网络/协作任务等（EV-10 + M2 深审）。因此 HUD 中“通用会话洞察”部分与两者重叠，且维护成本/数据精度不及专用实现。

`dsh-context` M2 复核又发现：外联 HTTP（版本/定价/推荐/余额）、缓存写入、worker eval、凭据查询面；当前结论为 `watch`（本机已装，但不作默认推荐/依赖）（EV-27）。所以边界提案优先依赖**宿主官方第一方**，不把 `dsh-context` 当默认数据源。

## 2. 判断原则（按 H1）

- **只保留 omd 独有的“编排语义”**：omd 的模式/阶段/PRD 验收与证据、交接/团队泳道、omd 干预、固定负载预算、路由计数。
- **通用上下文/会话/成本/工具活动**归宿主官方面板/投影（以及用户自愿安装的 dsh-context）；omd 不重复造，也不默认依赖第三方。
- **HUD 是可选覆盖层**：没有 omd 活跃模式时不强行展示一堆通用卡片；会话空态只显示“待命 + 怎么启动 omd 模式”。
- 用户既有 HUD 不立即删除；如后续同意收窄，走独立 ADR/迁移与测试。

## 3. 功能映射（拟议）

| HUD 现有内容 | 官方 / dsh-context 是否已覆盖 | 拟议归属 | 说明 |
|---|---|---|---|
| 活跃 omd 模式、阶段、轮次、stale、次要模式 | 官方显示 goal/subagent/session 状态，但不知道 omd 模式状态机 | **保留（omd 核心）** | 编排状态是 omd 自身数据，不外包 |
| PRD 进度（story 完成度/当前 story） | 官方无 omd PRD 语义 | **保留并强化（omd）** | 后续可进一步展示 criterion/evidence 状态（需单独 ADR） |
| 团队阶段/交接泳道、omd 干预/需你决策 | 官方 task board 管任务；不表达 omd 五阶段/交接契约 | **保留（omd）** | 数据源应优先用原生任务板/交接文档，不复制原生任务板 |
| omd 固定负载（协议/技能/工具 schema）、路由/tier 计数 | 官方 token/context 统计不含 omd 私有预算 | **保留（omd）** | 属于 omd 自身成本治理/诊断 |
| 通用上下文占用/构成 | 官方 ContextMeter + contextPressure/contextBreakdown；dsh-context 有完整仪表盘 | **让位（官方优先）** | HUD 不再重复制作上下文仪表盘；如需要只保留一行摘要链接/由宿主显示 |
| 完整 token/成本/模型/effort 仪表 | 官方 tokenUsage/modelSelection；dsh-context 有成本估算 | **让位（官方/可选 dsh-context）** | 避免与宿主面板重复；模型/费用不属编排核心 |
| 通用活动时间线、最近事件、工具/子代理通用统计 | 官方会话面板/时间线/turnOutline/stats；dsh-context 更细 | **让位或降为 optional** | 只保留与 omd 模式/verifier/预算相关的计数；通用活动交给官方 |
| 通用 Agent 家族网络/全局会话列表/热力图/多会话 KPI | dsh-context 专长 | **让位（可选 dsh-context）** | omd HUD 仅保留本会话团队泳道；不读第三方数据 |
| 记忆三区计数（notepad） | 官方无 omd notepad 语义 | **保留（omd）** | 仅计数/入口，不复制记忆管理面板 |
| 已加载技能清单、数据源口径 | 官方技能目录/设置可查 | **可降为 full/维护者视图** | 默认 focused 不必占位；保留在按需详情 |

## 4. 选项

| 选项 | 内容 | 收益 | 代价/风险 | 评价 |
|---|---|---|---|---|
| **A（推荐）编排覆盖层** | HUD 只保留 omd 模式/PRD/交接/干预/固定负载/记忆计数等编排卡；通用上下文/成本/活动让位给官方（用户自行装 dsh-context 时并存）；默认 focused 更短 | 与 H1 一致、减少重复与维护、UI 更聚焦 | 需要设计收窄后的场景与测试；部分用户可能习惯旧卡片 | 推荐：先做边界确认，后续独立 ADR 再改码 |
| B 保持现状不依赖 dsh-context | 不改 HUD，仅文档说明与 dsh-context 并存 | 零改动 | 继续维护通用仪表盘重复面；与 H1 有张力 | 可作保守备选 |
| C 退役 omd HUD，完全交给官方 | 删除 HUD 面板/路由/工具，只保留 `/omd` 或状态摘要 | 维护最少 | 丢失 omd 模式/PRD/交接专属视图；用户工作流损失大 | 不推荐 |

## 5. 若选 A，未来实施门（不在本轮）

1. 单独写 ADR 列出**保留/删除/降级**的逐卡清单与用户可见影响；
2. 数据面：只消费宿主官方投影/omd 自有状态；不新增对 dsh-context 的依赖；
3. 测试：现有 `tests/lib/client-bundle.test.js`、`hud-route.test.js`、`hud.test.js`、`docs` 检查；删除卡片必须同时清理数据源/口径文案；
4. 回滚：保留旧 preset 或 revert 该 UI 修改；不改官方数据；
5. 任何默认 UI/工具面变化再次过用户批准；本轮只写提案。

## 6. 不做什么

- 不安装/升级/卸载 `dsh-context`；不把其网络/缓存功能引入 omd。
- 不更改 HUD 代码、样式、预设、hud.json 键集、MCP 工具或默认。
- 不删除现有 UI（仅拟议边界）。

## 7. 验收与复审

- 本提案的验收：功能映射表覆盖 HUD 主要卡片，明确哪些保留/让位/可选，并给出 A/B/C 选项；未改运行时代码。
- 复审触发：官方会话状态面板大改、`dsh-context` 网络/隐私问题解决或大版本、用户决定收窄 HUD、或新增 HUD 卡片前。
