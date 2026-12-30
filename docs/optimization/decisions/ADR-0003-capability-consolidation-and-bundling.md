# ADR-0003：Host-first 能力合并、拆包与弃用路线（草案）

- **Status**：**Accepted → in-progress（仅 Phase 3 范围；2026-12-30 用户「开始 Phase 3」已执行，尚未 Verified；28 天用量窗 2026-12-30→2027-01-27）** — S10 `run_code` 质量门拆分、U4 正式关闭、50 技能/33 角色 ≥4 周只读脱敏用量盘点（不删改技能/角色）；其余内容是提案，不是执行授权。见 [Phase 3 启动报告](../audits/2026-12-30-phase3-start-report.md) / EV-58。
- **Date**：2026-12-21
- **Owner**：lead（草案）/ 用户（待批准）
- **Deciders**：用户（Phase 2 逐项批准）
- **Supersedes / Superseded by**：—

## Context

用户选定 D1=C + D2=H1 + D3=G1：在建立治理框架与审计证据之外，立即产出“拆分 bundle / 弃用重叠能力”的架构 ADR 草案。本 ADR 只确定候选处置与验证门，**不修改任何代码、工具面、默认行为、profile 或发布**。

> **2026-12-21 可行性注记（EV-24）与 2026-12-22 同步**：DSH 官方开发文档表明每个 npm 包只有一个 `dsh.bundle`，`patch` 文件列表按顺序作为**一个 layer** 应用。原 Option B 的“同包多 bundle”不可行；真正的多包/可选安装分离必须拆成多个 npm 包。相关测量与触发条件见 [ADR-0004](ADR-0004-default-surface-measurement-and-packaging.md)（**Accepted — P1**，仅规划/测量策略，不授权改码）；本 ADR 仍为 Proposed，不启动拆包。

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
| EV-45 | B | 主仓 `c2b1ded0` 全量资产盘点：50 技能（13 核心 / 37 扩展）、33 角色、`lib/keywords.js` 8 路由（2026-12-30 复核实际 9 条含 `wiki`，旧计漏数）、`lib/worktree.js` 收缩与 U4（图 DAG 运行时二期）覆盖情况 | 静态盘点，未含 ≥4 周真实调用频次；删并前须补使用证据与独立 ADR |

## 能力面地图与候选处置（提案）

