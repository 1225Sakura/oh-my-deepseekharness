# ADR-0003：Host-first 能力合并、拆包与弃用路线（草案）

- **Status**：Proposed（**不是执行授权**；D1=C 要求的重构 ADR 草案）
- **Date**：2026-12-21
- **Owner**：lead（草案）/ 用户（待批准）
- **Deciders**：用户（Phase 2 逐项批准）
- **Supersedes / Superseded by**：—

## Context

用户选定 D1=C + D2=H1 + D3=G1：在建立治理框架与审计证据之外，立即产出“拆分 bundle / 弃用重叠能力”的架构 ADR 草案。本 ADR 只确定候选处置与验证门，**不修改任何代码、工具面、默认行为、profile 或发布**。

> **2026-12-21 可行性注记（EV-24）**：DSH 官方开发文档表明每个 npm 包只有一个 `dsh.bundle`，`patch` 文件列表按顺序作为**一个 layer** 应用。原 Option B 的“同包多 bundle”不可行；真正的多包/可选安装分离必须拆成多个 npm 包。相关测量与触发条件见 [ADR-0004](ADR-0004-default-surface-measurement-and-packaging.md)（Proposed）；本 ADR 仍为 Proposed，不启动拆包。

触发事实：

- DSH 0.3 已原生提供共享任务板、Plan 模式/人工批准、goal、原生 Ralph/workflow、插件市场、会话投影/状态面板、续跑与持久 scoped PTC（EV-02/EV-04）。
- DSH 原生 Ralph 的完成是 worker 自报、无独立评估器（EV-04）——这是 omd 仍可能保有差异的窄缝。
- 社区 `dsh-context`（上下文洞察）与 `dsh-memento`（审批门记忆）已有活跃实现（EV-10/EV-11）；记忆类竞争极度过剩（EV-09）。
- omd 现有界面/运行时功能多，常驻上下文与工具选择成本需持续治理；上一轮已默认关闭 8 个低频工具，默认注册数在 README 为 25/24、最小 mock 实测 23（EV-05）。

## Drivers

1. **不重复宿主**：原生已覆盖的基础设施不再扩建；omd 保留编排语义与证据层。
2. **不破坏现状**：未经真实探测、六门审计和迁移设计，不删除/改名现有工具与 UI。
3. **常驻成本**：工具 schema、协议段、技能目录、默认启用的 UI/依赖都要可度量；预算写成门禁。
4. **可验证、可回滚**：每步改动小、有对照/测试、能退回旧行为。

## Evidence

| 证据 ID | 等级 | 支撑结论 | 局限 |
|---|---|---|---|
| EV-02/EV-04 | A | 原生能力面与边界（Team 默认关；Ralph 无独立验证；Plan 需批准；plugin_market 只读/安装审批分离） | 具体 preset 可见性未全量探测 |
| EV-05 | B | 当前工具/目录/协议的常驻规模与文档漂移；最小 mock 工具数 23 | mock 非真实 web 宿主；真实默认数需测试断言 |
| EV-06 | A/B | 宿主要求 Node 高于 omd 当前 package 声明 | metadata 未改，需批准 |
| EV-09/EV-10/EV-11/EV-12/EV-13 | B/C | 上下文/记忆/验证生态候选的成熟度、来源与风险 | 除 dsh-context 外未装测；全部未做完整源码安全审计 |
| EV-07/EV-08 | B/C | 市场/目录只作发现渠道，不是安全审计 | 目录条目动态变化 |
| EV-14/EV-15/EV-16/EV-18 | A | ADR、发布 provenance、安全评分、要求级别可作为治理依据 | 不替代实测与人工评审 |

## 能力面地图与候选处置（提案）

