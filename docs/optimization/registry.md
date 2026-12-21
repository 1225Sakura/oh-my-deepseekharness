# 优化登记表（Registry）

> 本表是优化工作项的**唯一索引**；论证与证据分别链接到 ADR/audits/evidence，不在此复制。状态词表与结论图例见 [README.md](README.md#状态词表与图例)。最后更新：2026-12-21。

## 活跃登记

| ID | 类型 | 标题 | 状态 | Owner | 证据 | 决策/产物 | 复审触发 |
|---|---|---|---|---|---|---|---|
| GOV-001 | 治理 | 建立 `docs/optimization/` 决策系统（原 D1=C 文档部分） | verified | lead | EV-05、EV-14～18 | [README](README.md)、[charter](charter.md)、[evidence](evidence.md)、[host-watch](host-watch.md)、[ecosystem](ecosystem.md)、模板；链接/ID/EV 引用校验通过 | 季度复核 |
| ADR-0001 | 决策 | 优化治理 + 双钥匙审批（G1） | Accepted | 用户/lead | EV-07/14/15/16/17 | [ADR-0001](decisions/ADR-0001-optimization-governance.md) | 2027-03-21 |
| ADR-0002 | 决策 | Host-first 薄编排层（H1） | Accepted | 用户/lead | EV-01～11、EV-14～18 | [ADR-0002](decisions/ADR-0002-host-first-thin-orchestration.md) | DSH 0.3 stable / 0.4 预发布 |
| ADR-0003 | 决策 | 能力合并、拆包与弃用路线 | proposed（草案，非执行授权） | lead | EV-02/04/05/09～13 | [ADR-0003](decisions/ADR-0003-capability-consolidation-and-bundling.md) | Phase 2 启动前 |
| DRIFT-001 | 漂移 | README 默认工具 25/24 vs host-compat 33/32 | verified | lead | EV-05（最小 mock 23；README 口径 25/24） | 已修订 [host-compat.md](../host-compat.md) 两处计数与默认关闭 13 项清单 | 工具注册数变化时 |
| DRIFT-002 | 漂移 | Node 下限说明与宿主 0.3 不符 | verified（文档）；metadata 待 HOST-003 | lead | EV-06 | 已修订 [host-compat.md](../host-compat.md) 与 [README.md](../../README.md) 的说明；package.json 未改 | 宿主 Node engines 变化 |
| DRIFT-003 | 漂移 | 旧维度框架引用已删除路径 | verified | lead | EV-05 | 已在 [dimension-framework.md](../dimension-framework.md) 顶部标 superseded | 旧框架归档/迁移时 |
| DRIFT-004 | 漂移 | 资产对 `apply_patch`/`exit_plan_mode` 的指引缺失；Team 未写模式开启前置 | verified | lead | EV-24/26；本轮探测与测试 | W1 已按 rc.3/rc.4 实测更新 team、plan、ralplan 与 4 组编辑技能（中英）；`plugin_market` 仅作分发渠道不写入运行时 | DSH 能力/工具面变化时 |
| DRIFT-005 | 漂移 | `reference/awesome-dsh-plugin` 为 2026-09-21 旧快照 | verified（边界已登记） | lead | EV-07 | 只在 [ecosystem.md](ecosystem.md) 作为历史发现入口；不引用其数量 | 下次生态盘点 |
| DRIFT-006 | 漂移 | README 测试徽章/正文写 586，实际 `npm test` 当前为 62 files / 626 tests | verified | lead | EV-05；本轮 `npm test` 输出 | 已同步 README 的 alt/URL/正文为 626；L1f 系列测试通过（新增测试文件后 files 从 61→62） | 测试数变化（L1f 实测 files，tests 数由徽章互断） |
| HOST-001 | 宿主 | DSH `0.3.0-rc.4` 预飞行与影响记录 | verified | lead | EV-25、[host-watch](host-watch.md) | W0 修复后预飞退出 0；oracle 79/79；三个真实轮次全 PASS；package.json 逐字节还原 | 新 rc/stable 发布 |
| HOST-002 | 宿主 | 预飞门假红：stderr 文本误计；真实轮次脚本的 dsh-file-mount 旧前提；npm 安装引号问题 | verified | lead | EV-25；`.omd/tmp/preflight-rc4-w0.log` | 已改为 JSON reporter + argv npm 调用 + 源 profile 前后快照；新增 `tests/compat/preflight-checks.test.js`；rc.4 退出 0 | 预飞脚本再改/新宿主线 |
| HOST-003 | 宿主 | omd 包 `engines.node` 与宿主线的 Node 下限关系 | closed（政策：保留 `>=22.19.0` 不改码） | lead | EV-06/24；[host-compat](../host-compat.md) | 按 N1：包自身下限保留，实际组合以宿主 engines 较严者为准；文档已写明，不改 metadata | 若放弃 0.2.2 线或宿主 Node 要求变化 |
| REUSE-001 | 复用 | `dsh-context@0.96.0`（本机已装；通用上下文洞察/多 Agent UI） | watch（M2 深审收紧） | lead | EV-10/27、[审计卡](audits/2026-12-21-dsh-context.md) | 发现外联、缓存写入、余额/凭据查询与 worker eval；本机已装但不再推荐为默认依赖；先做隐私/网络审查 | 大版本发布；网络/隐私审查完成 |
| REUSE-002 | 复用 | `dsh-memento@0.6.5`（记忆，审批门/审计） | pilot（M1 静态 + M-1 隔离装测完成；未 adopt） | lead | EV-11/27/29、[记忆审计](audits/2026-12-21-memory.md)、[M-1 报告](audits/2026-12-21-memento-isolation.md) | 协议 conformance 23/23；rc.3/rc.4 加载/读写/fail-closed 实测通过；发现 approval=never 下 `/memory` 命令路径即使 unattendedWrites=true 也拒绝、Windows ACL 非 0600 且无内置加密；未安装到 web | 采用/替换前另立 ADR + 交互式审批 UX 与数据保护验收 |
| REUSE-003 | 复用 | `@kenz1117/dsh-engram@0.13.21`（记忆备选） | watch | lead | EV-12、[记忆审计](audits/2026-12-21-memory.md) | 不与 memento 并行；禁止误装非 scoped `dsh-engram`；若要评估须补溯源与权限 | 大版本/启用决定 |
| REUSE-004 | 复用 | `dsh-gungnir@0.2.1`（证据判定参考） | reference | lead | EV-13、[审计卡](audits/2026-12-21-dsh-gungnir.md) | 仅借鉴思路；peer 锁 0.1.2-rc.1、无 provenance、无真实测试，不采用 | 发布支持 0.3.x 的新版 |
| STRUCT-001 | 结构/打包 | 默认面测量与打包策略：单包 + 配置门控，暂不拆包 | approved（ADR-0004 Accepted；P1） | lead | EV-05/24/25/26 | [ADR-0004](decisions/ADR-0004-default-surface-measurement-and-packaging.md)；136/140/141 工具基线、PTC 盲区与拆包触发条件 | 任一触发条件满足或准备默认面变更时 |
| IDEA-001 | 研究/自研候选 | Evidence Contract v0（验收契约 + 独立 verifier） | proposed（EC-1 完成 Stage C v2 提案；Critic 批准 C1 干跑 only；用户未批 C1/运行时） | lead | EV-04、EV-13、EV-21～23、EV-28；[ADR-0003](decisions/ADR-0003-capability-consolidation-and-bundling.md) | [PROPOSAL-0001](proposals/PROPOSAL-0001-evidence-contract-v0.md)；[Stage B 报告](audits/2026-12-21-evidence-contract-stage-b.md)；[PROPOSAL-0003 v2](proposals/PROPOSAL-0003-evidence-contract-stage-c.md)：8 任务精确矩阵、T5a/b 拆分、n=1 降级为触发 C2-repeat、成本/隔离/凭据机制；Critic=APPROVE_C1_DRY_RUN_ONLY | 用户决定是否批准 C1 干跑；未批准 C2/运行时 |
| HUD-001 | 提案 | HUD 编排覆盖层边界（M3） | approved（用户选 HUD-A；实施 ADR Proposed） | lead | EV-02/04/10/26/27；[PROPOSAL-0002](proposals/PROPOSAL-0002-hud-orchestration-overlay-boundary.md)、[ADR-0005](decisions/ADR-0005-hud-orchestration-overlay-implementation.md) | 方向 A 已选；ADR-0005 列出保留/让位卡片、接口兼容边界、迁移清单、验收与回滚；未改 HUD | 用户批准 ADR-0005 实施；任何 HUD 代码改动前 |

## 说明

- **本轮不会执行** ADR-0003 / IDEA-001 / REUSE 的安装或运行时改动；HOST-002/HOST-003 属代码/元数据变更，需 Phase 2 批准。
- **DRIFT-001/002/003 的验证** 依赖本轮文档改动后的测试与 diff 检查；完成后更新为 `verified`。
- **降级触发**：若季度复核发现 registry/证据维护成本持续高于收益，按 ADR-0001 的重审项降级为 `README.md + decisions/` 最小结构；不保留空壳模板。
- **新增条目**：先在 registry 占 ID（`DRIFT-* / REUSE-* / HOST-* / IDEA-*`），再写提案/审计卡；禁止无 ID 的口头待办长期悬空。