| 面 | omd 现有承载 | 原生/社区候选 | 重叠与主要风险 | 目标处置（待验证） | 前置门 |
|---|---|---|---|---|---|
| 执行模式路由/lifecycle | `protocol.js`、`keywords.js`、`hook.js`、`state-*`、autopilot/ralph/team 技能 | DSH goal、原生 Ralph/workflow | omd 不能复制循环引擎；状态与 goal/plan 可能双轨 | **保留核心薄路由/取消/交接**；探测 goal/plan 状态并避免双写 | 真实会话验证 cancel/status/恢复；状态一致性测试 |
| Team 任务板/协作 | team skill 优先 `team_task_*`，缺席回退文件任务表 | 原生 `agent-team` + `team_task_*`（Team 模式默认关） | W1 已实测 rc.3/rc.4 工具可见性（136→140）并更新技能前置（EV-26）；剩余风险是文件回退与原生板分叉 | 首选原生任务板；保留显式降级指引；不自动切换宿主 Team 模式 | 真实团队协作端到端行为回归（非仅可见性） |
| Plan / ralplan / 批准 | ralplan/plan 技能、`ask_user_question` 批准 | 原生 Plan 模式 + `exit_plan_mode`；软指引 | W1 已实测 rc.3/rc.4 `/plan` 可见性（141）并补条件式指引（EV-26）；剩余风险是两套批准状态双写 | 保留共识评审与计划产物；仅在宿主已处于 Plan 模式时用 `exit_plan_mode` 呈交 | 接受与修订路径真实交互测试；不得改变未批准计划语义 |
| Ralph 循环 | ralph skill + PRD + verifier + 状态 | 原生 ralph（worker 自报、无独立验证） | 循环重复；omd verifier 增益待按确定性优先方案重测 | **保留证据/验证增量**；不复制循环；先收口确定性 Layer 1（EV-31） | 见 IDEA-001 / PROPOSAL-0001 & 0003 v3 |
| HUD/会话界面 | `lib/client.js`（128.5 KB）、`hud.js`、`hud-route.js`、`lib/projection/*`（16.7 KB）、`state/tools/hud.mjs`（合计 183.3 KB / 占 `lib/` 49.5%） | 官方会话状态面板/时间线/投影；`dsh-context@0.99.0`（watch） | 通用上下文/会话监控重复；`dsh-context` 外联且含全局 System Prompt 注入面（`EV-27`/`EV-37`）；`hud-route.js` 重复 `isSafeWorkspaceCwd`（`EV-39`） | **`ADR-0005` Accepted（`P2甲 + P3甲`）**：收窄为编排覆盖层，**一并移除 `lib/projection/*`（`omdActivity`）**，不依赖第三方 | 在主仓分支按 ADR-0005 §4 验收（含 `hud-audit.mjs` 与真 Web 截图） |
| 跨会话记忆 | `omd_memory_*`（8.8 KB）+ notepad | `dsh-memento@0.6.6`（pilot，暂缓）、`@kenz1117/dsh-engram`（watch） | `0.6.6` 体积 3.80 MB、`engines.dsh >=0.3.0-rc.4`（弃 rc.3）、`node <25`；缺加密与 `ASI06` 审计（`EV-30`/`EV-37`） | **`P6甲` 已锁**：维持现状（不采用 `0.6.6`、不锁 `0.6.5`、不扩建 `omd_memory_*`） | 仅在上游修复兼容收窄并过 `ASI06`/加密边界后重开 |
| 固定负载审计/预算 | `context-audit.js`、协议/目录/工具预算测试 | 官方 tokenMeter/contextPressure；dsh-context | 主仓已建 `context-budget.test.js`（6500/3000、5120B、7000 字符）且 `9dec4bb7` 修复 `getAll()`（EV-33） | 保留**自身**预算门与维护者诊断；升格 PTC 真实开销测量（ADR-0004） | 补 PTC 内层定义与 OTel GenAI token 拆账测量 |
| 插件分发/市场 | 无自研市场 | 原生 plugin_market、dshmarket、awesome 目录 | 目录质量/供应链风险（`ASI04`） | 采用为分发/发现渠道，不自研 | 上架声明、许可证、精确版本、README 一致 |
| 外部检索 | 协议段指导 + 宿主工具探测 | 宿主 web_search/web_fetch、modsearch 可选 | 上一轮已基本 host-first；`ec95d99f` 已修复 PTC 下 webLane 误报 | 维持现状；不改默认 | 现有测试门与降级已验证 |
| 代码智能 | ast_grep 工具（默认关）、lsp 能力探测 | 宿主文件搜索/LSP 缝；官方工具 | 低频、可选依赖、schema 常驻成本 | 保持默认关/按需；评估是否移入可选集成 | 使用证据 + 依赖/预算测试 |
| 安全/自愈诊断 | `lib/defend.js`（3 缝扫描 + **S10 `run_code` 预检**）、interventions、lookout（工具面已默认关） | 社区 `dsh-defend@0.5.4` → 合并入 `dsh-security-pack@3.0.8`（`REUSE-010`，watch）；宿主权限/沙箱缝 | 默认工具面已关闭（`tools.diagnostics=false`，0 默认 schema 税，`EV-33`）；**S10 `run_code` erasable-syntax 门属确定性质量门，不能随通用扫描外包**；`dsh-defend` 上游合并冻结且 `security-pack` 无 provenance（`EV-34`） | **`P5甲` 已锁**：保留现行三缝（默认关工具面）；**暂不对合并冻结仓/无 provenance 包启动 `npm pack` 审计**；Phase 3（`STRUCT-002`）拆分 S10 `run_code` 质量门为独立模块 | `dsh-security-pack` 补齐 provenance 与稳定后再评估 |
| **Evidence Contract / 独立验证** | PRD/check/verifier 角色与流程（`prd.mjs amend` 已有 revision/锁；缺 `check` 绑定、`architectVerified` 写入口与 fail-closed，`EV-33`/`EV-39`） | 原生 Ralph 无独立 evaluator；gungnir 仅参考（不兼容 0.3）；`dsh-doublecheck@0.9.47`（`EV-40`）仅单任务且限 `node <25` | Stage B 全部 8/8 假放行为确定性检查（`EV-28`）；纯 LLM verifier 易被注入（`EV-31`） | **`P4甲 + S2甲` 已立项 [ADR-0006](ADR-0006-evidence-contract-layer1-deterministic.md)（Proposed）**：暂停 8M-token 纯提示词 Stage C，推进 **Layer 1 确定性 Code Grader** + `gate-report.json` 同构摘要（0 新默认工具） | 独立 Critic 复核 `ADR-0006` + 用户二次签批；Layer 2 前对比 `promptfoo`/`inspect-ai` 与 `dsh-sandbox-local` |