| 面 | omd 现有承载 | 原生/社区候选 | 重叠与主要风险 | 目标处置（待验证） | 前置门 |
|---|---|---|---|---|---|
| 执行模式路由/lifecycle | `protocol.js`、`keywords.js`、`hook.js`、`state-*`、autopilot/ralph/team 技能 | DSH goal、原生 Ralph/workflow | omd 不能复制循环引擎；状态与 goal/plan 可能双轨 | **保留核心薄路由/取消/交接**；探测 goal/plan 状态并避免双写 | 真实会话验证 cancel/status/恢复；状态一致性测试 |
| Team 任务板/协作 | team skill 优先 `team_task_*`，缺席回退文件任务表 | 原生 `agent-team` + `team_task_*`（Team 模式默认关） | 未说明如何开启 Team 模式；可见性依赖会话；文件回退与原生板可能分叉 | 首选原生任务板；补齐模式探测/启用指引；回退保留为显式降级 | 在 rc.3/rc.4 实测 Team 模式开/关时工具可见性与任务流 |
| Plan / ralplan / 批准 | ralplan/plan 技能、`ask_user_question` 批准 | 原生 Plan 模式 + `exit_plan_mode`；软指引 | 两套批准状态/UI；`exit_plan_mode` 当前 0 引用 | 保留共识评审与计划产物；研究用原生批准包裹执行门，避免双状态 | 设计 ADR + 真实交互测试；不得改变未批准计划语义 |
| Ralph 循环 | ralph skill + PRD + verifier + 状态 | 原生 ralph（worker 自报、无独立验证） | 循环重复；omd verifier 是否真正增益未对照 | **保留证据/验证增量**；不复制循环；若对照无增益则降级为说明/适配 | 证据契约提案 + ≥5 个真实任务对照（含失败/阻塞/重试） |
| HUD/会话界面 | `lib/client.js`、`hud.js`、`hud-route.js`、官方投影读取 | 官方会话状态面板/时间线/投影；`dsh-context`（已装） | 通用上下文/会话监控重复；客户端 bundle 常驻与维护成本 | 定位为**编排覆盖层**（模式/PRD/证据/干预）；通用上下文让位；考虑可选集成 | HUD 重叠清单 + 用户可见回归截图/测试；dsh-context 审计收口 |
| 跨会话记忆 | `omd_memory_*` + notepad | `dsh-memento`（pilot）、`@kenz1117/dsh-engram`（watch） | omd 自研简单存储；候选权限/供应链未全审 | **不再自研扩展**；先审 memento；若采用再做薄适配/迁移，现有工具不先删 | memento 六门+网络声明澄清+数据迁移/回滚方案 |
| 固定负载审计/预算 | `context-audit.js`、协议/目录/工具预算测试 | 官方 tokenMeter/contextPressure；dsh-context | 通用仪表盘重复；omd 自身固定负载仍需要预算门 | 保留**自身**固定负载预算测试/维护者诊断；不复制通用上下文 UI | 明确诊断仅维护者/按需，不增加默认常驻 |
| 插件分发/市场 | 无自研市场 | 原生 plugin_market、dshmarket、awesome 目录 | 目录质量/供应链风险 | 采用为分发/发现渠道，不自研 | 上架声明、许可证、精确版本、README 一致 |
| 外部检索 | 协议段指导 + 宿主工具探测 | 宿主 web_search/web_fetch、modsearch 可选 | 上一轮已基本 host-first；工具可能缺席 | 维持现状；不改默认 | 现有测试门与降级已验证 |
| 代码智能 | ast_grep 工具（默认关）、lsp 能力探测 | 宿主文件搜索/LSP 缝；官方工具 | 低频、可选依赖、schema 常驻成本 | 保持默认关/按需；评估是否移入可选集成 | 使用证据 + 依赖/预算测试 |
| 安全/自愈诊断 | defend/interventions/lookout/context audit（多数默认关） | 社区 dsh-defend 等；宿主权限/审批缝 | 安全缝仍有价值，但工具 schema 有成本；第三方安全插件未审计 | 安全钩子保留监控缝；读面工具按需；纳入可选/集成评估，先审计 | 攻击/误报回归 + 真实工具面测量 + 候选审计 |
| **Evidence Contract / 独立验证** | PRD/check/verifier 角色与流程 | 原生 Ralph 无独立 evaluator；gungnir 仅参考（不兼容 0.3） | 若自研，需证明不是重复且确有增益 | **核心差异化候选**：仅在对照实验证明有效后，经双钥匙自研；不属于本轮 | Gap Memo + 外部证据 + 独立 Critic + 用户批准；先做实验设计 |

## 拆包选项（Provisional，待可行性验证）

| 选项 | 形态 | 优点 | 代价/风险 | 初步判断 |
|---|---|---|---|---|
| A 单包 + 配置/preset 分层 | 保持单个 npm 包与 bundle；按 Config 默认关门控可选工具/集；文档与预设分组 | 发布/升级路径不变；最小风险；可立即减少默认面 | 包仍携带全部代码/依赖；用户需知道开关；隔离有限 | **短期优先**：先做默认面收窄与度量，不拆发布物 |
| B 多 npm 包（core + integrations；原称同仓多 bundle） | 拆成多个可独立安装的 npm 包/bundle（同包多 bundle 已被 EV-24 排除） | 默认安装面更小；边界清晰；可独立验证 | 版本/发布/文档/迁移成本最高；需要打包可行性 spike 与测量 | **暂不采用**：等 ADR-0004 触发条件满足后另立 ADR |
| C 拆成多个 npm 包 | `omd-core`、`omd-verify`、`omd-hud` 等独立发布 | 独立版本/ownership；可选安装最彻底 | 版本兼容矩阵、发布协调、用户迁移、文档成本最高 | **暂不采用**：除非 B 被证明不可行或出现独立维护者/发布节奏 |

