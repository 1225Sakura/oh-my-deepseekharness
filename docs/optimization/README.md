# omd 优化框架（Optimization Decision System）

> 本目录是 omd 针对 DSH 宿主更新、社区插件生态与自身架构进行持续优化的**唯一决策入口**。
> 生效：2026-12-21。用户已选定 **D1=C（治理 + 重构 ADR 草案）/ D2=H1（Host-first 薄编排层）/ D3=G1（双钥匙证据门）**；记录见 [ADR-0001](decisions/ADR-0001-optimization-governance.md)、[ADR-0002](decisions/ADR-0002-host-first-thin-orchestration.md)。
> 边界：这里只保存治理规则、证据索引、候选结论与 ADR；**不存放运行时代码，不复制产品说明、工具 schema、技能正文或完整调研草稿**。

## 先看哪张表

| 你要做什么 | 看哪里 |
|---|---|
| 了解规则、非目标、证据等级、审批门 | [charter.md](charter.md) |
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
5. **先治理、后架构、再代码**：本轮没有运行时改动。能力合并/拆包的草案在 [ADR-0003](decisions/ADR-0003-capability-consolidation-and-bundling.md)（状态 Proposed），任何代码改动须另行批准。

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

*维护者：lead。最后更新：2026-12-21。*