## 全量资产盘点：50 技能 + 33 角色卡 + `hook` 边界 + U4 关闭（`S4甲`，`EV-45`）

本节仅记录基于 `c2b1ded0` 的只读静态盘点与治理边界；**未经 ≥4 周脱敏真实会话调用证据与独立 ADR（`charter §6`），不删除或改名任何技能或角色卡**。

### 1. 50 个技能（13 核心 vs 37 扩展）

| 分层 | 数量 | 技能清单 | 治理判断 / 高重叠候选 |
|---|---|---|---|
| **核心编排与质量** | 13 | `autopilot`, `ralph`, `team`, `ralplan`, `deep-interview`, `cancel`, `plan`, `execute`, `review`, `verify`, `tdd`, `map`, `omd-doctor` | 保留为核心一等公民（其中 `ralph`/`team`/`plan`/`ralplan` 继续按 `ADR-0002`/`0006` 收紧与宿主边界） |
| **造船隐喻生命周期组** | 5 | `harbor`, `drydock`, `loft`, `refit`, `launch` | **高优先级盘点候选**：与通用 `plan`/`execute`/`verify`/`release` 语义存在潜在重叠；待 ≥4 周使用频次证据后决定保留、合并还是归档 |
| **元技能（自我演进）** | 3 | `skill`, `skillify`, `self-improve` | **高优先级盘点候选**：与原生 Skills 管理及人工审校流程边界需厘清 |
| **其他扩展（工程/调研/文档/记忆等）** | 29 | `agent-doc-discipline`, `ai-slop-cleaner`, `analyze`, `architecture-survey`, `ask-navigator`, `ask`, `autoresearch`, `best-practice-research`, `blast-radius`, `debug`, `deepinit`, `design`, `diagram`, `external-context`, `fix-ci`, `hud`, `minimal-code-discipline`, `minimal-prose-discipline`, `omd-setup`, `performance-goal`, `project-session-manager`, `release`, `remember`, `research`, `session-flow`, `trace`, `ultragoal`, `visual-verdict`, `wiki` | 维持 `metadata.omd-*` 与 `context-budget.test.js`（`SUMMARY_MAX_CHARS=96`、目录总量 ≤7,000 字符）；Phase 3 收集调用频次后按证据分批评估 |

### 2. 33 张角色卡（含 6 张细分 `*-reviewer`）

- **全量清单（33）**：`analyst`, `api-reviewer`, `architect`, `build-fixer`, `code-reviewer`, `code-simplifier`, `critic`, `debugger`, `dependency-expert`, `designer`, `document-specialist`, `executor`, `explore-harness`, `explore`, `git-master`, `information-architect`, `performance-reviewer`, `planner`, `product-analyst`, `product-manager`, `qa-tester`, `quality-reviewer`, `quality-strategist`, `researcher`, `scientist`, `security-reviewer`, `style-reviewer`, `test-engineer`, `tracer`, `ux-researcher`, `verifier`, `vision`, `writer`。
- **优先盘点候选**：6 张细分评审角色（`api-reviewer`, `code-reviewer`, `performance-reviewer`, `quality-reviewer`, `security-reviewer`, `style-reviewer`）及高度邻近角色（如 `product-analyst` vs `product-manager`、`explore` vs `explore-harness`），须在 Phase 3 按真实派发统计再立 ADR 评估是否收敛为“少而精核心卡 + 按需参数化评审清单”。

### 3. `hook.js` / `keywords.js` 9 路由（含 `wiki`）与原生 Skills 双触发边界

