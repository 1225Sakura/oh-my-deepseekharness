# omd 全链路优化路线图（Roadmap · Phase 0 → Phase 4）

> 锚点：`1225Sakura/oh-my-deepseekharness@c2b1ded0`（`v0.9.1`，`master`）。生效：**2026-12-22**。
> 已定盘用户决策：**`D1=C / D2=H1 / D3=G1`**、`O1甲–O6甲`、`P1甲–P7甲`、**`S1甲–S5甲 + S6丙 + S7甲 + S8甲`**。
> 边界（`S8甲`）：**本文件仅为文档定盘产物，零仓库拉取、零运行时代码改动、零 `package.json` 修改**；所有工程实施均在主仓回迁后逐阶段开独立分支推进并二次签批高风险闸口。
>
> **执行状态（2026-12-30 最新）**：**Phase 0 已执行**（EV-46）；**Phase 2 已 Verified** —— 用户二次签批 → 实施 `6fbf353` → 代码复核 C1–C4 修复 `7f8f30a` → **复核 PASS**（EV-53）；`npm test` **63 files / 656 tests passed**，schema 6,085→6,367（净 +282）；见 [Phase 2 实施报告](audits/2026-12-23-phase2-adr0006-implementation.md) / [代码复核卡](audits/2026-12-23-phase2-adr0006-code-review.md) / EV-52。**Phase 1 已 Verified（2026-12-30；2026-12-23 自测通过，`npm test` 61 files / 616 tests，`hud-audit` 198/198，EV-54；Critic 两轮复核 PASS EV-56；真 Web UI 验收 PASS EV-57，见 [真 Web 验收记录](audits/2026-12-30-adr0005-live-web-acceptance.md)）；Phase 3 已启动 in-progress（2026-12-30：S10 拆至 lib/runcode-gate.js、U4 已关闭、28 天用量窗至 2027-01-27、路由审计初版；EV-58，未 Verified）；Phase 4 尚未实施**；ADR-0006 r5 已 Accepted/Implemented；X4=甲 接受 ADR-0003 的 Phase 3 范围（2026-12-30 已启动 in-progress，未 Verified）；X5=甲 SemVer 终裁 **0.10.0**（下文 `0.9.2` 是里程碑旧工作名）。最早的 Phase 0 记录见 [Phase 0 + HOST-004 审计卡](audits/2026-12-23-phase0-host004.md) / EV-46。

## 战略定位：4 条护城河 vs 5 项非目标

| 类别 | 条目 | 依据 |
|---|---|---|
| **4 条核心护城河（聚焦投入）** | ① 轻量多角色委派与档位治理（`omd_delegate` / c3 / `tierEffort` / `leaf-guard`） | `ADR-0002`、`EV-25` |
| | ② 多故事 PRD 确定性 Evidence Contract（`prd.mjs` + `architectVerify` + fail-closed 台账 + `gate-report.json` 摘要） | `ADR-0006`、`EV-28`/`EV-31`/`EV-40` |
| | ③ 5 阶段 Team + handoff + `/omd-cancel` 薄编排与收口 | `ADR-0002`、`EV-04`/`EV-26` |
| | ④ PTC（`run_code`）全链路适配与真实开销测量 | `ADR-0004`、`EV-35`/`EV-39`/`HOST-004` |
| **5 项明确非目标（不做/不扩建）** | ① 通用工作台与重型 HUD 仪表盘（已由 `ADR-0005` 砍掉 7 项卡与 `lib/projection/*`） | `ADR-0005`、`EV-39` |
| | ② 通用跨会话记忆系统（不扩建 `omd_memory_*`，暂缓 `dsh-memento@0.6.6`） | `P6甲`、`REUSE-002`、`EV-09`/`EV-37` |
| | ③ 通用安全扫描 / 凭据保险库 / PII 脱敏（留给 `dsh-security-pack` / `dsh-vault` / `dsh-mask` 专业生态） | `P5甲`、`REUSE-010`、`EV-34`/`EV-41` |
| | ④ 通用图 DAG 运行时 U4（已被 DSH 0.3 原生 `workflow` + `agent-team` 覆盖，正式关闭） | `S4甲`、`ADR-0003`、`EV-45` |
| | ⑤ 会话快照与 git 回滚（留给 `dsh-checkpoint-rewind` / `dsh-time-machine` 等专业生态） | `REUSE-013`、`EV-41` |

