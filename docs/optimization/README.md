# omd 优化框架（Optimization Decision System）

> 本目录是 omd 针对 DSH 宿主更新、社区插件生态与自身架构进行持续优化的**唯一决策入口**。
> 生效：2026-12-21；最近复核：**2026-12-30**（Phase 1 真 Web 验收后；锚定主仓 `1225Sakura/oh-my-deepseekharness@c2b1ded0`，`v0.9.1`，`master`）。用户已选定 **D1=C / D2=H1 / D3=G1**，并于 2026-12-22 完成 **`O1甲–O6甲`**、**`P1甲–P7甲`** 与 **`S1甲–S5甲 + S6丙 + S7甲 + S8甲`** 全量规划定盘；核心入口见 **[roadmap.md](roadmap.md)**、[ADR-0001](decisions/ADR-0001-optimization-governance.md)、[ADR-0002](decisions/ADR-0002-host-first-thin-orchestration.md)、[ADR-0003](decisions/ADR-0003-capability-consolidation-and-bundling.md)、[ADR-0004](decisions/ADR-0004-default-surface-measurement-and-packaging.md)（Accepted）、[ADR-0005](decisions/ADR-0005-hud-orchestration-overlay-implementation.md)（Verified）、[ADR-0006](decisions/ADR-0006-evidence-contract-layer1-deterministic.md)（Proposed）、[ADR-0007](decisions/ADR-0007-plugin-engineering-and-distribution.md)（Proposed）。
> 边界（`S8甲`）：这里只保存治理规则、证据索引、候选结论、路线图与 ADR；**不存放运行时代码，不复制产品说明、工具 schema、技能正文或完整调研草稿**。**本轮严格只修改文档，零仓库拉取、零 `package.json` 或运行时代码修改**；将本目录全部 **24 份文档**回迁主仓 `1225Sakura/oh-my-deepseekharness/docs/optimization/` 后，按 [roadmap.md](roadmap.md) 的 `Phase 0 → Phase 4` 逐阶段开独立分支实施并执行 `npm test` 核验。
>
> **2026-12-23 Phase 0 执行**：用户「按推荐」（X1=A / X2=甲 / X3=甲 / X4=甲 / X5=甲 / X6=甲）。已回迁 24 篇 → Phase 0 七项完成 → `npm test` **62 files / 631 tests passed** → **HOST-004 5/5 verified**（#1 leaf-guard 初测 FAIL→修 this 绑定→复测 PASS）。新审计卡：[Phase 0 + HOST-004](audits/2026-12-23-phase0-host004.md)、[ADR-0006 Critic REVISE](audits/2026-12-23-adr0006-critic.md)。**Y1=A：ADR-0006 已历经 v1→r2→r3→r4→r5：Critic 对 r4 复审 REVISE（N5）→ r5 已修（fresh check 覆盖新 HEAD 快照时必须清/重绑 architectVerified，新增 S30b；并修非阻断措辞），见 [Critic r4 复审](audits/2026-12-23-adr0006-critic-r4.md)；**独立 Critic 对 r5 复核 PASS（无阻断，EV-51）**，见 [Critic r5 PASS 卡](audits/2026-12-23-adr0006-critic-r5.md)；已获用户 2026-12-23 二次签批「批准」→ **Phase 2 已实施 → 代码复核 C1–C4 修复 → 复核 PASS → Verified**（`6fbf353` + `7f8f30a`；63 files / 656 tests passed；schema 6,085→6,367 净 +282 ≤415；[实施报告](audits/2026-12-23-phase2-adr0006-implementation.md) / [代码复核](audits/2026-12-23-phase2-adr0006-code-review.md) / EV-52、EV-53）。**。已裁：X5 SemVer **0.10.0**；X4 接受 ADR-0003 的 Phase 3 范围；X3 6,500 硬门不破（余量 415 chars）。**Phase 2 已 Verified；Phase 1 已 Verified（2026-12-30；2026-12-23 自测通过：61 files / 616 tests，`hud-audit` 198/198；EV-54；Critic 两轮复核 PASS EV-56；真 Web UI 验收 PASS EV-57，见 [真 Web 验收记录](audits/2026-12-30-adr0005-live-web-acceptance.md)）；Phase 3 已启动 in-progress（2026-12-30：S10 拆至 lib/runcode-gate.js，U4 已关闭，28 天用量窗至 2027-01-27，路由审计初版；EV-58，未 Verified）；Phase 4 未做；npm publish 未签。**