- `lib/keywords.js` 当前注册 **9 条关键词路由**：`cancel`, `ralph`, `autopilot`, `ralplan`, `deep-interview`, `ai-slop-cleaner`, `review`, `tdd`, `wiki`（2026-12-30 Phase 3 审计校正：旧文档记 8 条，漏了自 2026-09 起在册的显式 `wiki` 路由）。
- **风险**：`agent/pre-step` 基于关键词自动挂载技能，可能与 DSH 0.3 原生 Skills 的 `modelInvocable` 自动发现发生**双触发 / 冲突注入**（除 `/omd-cancel` 等显式强控制词外）。Phase 3 需产出 9 路由 vs 原生 `modelInvocable` 的实测双触发矩阵，明确哪些保留硬路由、哪些交回原生模型按需加载。2026-12-30 初版矩阵见 [Phase 3 启动报告](../audits/2026-12-30-phase3-start-report.md)：9/9 双通道可见；`cancel`/`ai-slop-cleaner`/`wiki` 存在 arm 写五模式外状态的不一致，未改路由。
- 备注：`lib/worktree.js` 现已收缩为 `run-state` CAS 跨进程锁（`withCrossProcessFileLock`），团队 worktree 管理已委托宿主，不再列为重复自研风险。

### 4. U4（图 DAG 运行时二期）正式关闭决议

- **处置**：**Rejected / Superseded**（`.omd/plans/upgrade-tracking.md` 挂账的 U4“图 DAG 运行时二期”）。
- **依据**：DSH 0.3 已原生提供 `workflow`（脚本子代理编排）与 `agent-team` 共享任务板（`EV-02`/`EV-04`/`EV-45`）；自研通用 DAG 运行时违背 `ADR-0002`（Host-first）与非目标纪律。回迁主仓 Phase 3 时在 `upgrade-tracking.md` 正式标注关闭并指向本节与 [roadmap.md](../roadmap.md)。

## 拆包选项（Provisional，待可行性验证）

| 选项 | 形态 | 优点 | 代价/风险 | 初步判断 |
|---|---|---|---|---|
| A 单包 + 配置/preset 分层 | 保持单个 npm 包与 bundle；按 Config 默认关门控可选工具/集；文档与预设分组 | 发布/升级路径不变；最小风险；可立即减少默认面 | 包仍携带全部代码/依赖；用户需知道开关；隔离有限 | **短期优先**：先做默认面收窄与度量，不拆发布物 |
| B 多 npm 包（core + integrations；原称同仓多 bundle） | 拆成多个可独立安装的 npm 包/bundle（同包多 bundle 已被 EV-24 排除） | 默认安装面更小；边界清晰；可独立验证 | 版本/发布/文档/迁移成本最高；需要打包可行性 spike 与测量 | **暂不采用**：等 ADR-0004 触发条件满足后另立 ADR |
| C 拆成多个 npm 包 | `omd-core`、`omd-verify`、`omd-hud` 等独立发布 | 独立版本/ownership；可选安装最彻底 | 版本兼容矩阵、发布协调、用户迁移、文档成本最高 | **暂不采用**：除非 B 被证明不可行或出现独立维护者/发布节奏 |

**仍待回答的可行性问题**：（*注：原“同一 npm 包多 bundle 入口”已被 `EV-24` 明确否决。*）若未来触发拆包（多 npm 包），客户端 `lib/client.js` 与 `dsh.client` 能否仅在集成包启用时加载？工具注册能否按 preset/scope 隐藏而不只是 Config 开关？拆包后现有 `link:D:/omd` 安装与升级如何保持单命令？未验证前不选 B/C。

## 弃用与默认面调整纪律（提案）

任何能力面从默认启用改为可选/弃用/删除前，必须依次满足：

1. **替代已验证**：原生能力在目标宿主版本真实开启与通过回归，或社区候选通过六门；否则保留并修文档/探针。
2. **使用证据**：查看真实调用/会话日志或用户反馈；记录不采用/低使用的证据与局限；不以“零调用”单独推断可删（新功能观察期不足）。
3. **迁移与兼容**：说明替代路径、快捷键/命令/工具名变化、数据迁移/导出、保留只读或别名的最小窗口。
4. **常驻收益实测**：对默认注册工具数、schema 字符、技能目录、协议字节与加载时间做前后对比；不达标不推广。
5. **单独批准**：每一项默认变更走独立 ADR/提案 + 人类批准；发版/推送另批。