**需要先回答的可行性问题**：DSH profile `bundles` 是否支持同一 npm 包的多个 bundle 入口？客户端 `lib/client.js` 与 `dsh.client` 能否仅在集成包启用时加载？工具注册能否按 preset/scope 隐藏而不只是 Config 开关？拆包后现有 `link:D:/omd` 安装与升级如何保持单命令？未验证前不选 B/C。

## 弃用与默认面调整纪律（提案）

任何能力面从默认启用改为可选/弃用/删除前，必须依次满足：

1. **替代已验证**：原生能力在目标宿主版本真实开启与通过回归，或社区候选通过六门；否则保留并修文档/探针。
2. **使用证据**：查看真实调用/会话日志或用户反馈；记录不采用/低使用的证据与局限；不以“零调用”单独推断可删（新功能观察期不足）。
3. **迁移与兼容**：说明替代路径、快捷键/命令/工具名变化、数据迁移/导出、保留只读或别名的最小窗口。
4. **常驻收益实测**：对默认注册工具数、schema 字符、技能目录、协议字节与加载时间做前后对比；不达标不推广。
5. **单独批准**：每一项默认变更走独立 ADR/提案 + 人类批准；发版/推送另批。

## Proposed implementation sequence（全部是未来工作，不在本轮执行）

- **S0 基线（仍需独立执行批准）**：把默认注册数、工具 schema 字符、协议/目录字节、HUD 加载体积、真实使用样本做成可重复测量；补 `apply_patch`/Team/Plan 的运行时探测记录。
- **S1 探测与 ADR 更新**：在 rc.3 与 rc.4 验证原生 Team（开/关）、Plan 批准、plugin_market、相关投影；按结果更新本 ADR 与 registry。
- **S2 低风险配置/文档**：仅对已验证且低风险的默认面/文档指引按单独批准改动；先做预算门与兼容测试。
- **S3 可选集成**：在 memory/HUD 等候选完成六门后，做薄适配或可选 bundle 原型；隔离 profile 验证，保留回退。
- **S4 弃用/拆包**：只有满足弃用纪律且打包可行性确认后才实施；否则维持单包 + 开关。

## Consequences / Risks

- 若盲目拆包：升级复杂度、用户困惑、双发布节奏可能高于收益；因此先度量、后结构。
- 若长期不拆：单包/默认面继续产生常驻成本；用预算门和默认关先缓解，定期复评。
- 平台模板/原生 UI 的契约仍在 rc 线演化；任何强绑定须有版本预飞行与能力探测。

## Acceptance & Verification（针对未来实施）

- 每项默认面变更前后：全量测试 + 真实轮次/兼容测试 + 预算测试结果（工具数/schema/协议/目录）。
- Team/Plan 相关：在 Team 模式开与关、`exit_plan_mode` 接受与修订路径各有实测记录。
- 包拆分相关：临时 profile 安装/升级/卸载测试；不破坏现有 `web` profile；文档步骤可由新用户复现。
- 回滚：Config 开关或旧 bundle 可恢复原行为；数据/状态无不可逆迁移；记录回滚演练结果。

## Open questions

1. 原生 Plan 模式与 omd ralplan 的批准/状态究竟如何合并，才不会双写/丢反馈？
2. 原生 Team 模式默认关闭时，omd team 应自动请求用户开启、静默用文件任务表，还是提示不可用？
3. Evidence Contract 的最小工具面/存储是否可完全复用 goal 与 team task，而不新增状态？
4. 拆 B 的打包能力是否存在，对 `dsh.client.inject` 与工具注册 scope 的影响？
5. omd 现有 memory 工具的用户数据如何导出/迁移到 memento（若最终采用）？

## Review trigger

Phase 2 启动前；DSH 0.3 stable/0.4 预发布；任一项六门审计完成；或 S1 探测失败时。

## Approval

- **Pending**。当前仅为 D1=C 要求的草案；未获执行批准。任何涉及代码/默认面/依赖的条目须另行提交 ADR 或提案并经用户批准。