## 先看哪张表

| 你要做什么 | 看哪里 |
|---|---|
| 了解规则、非目标、证据等级、审批门 | [charter.md](charter.md) |
| 看 `Phase 0 → Phase 4` 依赖 DAG、护城河/非目标、验收门与回滚 | [roadmap.md](roadmap.md) |
| 看有哪些提案/优化/漂移/决策、各自状态和负责人 | [registry.md](registry.md) |
| 核对一个外部或本地判断的来源与局限 | [evidence.md](evidence.md) |
| 看 DSH 版本、原生能力变化与预飞行状态 | [host-watch.md](host-watch.md) |
| 看社区候选插件的采用/试点/观察/仅参考结论 | [ecosystem.md](ecosystem.md) |
| 看某个候选的详细审计卡 | [audits/](audits/) |
| 查已接受或待批准的架构决策 | [decisions/](decisions/) |
| 提新优化想法 | 复制 [PROPOSAL 模板](proposals/PROPOSAL-0000-template.md) 为 `PROPOSAL-<编号>-<slug>.md`，先在 registry 登记 |
| 记录一次跨模块或不可逆的技术决策 | 复制 [ADR 模板](decisions/ADR-0000-template.md) 为 `ADR-<编号>-<slug>.md` |

## 当前已锁定的方向

1. **Host-first**：DSH 已有的一等能力优先复用；omd 只做宿主不提供的编排策略、验收契约、独立验证与交接/预算治理。见 ADR-0002。
2. **复用优先、证据分级**：社区插件先过六道门；目录收录、星标与论坛推荐只是 C 级信号，不是安全审计。见 charter §4。
3. **自研双钥匙**：新的运行时能力/工具/技能/角色/协议段/持久格式先写 Gap Memo，经 A/B 外部证据复核与独立 Critic，再由具名人类负责人批准；Web search 只提供证据，不代替批准。见 charter §5。
4. **单一事实源**：宿主兼容数字与产品事实归各自权威页（[host-compat.md](../host-compat.md)、README、测试），本目录只索引；过时/冲突要记入 registry 并收口。
5. **先治理、后架构、再代码**：W0/W1 预飞修复与技能对齐已完成（见 [registry.md](registry.md) `HOST-001/002`、`DRIFT-004`）；**本轮文档修订严格遵循 `S8甲`，无任何仓库拉取、`package.json`、运行时代码、默认面或依赖改动**。[ADR-0003](decisions/ADR-0003-capability-consolidation-and-bundling.md)（in-progress，仅 Phase 3 范围）承载能力收口、50 技能/33 角色盘点与 U4 正式关闭（`S4甲`）；[ADR-0004](decisions/ADR-0004-default-surface-measurement-and-packaging.md)（Accepted，P1）锁定单包门控与测量规格，并升级 5 项 PTC（`run_code`）全链路验证矩阵（`S5甲`）；[ADR-0005](decisions/ADR-0005-hud-orchestration-overlay-implementation.md)（**Verified —— `P2甲 + P3甲` 已实施并真 Web 验收**）确定收窄 HUD 并移除 `lib/projection/*`（16.7 KB）；[ADR-0006](decisions/ADR-0006-evidence-contract-layer1-deterministic.md)（Proposed — **`P4甲 + S2甲`**）承载 Layer 1 确定性 `prd.mjs` 与 `dsh-doublecheck` Gap / `gate-report.json` 摘要；[ADR-0007](decisions/ADR-0007-plugin-engineering-and-distribution.md)（Proposed — **`S3甲 + S6丙`**）规划 `0.9.2` 硬切换至 `>=0.3.0-rc.4` 与 Node `^24.22.3 || >=26.13.1`（禁锁 `<25`）、manifest v1、双 patch 逻辑分层与 OIDC Trusted Publishing；`P5甲` 保留 `lib/defend.js`（`REUSE-010` 维持 `watch`）；`P6甲` 保留 `omd_memory_*`（暂缓 `dsh-memento@0.6.6`）。