## 阶段依赖 DAG

```mermaid
flowchart LR
    P0["Phase 0: 止血、测量纠偏与 PTC 探针 (P1甲 + S5甲)"]
    P1["Phase 1: HUD 编排覆盖层减法 (ADR-0005 / P2甲+P3甲)"]
    P2["Phase 2: Evidence Contract Layer 1 (ADR-0006 / P4甲+S2甲)"]
    P3["Phase 3: 资产盘点、U4 关闭与 S10 拆分 (S4甲 + P5甲)"]
    P4["Phase 4: 插件工程化、0.9.2 硬切换与发版 (ADR-0007 / S3甲+S6丙)"]
    P0 --> P1
    P0 --> P2
    P0 --> P3
    P1 --> P4
    P2 --> P4
    P3 --> P4
```

*注：Phase 0 完成后，Phase 1 / 2 / 3 在文件面基本正交，可按独立分支串行或小步并行推进；Phase 4（`0.9.2` 升级、双 patch 与正式发版）必须等前三者收口并通过统一预飞与二次签批。*

## Phase 0 → Phase 4 详细执行表

| 阶段 | 核心目标 | 主要文件 / 符号 | 关联决策 / ID | 本阶段非目标 | Go / No-Go 验收门 | 验证命令（回迁主仓后） | 回滚方案 |
|---|---|---|---|---|---|---|---|
| **Phase 0**<br>止血、测量纠偏与 PTC 基线<br>（`P1甲 + S5甲`） | ① 回迁 24 份优化文档至 `docs/optimization/`；② 修正 `docs/host-compat.md` §6 旧计数 `32/33` 与默认关 `omd_context_audit` 验装指引；③ 修复 `lib/context-audit.js:103` 中文 token 低估（`'x'.repeat()`）并补传 `exec?.agent` + 保留 `ctx.systemPrompt.assemble({ agent })` 全段；④ `lib/hud-route.js:34` 删除重复 `isSafeWorkspaceCwd()` 复用 `lib/cwd-guard.js`；⑤ 精简 `lib/protocol.js`（5,015/5,120 B → ≤4,600 B，释放 ≥500 B 余量）；⑥ `tests/lib/context-budget.test.js` 补 `agentskills.io` 剩余断言；⑦ 执行 **5 项 PTC（`run_code`）全链路验证矩阵** | `docs/optimization/*`、`docs/host-compat.md`、`lib/context-audit.js`、`lib/hud-route.js`、`lib/cwd-guard.js`、`lib/protocol.js`、`tests/lib/context-budget.test.js` | `ADR-0004`、`DRIFT-007`、`HOST-004`、`EV-17`/`EV-39` | 不改默认工具面、不改 HUD 卡片、不改 `prd.mjs`、不改 `package.json` | 预算测试全绿且 `protocol.js` ≤4,600 B；产出 **PTC vs Standard 实测对照报告** 与 **5 项 `HOST-004` 结果** | `npm test`；PTC `web` profile 实测对照 | 独立分支按文件 `git revert`，零状态迁移 |
| **Phase 1**<br>HUD 编排覆盖层减法<br>（`P2甲 + P3甲`） | **已 Verified（2026-12-30；Critic 两轮复核 PASS EV-56；真 Web UI 验收 PASS EV-57）**：保留 6 项编排卡、MCP wire 与 `hudRoute: false`；移除 7 项宿主重复仪表盘与 `lib/projection/*`（`omdActivity`，16.7 KB） | `lib/client.js`、`lib/hud.js`、`lib/hud-route.js`、`lib/projection/{activity,register,schema,definition}.js`、`lib/state/tools/hud.mjs`、`tests/lib/hud*.test.js`、`client-bundle.test.js`、`hud-preview-script.test.js` | `ADR-0005`（Verified）、`HUD-001` | 不引入 `dsh-context` 为依赖；不触碰编排核心与 PRD | `lib/client.js` 128,537→82,196 B（−36.1%）；`hud-audit` **198/198 clean**；`npm test` **61 files / 616 tests passed**；preview mirror 已验；**真 Web UI 验收 PASS（EV-57；验收后已恢复默认聚焦）** | `npm test`（61/616）+ `hud-audit`（198/198）+ preview mirror + 真 Web UI 验收（focused/full/minimal、路由、MCP，EV-57） | `git revert` 提交（无持久数据 schema 迁移） |
| **Phase 2**<br>Evidence Contract Layer 1<br>（`P4甲 + S2甲`） | **已 Verified（2026-12-23；Critic r5 PASS → 用户二次签批 → 实施 `6fbf353` → C1–C4 修复 `7f8f30a` → 复核 PASS EV-53）**：strict PRD（`evidenceContract.version:1`、`acceptanceCriteria[].check`）；`prd_check` 3 个可选字段 + `prd_status.strict`；`validatePrdLedger` 按序重放；Observation v1 + 实际 Git 复核 + file 哈希重算；自定 `omd.gate-report.v1`；同步 ralph 技能 | `lib/state/tools/prd.mjs`、Git helper（复用 `probeGit`）、`assets/skills/ralph/SKILL.{zh,}.md`、PRD 负向与兼容单测 | `ADR-0006`（Verified r5；`6fbf353` + `7f8f30a`）、`IDEA-001`、`EV-28`/`EV-31`/`EV-47`/`EV-48`/`EV-49`/`EV-50`/`EV-51`/`EV-52`/`EV-53` | **0 新默认工具**；不启动 8M-token Stage C；不声称 OS 级防 worker 直改文件；不声称 H-14/H-15/8-of-8/40 例等价 | **已通过**：Critic r5 PASS + 2026-12-23 二次签批；`omd_prd_*` 仍 4 个；schema 实测 **6,085→6,367**（净 +282 ≤415，余 133；含 description）；技能目录净增 0；strict 缺字段不 pass；legacy 只 blocked；S1–S31（含 S30b）+ C1–C4 回归；`npm test` 63 files / 656 tests passed | `npm test` + schema 预算门 + S1–S31（含 S30b） 回归 + 静态 0-LLM 断言 | 新参数全可选，`evidenceContract` 只用于新 PRD；`git revert`，零迁移 |
| **Phase 3**<br>资产瘦身治理、U4 关闭与 S10 拆分<br>（`S4甲 + P5甲`） | **in-progress（2026-12-30 启动；未 Verified）**。① **S10 已拆出** 至 `lib/runcode-gate.js`（独立质量门，defend 组合并保留旧导出；`STRUCT-002`），保持 3 缝默认关工具面；② **已起算 ≥28 天只读盘点**（50 技能/33 角色；`startedAt=2026-12-30T03:50:54.769Z`，`dueAt=2027-01-27T03:50:54.769Z`），并完成 `lib/keywords.js` **实际 9 条**路由（含 `wiki`，旧“8 条”为文档漂移）vs 原生 `modelInvocable` 双通道审计初版；③ **U4 已正式关闭为 `Rejected / Superseded`**（`.omd/plans/upgrade-tracking.md`；宿主原生 `workflow` + `agent-team` 覆盖）；④ 生态维持 `P5甲`/`P6甲`，未追新装包 | `lib/runcode-gate.js`、`lib/defend.js`、`scripts/phase3-usage-inventory.mjs`、`scripts/audit-keyword-routes.mjs`、`scripts/lib/session-archive.mjs`、`.omd/plans/upgrade-tracking.md`、`docs/optimization/audits/2026-12-30-phase3-start-report.md` | `ADR-0003`（in-progress）、`STRUCT-002`/`STRUCT-003`、`EV-45`/`EV-58` | **未经 ≥4 周使用证据与独立 ADR，不直接删除或改名任何技能/角色**；不改默认路由；未启动 `dsh-defend` / `dsh-security-pack` `npm pack` 审计 | **目前通过**：S10 独立模块行为/结构回归 8 条 + 旧 defend 17 条；全量 `npm test` **64 files / 637 tests passed**；U4 跟踪表已关闭；**仍未达**：28 天窗到期出最终频次（至 2027-01-27）、S10 独立复核、路由/状态语义决策 | `npm test` + `node scripts/audit-dimension-closure.mjs` + `node scripts/audit-keyword-routes.mjs` + `node scripts/phase3-usage-inventory.mjs`（到期） | S10 拆分可 `git revert`；脚本/报告为纯增量；不删技能/角色或既有 graph 资产 |
| **Phase 4**<br>插件工程化、`0.9.2` 硬切换与发版<br>（`ADR-0007 / S3甲 + S6丙`） | ① **`S6丙` 基线硬切换**：`0.9.2` 放弃 `0.2.2` 与 `0.3.0-rc.3` → `engines.dsh >=0.3.0-rc.4 <0.4.0-0`、`devDeps` 钉 `0.3.0-rc.4`、`engines.node ^24.22.3 \|\| >=26.13.1`（**禁锁 `<25`**）；② 补齐 `dsh.manifestVersion: 1`、诚实 `capabilities[]`（无虚报 `network:egress`）、`labels[]`、`compatibility.dshReleases`；③ 拆为双 patch 逻辑分层（`presets/omd-runtime.patch.yml` + `presets/omd-ui.patch.yml`，仍单包单 bundle）；④ CI 可选接入只读 `npx dsh-standards check/compat/skill/tool`（非官方参考）；⑤ 建立 GitHub Actions + **npm Trusted Publishing（OIDC SLSA provenance）** 流水线，发版修复 `0.8.1` 滞后；⑥ 发版前二次确认 `0.9.2` vs `0.10.0` SemVer | `package.json`、`cordis.patch.yml` → `presets/omd-{runtime,ui}.patch.yml`、`.github/workflows/*`、`README.md`、`CHANGELOG.md`、`docs/host-compat.md` | `ADR-0007`（Proposed）、`HOST-003`（重开）、`REUSE-015`、`EV-15`/`EV-43`/`EV-44` | 不拆多 npm 包（遵守 `ADR-0004`）；不把 `dsh-standards` 当官方认证；未经二次签批绝不执行 `npm publish` | `preflight-host --version 0.3.0-rc.4 --e2e` 全绿；`npm pack --dry-run` 干净；清单权限逐项核对无虚报；OIDC provenance dry-run 通过；用户发版签批 | `npm test` + `node scripts/preflight-host.mjs --version 0.3.0-rc.4 --e2e` + `npm pack --dry-run` + 可选 `npx dsh-standards check/compat/skill/tool` | `git revert`；旧线用户可钉 `0.9.1`/`0.8.1`；发版异常走 dist-tag 回退（不擅自 unpublish） |

