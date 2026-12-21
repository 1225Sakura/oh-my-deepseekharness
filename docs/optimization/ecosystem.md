# 社区与宿主生态候选（Ecosystem Watch）

最后核验：2026-12-21。规则见 [charter.md §4](charter.md#4-社区资产复用六门)；证据见 [evidence.md](evidence.md)。**本页不是推荐安装清单**；未完成六门审计的项不会进入默认依赖。

## 初筛矩阵

| ID | 候选 | 身份/版本（核验日） | 许可证/溯源 | 宿主兼容信号 | 维护信号（2026-12-21） | 结论 | 证据/审计 |
|---|---|---|---|---|---|---|---|
| REUSE-000 | DSH 原生：Agent Teams / Plan / goal / workflow / ralph / plugin market / skills / session projections | 已装宿主 `0.3.0-rc.3` | 宿主 MIT（`package.json`） | 宿主内建 | 官方随版本迭代 | **adopt（战略基线）** | EV-02/04/07；ADR-0002 |
| REUSE-001 | `dsh-context` | `0.96.0`（已装于 web profile） | Apache-2.0；npm provenance 有 | `engines.dsh` 含 `>=0.3.0-rc.2`；自述 0.3.0-rc.2+ compatible | 5,685★；2026-12-20 推送；活跃 | **watch（本机已装；不作默认推荐/依赖）**：M2 深审发现外联、缓存写入、凭据/余额查询与 worker eval；先做隐私/网络配置审查 | EV-10/27；[审计卡](audits/2026-12-21-dsh-context.md) |
| REUSE-002 | `dsh-memento` | `0.6.5` | Apache-2.0；npm provenance 有 | `engines.dsh >=0.2.2-0 <0.4.0-0`；Node 与宿主 0.3 一致；README 自述已在 rc.4 核验 | 147★；2026-12-21 推送；活跃 | **pilot（M1 静态 + M-1 隔离装测完成；未 adopt/未安装）**：conformance 23/23；rc.3/rc.4 加载/读写/fail-closed 实测；发现 approval=never 下 `/memory` 命令即使 unattendedWrites=true 也拒绝、Windows ACL 非 0600 且无内置加密 | EV-11/27/29；[审计卡](audits/2026-12-21-memory.md)、[M-1 报告](audits/2026-12-21-memento-isolation.md) |
| REUSE-003 | `@kenz1117/dsh-engram` | `0.13.21`（**scoped 包**） | MIT；本轮未返回 npm provenance；34.26 MB unpacked | 未声明 `engines.dsh`；DSH peers 为 `*`；未见明确 rc.4 验证声明 | 88★；2026-12-20 推送；活跃 | **watch**：功能/工具面过重，仅作备选；禁止与 memento 并行；禁止装非 scoped `dsh-engram`（另一仓库） | EV-12；[审计卡](audits/2026-12-21-memory.md) |
| REUSE-004 | `dsh-gungnir` | `0.2.1` | Apache-2.0；本轮未见 npm provenance | peer 锁定宿主 `0.1.2-rc.1`；不兼容当前 0.3 线；测试脚本为占位 echo | 6★；GitHub 最后推送 2026-10-27；npm 最后更新 2026-09-04 | **reference**：仅借鉴证据判定思路；不采用为依赖 | EV-13；[审计卡](audits/2026-12-21-dsh-gungnir.md) |
| REUSE-005 | `dsh-budget` | 元数据读取于本轮 | Apache-2.0 | 未做 0.3 实测 | 13★；自述自 2026-10-05 冻结 | **reject（核心依赖）**：不作核心依赖；成本治理优先宿主 tokenMeter/官方用量面 | EV-19 |
| REUSE-006 | `dshmarket` | `1.88.3`（已装于 web profile） | MIT | 本机已加载 | 15,164★（应用仓库）；2026-12-20 推送 | **发现/分发渠道，不作核心依赖**；不自研市场 | EV-08 |
| REUSE-007 | `dsh-expert-orchestrator` | 元数据读取于本轮 | MIT | 未审计 | 15★；2026-12-17 推送 | **reference**：与 omd team/autopilot 重叠；观察其独立评审门设计 | EV-19 |
| REUSE-008 | `orbital-agents` / `dsh-advisor-plugin` / `dsh-answer-reviewer` / `dsh-loop-continue` | 元数据读取于本轮 | MIT | 未审计 | 4–13★；小规模/早期 | **reference / watch**：仅作评审门/续跑思路参考，不进入核心 | EV-19 |
| REUSE-009 | `awesome-dsh-plugin` | 仓库活跃；本地快照 2026-09-21 | CC0-1.0 | — | 26,938★；2026-12-20 推送 | **发现入口，不作权威**；上架不是质量/安全审计 | EV-07 |

## 关键说明

- **数量不是质量**：目录/市场宣称数量从数千到数万不等，本地旧快照更已过时（EV-07/08/09）；本页不采用聚合计数做决策。
- **同名包风险**：`@kenz1117/dsh-engram` 与 unscoped `dsh-engram` 不是同一仓库/版本线；任何后续安装必须写精确 scoped 包名和版本。
- **dsh-context 的“官方推荐”**：来自其项目 README 自述（C 级），本轮未在官方渠道独立核实；不影响其作为技术候选，但不引用为官方认证。M2 深审后结论收紧为 `watch`：本机已装，但不作为默认推荐/依赖；其外联/缓存/凭据/worker 行为详见审计卡。
- **尚未安装/批准**：memento、engram、gungnir 均未安装到本机 `web` profile；本页不构成安装授权。

## 下一评估队列

1. `dsh-memento`：M1 静态审计与 M-1 隔离装测已完成（见 [记忆审计](audits/2026-12-21-memory.md)、[M-1 报告](audits/2026-12-21-memento-isolation.md)）；仍为 pilot。若用户考虑采用：另立 ADR + 迁移/回滚、交互审批 UI/`workspace-write` preset UX、Windows 数据保护、CLI 事务安装/卸载残留验收。
2. `dsh-context` 后续选择：M2 已完成发布包静态审计并收紧为 `watch`；若要继续作为用户可选，另做隐私/网络开关审查与 rc.4 动态验证；HUD 边界见 [PROPOSAL-0002](proposals/PROPOSAL-0002-hud-orchestration-overlay-boundary.md)。
3. Team 模式与 Plan 模式真实探测（先在 rc.3，再 rc.4），为 ADR-0003 的实施门积累证据。
4. Evidence Contract/verifier 的对照实验设计（不因 gungnir 的 n=2 实验而直接自研）。
