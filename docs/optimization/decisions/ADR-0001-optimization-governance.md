# ADR-0001：用优化决策系统管理 omd 的文档与审批

- **Status**：Accepted
- **Date**：2026-12-21
- **Owner**：lead（维护）/ 用户（最终批准）
- **Deciders**：用户
- **Supersedes / Superseded by**：—

## Context

2026-12-21 用户要求新建优化框架文件夹存放文档，并明确：完整规划前不改代码；文档更新要有自己的想法且经 web search 基座优化；优先复用社区资产；自研及其资产须经 web 权威复核的审批；最终给选项。用户随后选定 **D1=C（治理 + 重构路线 ADR 草案）、D3=G1（双钥匙证据门）**。

本地同时发现文档漂移：README 写默认注册 25/24 个工具而 host-compat 仍写 33/32；host-compat 写 Node 下限与宿主 0.3 不同；旧维度框架引用已删除路径。若只增加文档面，会放大多源不一致。

## Drivers

- 降低重复调研与反复推翻决定的成本；
- 让“复用优先”可审计而不被目录热度误导；
- 保留自研空间但防止绕开审批；
- 文档与宿主快速迭代保持同步，且不成为新的常驻上下文负担。

## Evidence

| 证据 ID | 等级 | 支撑结论 | 局限 |
|---|---|---|---|
| EV-07 | B/C | 社区目录自述“收录≠质量/安全审计” | 目录本身不验证插件 |
| EV-14 | A | ADR 是记录决策上下文与取舍的成熟实践 | 不强制工具/模板 |
| EV-15/EV-16 | A | 发布 provenance 与安全评分可作为供应链输入 | 不替代源码/权限审计 |
| EV-17 | A/B | Agent Skills 的渐进披露支持按需组织文档 | 该页本轮全文抓取失败，仅摘要级 |
| EV-05 | B | 本地已有文档漂移，必须单源 | 只证明当前仓库状态 |

## Options considered

| 选项 | 说明 | 结论 |
|---|---|---|
| A 只建文档目录 | 便宜，但无审批/证据/复审规则 | 否决：会继续堆积无主文档 |
| B 目录 + 证据/双层审批（G1） + 回归单源 | 本 ADR 方案 | **采用** |
| C 仅人类审批 / 仅 web 自动裁决 | 前者不满足外部复核要求；后者不可问责 | 否决 |

## Decision

1. 建立 `docs/optimization/`：README、charter、registry、evidence、host-watch、ecosystem、decisions/proposals 模板与 audits。
2. 采用证据分级 A/B/C；**web search 只作证据复核，不承担批准**。
3. 社区采用过六门；自研采用双钥匙（Gap Memo + 独立 Critic + 具名人类在 ADR 批准）。
4. 治理文档与运行时改动分离；本阶段只做文档与只读预飞行，不触碰运行时文件。
5. 旧维度框架标 superseded；已有漂移以权威页修正并登记。

## Consequences / Risks

- 正面：决策可追溯，证据过期/反证有位置，复用与自研不再靠热度或记忆。
- 风险：维护成本、模板形式化。缓解：条目必须短、每项有 owner/review 触发；季度复核；无法维持时降级为 README+ADR 两文件。
- 风险：外部证据仍可能过时。缓解：记录访问日期与版本，关键结论本地预飞行/测试。

## Acceptance & Verification

- 目录与模板存在，registry 中每个条目有 owner/status/evidence/review 触发；
- 文档相对链接可达；不复制产品事实；
- 本轮 `git diff --name-only` 仅 `docs/`（不含运行时代码/资产/配置/测试）；
- 文档测试与相关基线通过（若因环境无法运行，记录原因）。

## Rollback

移除 `docs/optimization/` 与对应 README/host-compat/dimension-framework 文档修订即可；本阶段不改运行态，无数据迁移。

## Review trigger

2027-03-21 季度复核；若 registry 维护成本持续高于收益，重审是否降级为两文件方案。

## Approval

- External evidence review：本 ADR 引用的 A/B 来源已记录于 evidence.md；关键 UI/供应链结论保留局限。
- Human approval：用户 2026-12-21 选择 D1=C + D3=G1（消息“1c，2H1 ，3G1”）。