## 完整路线图入口（`S7甲`）

完整 **`Phase 0 → Phase 4`** 依赖 DAG（Mermaid）、4 条护城河 vs 5 项非目标、逐阶段文件清单、Go/No-Go 门禁、验证命令与回滚方案统一维护在 **[roadmap.md](roadmap.md)**，本页不再重复展开长表：

- **Phase 0**（`P1甲 + S5甲`）：止血纠偏 + 5 项 PTC（`run_code`）一等公民验证矩阵（`HOST-004`）。
- **Phase 1**（`P2甲 + P3甲`）：`ADR-0005` HUD 编排覆盖层减法（含 `lib/projection/*` 移除）。
- **Phase 2**（`P4甲 + S2甲`）：`ADR-0006` Layer 1 确定性 `prd.mjs` + `gate-report.json` 摘要（需 Critic 复核与二次签批）。
- **Phase 3**（`S4甲 + P5甲`）：`ADR-0003` 50 技能/33 角色盘点与双触发审计、U4 关闭、拆分 S10 `run_code` 质量门（`STRUCT-002`）。**2026-12-30 已启动 in-progress**：S10 已拆至 `lib/runcode-gate.js`；U4 已在 `.omd/plans/upgrade-tracking.md` 关闭；28 天窗至 2027-01-27；详见 [Phase 3 启动报告](audits/2026-12-30-phase3-start-report.md) / EV-58（未 Verified）。
- **Phase 4**（`S3甲 + S6丙`）：`ADR-0007` `0.9.2` 硬切换至 `0.3.0-rc.4` & Node `^24.22.3 || >=26.13.1`、manifest v1、双 patch、可选 `dsh-standards`、Trusted Publishing 发版（需二次签批）。

## 与现有文档的边界

| 文档 | 角色 | 与本目录的关系 |
|---|---|---|
| [README.md](../../README.md) | 用户安装与功能入口 | 只链接本目录；不复制决策 |
| [docs/host-compat.md](../host-compat.md) | 宿主兼容权威页：范围、seam、升级清单 | `host-watch.md` 引用其结论并记录新版本预飞行；不重复兼容说明 |
| [docs/dimension-framework.md](../dimension-framework.md) | 旧 16 维问题链登记面；**部分路径已失效** | 已标为 superseded（历史参考）；新决策不进旧表，靠 registry 与新 ADR |
| [.omd/plans/upgrade-tracking.md](../../.omd/plans/upgrade-tracking.md) | 本地问题链/IC 台账 | 保留原职责；本目录只登记需要上层决策的条目 |
| `.omd/plans/*.md` | 一次性计划/草案（gitignored） | 草稿留在那里；稳定结论升级到本目录并经 ADR |

## 维护节奏

- **触发式复核**：DSH 新发布/预发布；候选插件发布或获准进入试点；相关 ADR 被修改；发现文档/运行时漂移。
- **日历复核**：每季度检查一次证据有效期与 registry 中过期的 `review_by`（尚无过期项时写 `next quarterly review`）。
- **证据纪律**：每条关键判断带证据 ID、等级（A/B/C）、访问日期与局限；关键结论优先本地探测或可复现仓库验证。
- **变更隔离**：治理文档 PR 与运行时改动 PR 分开；运行时改动走 Phase 2/3 的独立批准与验证。

## 状态词表与图例

- **提案/工作状态**：`proposed → approved → in-progress → verified → superseded/archived`；被阻塞的写 `blocked（原因）`。
- **社区候选结论**：`adopt（采用）/ pilot（试点或保留观察）/ watch（只跟踪）/ reference（仅参考）/ reject（不采纳）`。任何结论升级前必须补齐 charter 的复用六门。
- **证据等级**：**A** 官方规范/发布说明/标准；**B** 可复现的一手仓库、包元数据、本地探测；**C** 论坛/市场/聚合目录（只作需求与口碑信号）。

*维护者：lead。最后更新：2026-12-30。*