## Proposed implementation sequence（已迁移至 `roadmap.md`）

完整 `Phase 0 → Phase 4` 依赖 DAG、逐阶段文件清单、Go/No-Go 验收门、验证命令与回滚方案已统一收口至 **[roadmap.md](../roadmap.md)**（`S7甲`）；插件工程化、`0.9.2` 硬切换（`S6丙`：放弃 `0.2.2`/`rc.3`、对齐 Node `^24.22.3 || >=26.13.1`）、双 patch 逻辑分层与 Trusted Publishing 发布链见 **[ADR-0007](ADR-0007-plugin-engineering-and-distribution.md)**（`S3甲`）。本 ADR 重点承载能力面合并地图、50 技能/33 角色盘点、`hook`/Skills 边界与 U4 关闭决议。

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
4. （已部分回答：`EV-24` 否定同包多 bundle）若走多 npm 包拆分，对 `dsh.client.inject` 与工具注册 scope 的影响如何？
5. omd 现有 memory 工具的用户数据如何导出/迁移到 memento（若最终采用）？

## Review trigger

Phase 2 启动前；DSH 0.3 stable/0.4 预发布；任一项六门审计完成；或 S1 探测失败时。

## Approval

- **Pending → 2026-12-23 部分批准**：用户回复「按推荐」= X4=甲，接受 **Phase 3 范围**（S10 拆分 + U4 正式关闭 + 启动 ≥4 周本地脱敏只读用量盘点；不删改技能/角色，不导出内容不上传）。当时未开始 Phase 3；**2026-12-30 用户「开始 Phase 3」后已进入 in-progress**（见下）。其余条目仍待逐项 ADR/批准。

## Phase 3 执行记录（2026-12-30，in-progress）

- **授权/分支**：用户 2026-12-30「开始 Phase 3」；分支 `optimization/phase3` 从 `e56d3bb` 切出。全量 `npm test` **64 files / 637 tests passed**。
- **S10（STRUCT-002）**：`lib/runcode-gate.js`（5,406 B）已从 `lib/defend.js` 拆出并独立拥有语法预检/默认 tier/`ctx.tools.guard` 注册/detection；defend 仅组合装配并保留旧导出兼容。defend 20,978→17,205 B；行为等价回归 + 独立模块测试 8 条。独立复核首轮 REVISE（M1+L1–L6，无 blocker/high）→ 全部修复 → 第二轮 **PASS**（无剩余 blocker/high/medium）；详见 [Phase 3 启动报告 §4](../audits/2026-12-30-phase3-start-report.md)。
- **U4**：`.omd/plans/upgrade-tracking.md` 的 U4 行及文末附记已正式标 `Rejected / Superseded`（宿主原生 workflow + agent-team 覆盖）；保留轮 15 已交付一期 MVP 历史，不删既有 graph 代码/资产。
- **用量盘点（STRUCT-003）**：`scripts/phase3-usage-inventory.mjs` 已起算 28 天本地只读脱敏窗口：`startedAt=2026-12-30T03:50:54.769Z`、`dueAt=2027-01-27T03:50:54.769Z`（状态在 gitignored `.omd/phase3/usage-inventory/state.json`）；初始零起点，**到期前不 Verified、不删改技能/角色**。
- **路由审计（初版）**：`scripts/audit-keyword-routes.mjs` 按实际 **9 条**路由（含 `wiki`；此前文档写 8 是漂移）产出矩阵：9/9 确定性 hook 样例命中、9/9 资产 `modelInvocable=true` 且在真实宿主最近 catalog（59 skills）可见；发现 `cancel`/`ai-slop-cleaner`/`wiki` 的 `arm:true` 会写五模式之外的状态，属既有状态契约不一致。初步处置：五模式 + cancel 保留硬路由；review/tdd/ai-slop-cleaner/wiki 候选交回原生按需加载（待 28 天窗 + 单独裁决）。本轮未改任何路由、hook、skill/role 资产。
- **仍未完成**：28 天窗口（至 2027-01-27）、S10 独立复核结论、路由/状态语义决策、Phase 4；因此状态是 in-progress 而非 Verified。