## 主仓回迁与核验清单（执行前）

1. 将 `C:\Users\Administrator\Desktop\optimization\` 全部 **24 份 Markdown** 同步至 `1225Sakura/oh-my-deepseekharness/docs/optimization/`（注意 `audits/2026-12-21-memento-isolation.md` 远端与本地存在 2 字节 CRLF/LF 差异，按仓内 `.gitattributes`/LF 统一即可）。
2. 在主仓运行 **`npm test`**，确认 `tests/docs/*.test.js` 等全量门禁通过。
3. 核对全部跨仓相对链接（`../host-compat.md`、`../../README.md`、`../../../assets/skills/hud/SKILL.zh.md` 等）在 `docs/optimization/` 下全部可达。
4. 仅在完成上述文档回迁后，再按 Phase 0 → Phase 4 分支逐一提审与合并；`Phase 2` 额外卡独立 Critic 门，`Phase 4` 额外卡 SemVer 确认与正式发版审批门。

*相关总览：[README.md](README.md) · [registry.md](registry.md) · [ADR-0003](decisions/ADR-0003-capability-consolidation-and-bundling.md) · [ADR-0004](decisions/ADR-0004-default-surface-measurement-and-packaging.md) · [ADR-0005](decisions/ADR-0005-hud-orchestration-overlay-implementation.md) · [ADR-0006](decisions/ADR-0006-evidence-contract-layer1-deterministic.md) · [ADR-0007](decisions/ADR-0007-plugin-engineering-and-distribution.md)。*
