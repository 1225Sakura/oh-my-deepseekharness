# 社区与宿主生态候选（Ecosystem Watch）

最后核验：**2026-12-22**（实时 npm/GitHub 元数据核验）。规则见 [charter.md §4](charter.md#4-社区资产复用六门)；证据见 [evidence.md](evidence.md)。**本页不是推荐安装清单**；未完成六门审计的项不会进入默认依赖。

## 初筛矩阵

| ID | 候选 | 身份/版本（核验日） | 许可证/溯源 | 宿主兼容信号 | 维护信号（2026-12-21） | 结论 | 证据/审计 |
|---|---|---|---|---|---|---|---|
| REUSE-000 | DSH 原生：Agent Teams / Plan / goal / workflow / ralph / plugin market / skills / session projections | 已装宿主 `0.3.0-rc.3` | 宿主 MIT（`package.json`） | 宿主内建 | 官方随版本迭代 | **adopt（战略基线）** | EV-02/04/07；ADR-0002 |
| REUSE-001 | `dsh-context` | `0.99.0`（上游最新；本机此前装 `0.96.0`） | Apache-2.0；npm provenance 有 | `engines.dsh` 含 `>=0.3.0-rc.2`；自述 0.3.0-rc.2+ compatible | 5,702★；2026-12-22 推送；活跃 | **watch（不作默认推荐/依赖）**：外联/缓存/余额/worker eval 外，新增核实全局 System Prompt Prefix/Suffix 注入面（`ASI01`/`ASI06`）与 6 项 client inject；先做隐私/注入配置审查 | EV-10/27/30/37；[审计卡](audits/2026-12-21-dsh-context.md) |
| REUSE-002 | `dsh-memento` | `0.6.6`（上游最新；M-1 实测 `0.6.5`） | Apache-2.0；npm provenance 有 | `engines.dsh >=0.3.0-rc.4 <0.4.0-0`（**注：`S6丙` 已拟在 `0.9.2` 放弃 `rc.3`，届时 `rc.3` 错位消失**）；**`node >=24.9.0 <25`（仍阻断 Node 26+，硬冲突）** | 147★；2026-12-21 推送；活跃 | **pilot（`P6甲` 已锁：暂缓采用 `0.6.6`，不锁 `0.6.5`）**：`S6丙` 仅消除 `rc.3` 错位，但 `Node <25` 硬冲突、体积 1.10→3.80 MB、`prompt-modification` 标签与 `ASI06`/加密边界未解，仍维持暂缓；保留现有 `omd_memory_*`（8.8 KB）不扩建 | EV-11/27/29/30/37；[审计卡](audits/2026-12-21-memory.md)、[M-1 报告](audits/2026-12-21-memento-isolation.md) |
| REUSE-003 | `@kenz1117/dsh-engram` | `0.13.21`（**scoped 包**） | MIT；本轮未返回 npm provenance；34.26 MB unpacked | 未声明 `engines.dsh`；DSH peers 为 `*`；未见明确 rc.4 验证声明 | 88★；2026-12-20 推送；活跃 | **watch**：功能/工具面过重，仅作备选；禁止与 memento 并行；禁止装非 scoped `dsh-engram`（另一仓库） | EV-12；[审计卡](audits/2026-12-21-memory.md) |
| REUSE-004 | `dsh-gungnir` | `0.2.1` | Apache-2.0；本轮未见 npm provenance | peer 锁定宿主 `0.1.2-rc.1`；不兼容当前 0.3 线；测试脚本为占位 echo | 6★；GitHub 最后推送 2026-10-27；npm 最后更新 2026-09-04 | **reference**：仅借鉴证据判定思路；不采用为依赖 | EV-13；[审计卡](audits/2026-12-21-dsh-gungnir.md) |
| REUSE-005 | `dsh-budget` | 元数据读取于本轮 | Apache-2.0 | 未做 0.3 实测 | 13★；自述自 2026-10-05 冻结 | **reject（核心依赖）**：不作核心依赖；成本治理优先宿主 tokenMeter/官方用量面 | EV-19 |
| REUSE-006 | `dshmarket` | `1.88.3`（已装于 web profile） | MIT | 本机已加载 | 15,164★（应用仓库）；2026-12-20 推送 | **发现/分发渠道，不作核心依赖**；不自研市场 | EV-08 |
| REUSE-007 | `dsh-expert-orchestrator` | 元数据读取于本轮 | MIT | 未审计 | 15★；2026-12-17 推送 | **reference**：与 omd team/autopilot 重叠；观察其独立评审门设计 | EV-19 |
| REUSE-008 | `orbital-agents` / `dsh-advisor-plugin` / `dsh-answer-reviewer` / `dsh-loop-continue` | 元数据读取于本轮 | MIT | 未审计 | 4–13★；小规模/早期 | **reference / watch**：仅作评审门/续跑思路参考，不进入核心 | EV-19 |
| REUSE-009 | `awesome-dsh-plugin` | 仓库活跃；本地快照 2026-09-21 | CC0-1.0 | — | 26,938★；2026-12-20 推送 | **发现入口，不作权威**；上架不是质量/安全审计 | EV-07 |
| REUSE-010 | `dsh-defend`（合并去向 `dsh-security-pack` / `dsh-mask`） | `dsh-defend@0.5.4`（1.45 MB）；`security-pack@3.0.8`（415 KB）；`mask@0.2.40`（1.82 MB） | Apache-2.0；`defend`/`mask` 有 provenance，**`security-pack` 无 provenance** | `defend`/`security-pack` 覆盖 0.3.x；`mask` 要求 `>=0.3.0-rc.4 <0.4.0-0` | `defend` 35★（**上游已声明合并收口至 `dsh-security-pack`，停新功能**）；`security-pack` 3★ | **watch（`P5甲` 已锁：暂不启动 `npm pack` 审计）**：保留 `lib/defend.js`（默认关工具面 0 schema 税），Phase 3（`STRUCT-002`）拆分 S10 `run_code` 质量门；待 `dsh-security-pack` 补 provenance 与稳定后重审 | EV-30/33/34/39 |
| REUSE-011 | `dsh-doublecheck`（交付质量门） | `0.9.47`（`PerryLink/dsh-doublecheck`，1.25 MB） | Apache-2.0；npm provenance 有 | `>=0.3.0-rc.4 <0.4.0-0`；**`node >=24.9.0 <25`（阻断 Node 26+）** | 63★；2026-12-21 发布；活跃 | **reference / watch（`S2甲` 纳入 `ADR-0006` Gap Memo）**：会话级 `grill→design→red→green→review→verify` 门与 `gate-report.json` 输出值得借鉴；但缺失多故事 `prd.json`/`ralph`/`criterionAmendments`/`architectVerified` 且 `node <25` 冲突，不作依赖 | EV-40；[ADR-0006](decisions/ADR-0006-evidence-contract-layer1-deterministic.md) |
| REUSE-012 | `dsh-auto-review` / 官方 `dsh-experimental-auto-review`（双模型审批） | `dsh-auto-review@0.16.7`（3.91 MB） | Apache-2.0；npm provenance 有 | `>=0.3.0-rc.4 <0.4.0-0` | 262★；活跃 | **watch（专业周边，不进默认依赖）**：具备 `network:egress`/`sessions:read`/`sessions:write` 外联审查面；仅在高风险无人值守场景另行评估 | EV-41 |
| REUSE-013 | `dsh-checkpoint-rewind` / `@goodandready/dsh-time-machine`（会话快照与回滚） | `0.6.49`（1.40 MB）/ `0.1.37`（162 KB） | Apache-2.0（`prov=True`）/ MIT（`prov=False`） | `>=0.3.0-rc.4` / `0.2 & 0.3` | 35★（活跃）/ 早期 | **watch（非目标域，不自研）**：`omd` 不建设快照/git `/rewind` 功能；按需交由社区专业插件承载 | EV-41 |
| REUSE-014 | `dsh-context-doctor` / `dsh-plugin-trim` / `@goodandready/dsh-context-lens` / `dsh-file-mount`（诊断与挂载） | `doctor`（无 npm）/ `trim@0.5.12` / `lens@0.1.41` / `file-mount`（无 npm） | `NOASSERTION` / MIT（`prov=False`）/ MIT（`prov=False`）/ MIT | `trim` 仍停在 `>=0.2.2-rc.1 <0.3.0`；其余未在 0.3 装测 | 81★（无许可证）/ 小规模 / 26★ | **watch / reject（不作依赖）**：`context-doctor` 许可证不明、`trim` 不兼容 0.3、`lens` 无 provenance；`omd` 仅保留自身轻量 `context-audit.js` 维护者诊断 | EV-42 |
| REUSE-015 | `dsh-standards` / `dsh-plugin-guide` / `dsh-plugin-health` / `dsh-plugin-debugging`（插件工程工具链） | `standards@1.8.0` / `guide@0.6.7` / `health@3.4.0` / `debugging@0.9.0` | Apache-2.0 / Apache-2.0（`prov=True`）/ MIT（`prov=True`）/ MIT（`prov=True`） | `guide` `>=0.3.0-rc.4`；`standards` 独立 CLI 只读检查 | 3★ / 75★ / 8★ / 11★ | **adopt（仅开发/CI 可选只读静态参考，不进运行时依赖）**：`npx dsh-standards check/compat/readiness/skill/tool` 辅助自检；**显式声明为非官方社区工具，不构成官方认证或安全审计** | EV-44；[ADR-0007](decisions/ADR-0007-plugin-engineering-and-distribution.md) |

## 同类编排竞品与专业周边定位（2026-12-22 补全，S1甲）

| 项目 / 包 | 定位类别 | 关键事实（版本 / 许可 / 溯源） | 与 `omd` 的关系与边界 | 证据 |
|---|---|---|---|---|
| `amplifthq/oh-my-dsh` | 同类编排竞品 | `oh-my-dsh@0.1.7`，20★，MIT，`prov=True`，754 KB | 含 *Tower* 多 worker 冲突评审思路；**reference**（观察设计，不引入依赖） | EV-43 |
| `@jhcai11/oh-my-dsh` | 同类编排竞品 | `0.2.5`（`SeveNOlogy7/oh-my-dsh`），MIT，`prov=True`，856 KB，`>=0.2.1-rc.5 <0.5.0-0` | 采用双 patch（`presets/omd-runtime.patch.yml` + `omd-ui.patch.yml`）；**reference**（`ADR-0007` 借鉴其逻辑分层） | EV-43 |
| `@vanducng/oh-my-dsh` | 同类编排竞品 | `0.10.0`，MIT，`prov=True`，85 KB，TUI 路线 | 终端交互取向不同；**watch**（不重合核心目标） | EV-43 |
| `dsh-better-sidebar` | 专业侧栏 UI | `0.35.1`，MIT，`prov=True`，**23,123 KB**，`>=0.3.0-rc.1`，`manifestVersion: 1` | 体量极重的工作台侧栏；`omd` 严守编排覆盖层（`ADR-0005`），不与其竞争 | EV-42 |
| `dsh-vault` | 凭据保险库 | `1.10.77`（`Ox0400/dsh-vault`），16★，MIT，`prov=False`，1,624 KB，`^0.3.0-rc.3` | AES-256-GCM+TOTP 凭据管理；非 `omd` 职责（无 provenance，仅生态分工参照） | EV-41 |
| `dsh-mask` | PII 脱敏 | `0.2.40`，Apache-2.0，`prov=True`，1,817 KB，`>=0.3.0-rc.4 <0.4.0-0` | 承接 `dsh-security-pack -> dsh-mask` 脱敏管线；非 `omd` 职责 | EV-34 |
| `@goodandready/dsh-shadow-auditor` | 影子审计 | `0.2.47`，MIT，`prov=False`，432 KB | 无 provenance；与 `omd` 确定性 Evidence Contract 目标不同，仅列生态地图 | EV-41 |
| `@goodandready/dsh-plugin-notify` | 系统通知 | `0.4.15` | 纯桌面通知周边；`omd` 不自建通知系统 | EV-42 |

## 关键说明

- **数量不是质量**：目录/市场宣称数量从数千到数万不等，本地旧快照更已过时（EV-07/08/09）；本页不采用聚合计数做决策。
- **同名包风险**：`@kenz1117/dsh-engram` 与 unscoped `dsh-engram` 不是同一仓库/版本线；任何后续安装必须写精确 scoped 包名和版本。
- **dsh-context 的“官方推荐”**：来自其项目 README 自述（C 级），本轮未在官方渠道独立核实；不影响其作为技术候选，但不引用为官方认证。M2 深审后结论收紧为 `watch`：本机已装，但不作为默认推荐/依赖；其外联/缓存/凭据/worker 行为详见审计卡。
- **尚未安装/批准**：memento、engram、gungnir 均未安装到本机 `web` profile；本页不构成安装授权。

## 下一评估队列（2026-12-22 按 `P4甲–P6甲 + S1甲–S6丙` 重排；事件驱动，不主动追新装包）

1. **`ADR-0006` Layer 1 确定性 `prd.mjs`（Phase 2；最高优）**：ADR-0006 已按四轮独立 Critic 修订到 r5（含 N1–N5 修订）（strict PRD + `acceptanceCriteria[].check`、`prd_check` 三可选字段、按序重放 `validatePrdLedger`、Observation v1 以实际 Git 复核 + 文件哈希重算、自定 `omd.gate-report.v1`）；**不再称与 `dsh-doublecheck` “同构”**（仅参考其机器可读报告思路，未审源码）。Critic r5 PASS（EV-51）→ 用户二次签批 → **已实施** `6fbf353` → 代码复核首轮 REVISE C1–C4 → 修复 `7f8f30a` → **复核 PASS（EV-53）**；63 files / 656 tests；schema 6,367。
2. **DSH `0.3.0 stable` 发布预飞行 + `ADR-0007`（Phase 4，`S6丙`）**：`0.9.2` 拟硬切换至 `>=0.3.0-rc.4 <0.4.0-0` 与 Node `^24.22.3 || >=26.13.1`（禁锁 `<25`）；一旦 `0.3.0 stable` 发布即重跑 `preflight-host.mjs --e2e` 并复核 `ADR-0004` PTC 测量矩阵。
3. **`dsh-standards` 开发/CI 试跑（`REUSE-015`）**：在 Phase 4 分支执行只读 `npx dsh-standards check/compat/skill/tool`，记录误报/采纳情况（仅非官方辅助参考，不自动作为阻断门）。
4. **`dsh-memento`（`REUSE-002`，`P6甲` 暂缓）**：`S6丙` 后虽消除 `rc.3` 错位，但 `node <25` 硬冲突、3.80 MB 体积与 `ASI06`/加密边界仍未解；维持暂缓。
5. **`dsh-defend` / `dsh-security-pack`（`REUSE-010`，`P5甲` 暂缓）**：暂不对合并冻结仓/无 provenance 包做 `npm pack` 审计；仅在 `dsh-security-pack` 补齐 npm provenance 与稳定后重审。
6. **`dsh-context@0.99.0`（`REUSE-001`，维持 `watch`）**：与 `omd` HUD 完全解耦（`ADR-0005` 已 Accepted），无默认依赖；如用户未来自用，再另做网络/凭据与全局 System Prompt Prefix/Suffix 注入审查。
