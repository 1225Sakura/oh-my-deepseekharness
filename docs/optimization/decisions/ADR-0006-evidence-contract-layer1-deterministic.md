# ADR-0006：Evidence Contract Layer 1 — 确定性 `prd.mjs` 证据绑定与 fail-closed 台账

- **Status**：Proposed（2026-12-22 用户拍板 `P4甲` 批准立项；**2026-12-23 独立 Critic 复核：REVISE（8 阻断项）→ 待修订 ADR + 二次签批**；**零代码改动**）
- **Date**：2026-12-22
- **Owner**：lead（草案）/ 用户（终审批准）
- **Deciders**：用户
- **Supersedes / Superseded by**：—（将 [PROPOSAL-0001](../proposals/PROPOSAL-0001-evidence-contract-v0.md) / [PROPOSAL-0003 v3](../proposals/PROPOSAL-0003-evidence-contract-stage-c.md) 的 Layer 1 确定性路线落盘为可审 ADR 草案）

## Context

主仓 `1225Sakura/oh-my-deepseekharness@c2b1ded0` 的 `assets/skills/ralph/SKILL.zh.md` 已承诺较完整的证据契约（criterion `id/text/revision`、`criterionAmendments[]` 修订台账、独立 verifier 签字置 `architectVerified: true`、矛盾台账读取 fail-closed），但只读审计 `lib/state/tools/prd.mjs`（117 行，`EV-33`/`EV-39`）证实存在真实代码断层：

1. `amend()` 已具备 `criterionId`、`c.revision`、`prd.revision`、`authority`、`withCrossProcessFileLock` 跨进程锁与 `reconciliation.jsonl`；
2. **`check()` 仍只校验非空字符串 `evidence`**，不接收 `criterionIds`、`criteriaRevision`、`gitHead`、`branch`、`worktreeClean`、`command`、`exitCode` 或 `outputDigest`；
3. **无任何工具入口可置位 `architectVerified: true`**（与 `ralph/SKILL.zh.md` 承诺矛盾）；
4. **`status()` 的矛盾台账检测仅返回软 `warnings[]`**，`load()` 与 `check()` 均未 fail-closed。

同时，Stage B 离线评测（`EV-28`）中 B0 输掉的 **8/8 假放行**（过期 revision、脏 worktree、错误分支、未绑定 criterion、非独立执行）**100% 属确定性 OS/Git/退出码事实**；CCS 论文 *JudgeDeceiver* 与 Anthropic *Demystifying evals for AI agents*（`EV-31`）明确要求确定性 **Code-Based Grader** 必须前置并优于 LLM-as-a-Judge。

**本 ADR 非目标**：不在本次文档定盘中改写任何代码；不启动 Layer 2 LLM 试验（8M-token 纯提示词 Stage C 已由 `O4甲` 暂停）；**不宣称**已实现 OS/文件级防篡改（阻止 worker 直接编辑 `.omd/prd/*.json` 属宿主沙箱/权限域）。

## Drivers

- **零新默认工具**：`omd_prd_*` 维持 4 个工具（`prd_check` / `prd_uncheck` / `prd_status` / `prd_amend`），不新增注册工具数；
- **严格常驻预算**：工具 schema 净增 **≤ +1,500 字节**，总 `omd` 工具 schema 继续满足 `tests/lib/context-budget.test.js` 的 `OMD_TOOL_SCHEMA_BUDGET_CHARS = 6500` 门禁；技能目录净增 **0 字符**；
- **100% 向后兼容**：保留既有 `prd_check({ cwd, topic, storyId, evidence })` 调用及既有 PRD JSON 读取兼容；
- **确定性、免疫提示注入、零 LLM token 税**；
- **诚实安全边界**：明确工具级校验与文件级强制隔离的区别，不做虚假承诺。

## Evidence

| 证据 ID | 等级 | 支撑结论 | 局限 |
|---|---|---|---|
| EV-04 | A | DSH 原生 Ralph 无独立评估器（worker 自报完成） | 宿主仍在 rc 线，仅证明问题空间存在 |
| EV-13 | B | `dsh-gungnir` 展示了目标+环境证据+离线 `verify` 的 prior art 与误拦反例 | 锁 `0.1.2-rc.1`、无 provenance、占位测试、n=2，不采用为依赖 |
| EV-21～EV-23 | A/B | 模型自报进度不可靠、仅最终答案不足、评测应优先可运行环境检查 | 仅支撑问题重要性，不证明具体机制有效 |
| EV-28 | B | Stage B（40 例）：B0 32/40，C 40/40，**8/8 假放行全为确定性事实** | 合成规则级筛查，非真实任务验证 |
| EV-30 | A | OWASP Agentic Top 10 (2026)：`ASI01`/`ASI02`/`ASI06` 注入与越权坐标 | 威胁分类框架 |
| EV-31 | A/B | *JudgeDeceiver* 证明 LLM judge 在 `temp=0` 仍易被注入；Anthropic 要求 Code-Based Grader 前置 | 架构约束，须配合本地单测与回归 |
| EV-32 | A/B | `@deepseek-ai/dsh-sandbox-local`（`bwrap`/Landlock/Seatbelt/Win ACL；`runnerCommand` 必配 `runnerFailureSignatures`）与 `srt` | 若未来进 Layer 2，用作隔离底座 |
| EV-33 / EV-39 | B | 主仓 `c2b1ded0` 实码核实：`prd.mjs` 缺 `check()` 结构化绑定、`architectVerified` 写入口与 fail-closed 台账校验 | 仅只读审源码，未在本地跑 `npm test` |
| EV-38 | A/B | `promptfoo`（MIT/Node）+ `inspect-ai`（UK AISI/MIT）+ `evalstats`（PPI） | 仅作未来 Layer 2 复用评估候选 |
| EV-40 | B | `dsh-doublecheck@0.9.47`（Apache-2.0，provenance 有，63★，`manifestVersion: 1`）：会话日志回放驱动 4 阶段质量门（`remind`/`warn`/`block`）与 `gate-report.md`/`gate-report.json` 输出 | 面向单任务门禁，缺失多故事 `prd.json`/`ralph`/`criterionAmendments`/`architectVerified`；`engines.node >=24.9.0 <25` 阻断 Node 26+；未做源码深审与装测 |

## Gap Memo 与替代检查（charter §5 钥匙一）

| 替代方案 | 证据/来源 | 能否满足 | 放弃/选择理由 |
|---|---|---|---|
| DSH 原生 `ralph` / `goal` / `team_task_*` | `EV-04` | 否 | 原生 Ralph 无独立 verifier；任务板/目标状态不绑定 Git/命令/revision 证据 |
| 社区 `dsh-gungnir@0.2.1` | `EV-13` | 否 | peer 锁 `0.1.2-rc.1` 不兼容 0.3、无 provenance、测试为占位 |
| 社区 `dsh-doublecheck@0.9.47`（`S2甲` 补录） | `EV-40` | 部分（不满足多故事契约） | 重叠点在“确定性质量门 + 报告产出”，其 `engines.dsh >=0.3.0-rc.4` 在 `S6丙`（`0.9.2` 弃 `rc.3`）后不再构成版本错位；**但仍受 3 项硬差距制约**：① **`engines.node >=24.9.0 <25` 阻断 Node 26+**（与 `ADR-0007` 冲突）；② 仅做单任务会话级日志门禁，无多故事 `prd.json`/`ralph`/`criterionAmendments`/`architectVerified`；③ 未做源码审计与装测。**处置**：不引入为依赖，仅借鉴其机器可读 `gate-report.json` 摘要结构 |
| 纯文档 B0 收口（改写 `ralph/SKILL.zh.md`） | `EV-28`/`EV-39` | 部分（偏弱） | 虽可消除文档承诺偏差，但无法拦住 Stage B 全部 8/8 确定性假放行，也不提供 `architectVerified` 结构化写入 |
| **Layer 1 最小确定性 `prd.mjs` 扩展（本 ADR 推荐）** | `EV-28`/`EV-31`/`EV-33`/`EV-39` | 是（在诚实边界内） | 复用既有 `withCrossProcessFileLock`、`reconciliation.jsonl`、Git CLI 与 Node `crypto`，零新依赖、零 LLM token、0 新默认工具 |

**5 个真实使用场景（按 charter §5 底线）**：

1. **`prd_amend` 后用旧证据签收**：某条 criterion 被修订为 `r2` 后，worker 或verifier 携带 `r1` 的 `criteriaRevision` 调 `prd_check` → 确定性拒绝。
2. **验完之后工作树变脏或切错分支**：命令跑通后又改了未提交文件或切到其他分支 → `gitHead`/`branch`/`worktreeClean` 不匹配直接拒绝放行。
3. **多判据部分未绑定**：story 含 3 条 criterion，只提交了其中 2 条证据 → `criterionIds` 缺失覆盖立即拦截。
4. **独立 verifier 签字写 `architectVerified`**：全部 story `passes: true` 且无台账矛盾后，通过 `prd_check` 的结构化 `architectVerify: true` 写入并记入 `reconciliation.jsonl`（不再手改 JSON）。
5. **矛盾台账 fail-closed 拦截**：手工或历史遗留造成孤儿 amendment、原文仍 active 或重复修订时，`prd_check` 与严格校验立即拒签，不再仅在 `status()` 打印软警告。

## Options considered

| 选项 | 说明 | 优点 | 代价/风险 | 结论 |
|---|---|---|---|---|
| A 复用现有宿主/社区 | 仅用原生 Ralph 或等待 `dsh-gungnir` 升级 | 零自研 | 无法补齐 `prd.mjs` 缺口；`gungnir` 不兼容 0.3 | 否决 |
| B 纯文档 B0 收口 | 删除 `ralph/SKILL.zh.md` 对 `architectVerified`/fail-closed 的承诺 | 零代码改动 | 放弃确定性验证差异化，无法拦住 8 类假放行 | 备选（已被 `P4甲` 替代） |
| C **Layer 1 确定性 `prd.mjs` 扩展 + 离线采集器** | 复用既有 4 工具 + Git CLI + Node `crypto` + fail-closed `validatePrdLedger` | 零 LLM、免疫注入、补齐文档-代码断层、0 新工具 | 需控制 schema ≤ +1,500B；仍无 OS 级防 worker 直改文件 | **推荐（本 ADR）** |
| D 8M-token 纯提示词 Stage C（原 v2） | 花费最高 8M tokens 跑 n=1 纯提示词对比 | 可观察 LLM 行为 | 成本高、易被注入、n=1 不能直接授权写码 | 否决/暂停（`O4甲`） |

## Decision（拟议）

1. **0 新默认工具，向后兼容扩展 `prd_check`**：
   - 保持 `omd_prd_*` 工具数为 4；向 `prd_check` 增加可选结构化字段：`criterionIds`、`criteriaRevision`、`gitHead`、`branch`、`worktreeClean`、`command`、`exitCode`、`outputDigest`，以及可选 `architectVerify: boolean`（用于置位 `architectVerified: true`）。
   - 置位 `architectVerified: true` 前必须确定性确认：① story（及若为终审签收则目标范围内全部 story）已 `passes: true`；② `validatePrdLedger(prd)` 零矛盾；③ 在 `reconciliation.jsonl` 写入 `action: 'verify'` 审计记录。
   - 保留旧调用 `prd_check({ cwd, topic, storyId, evidence })` 向后兼容（缺省不传新字段时仍可通过旧单测，但若存在台账矛盾一律拒绝）。
2. **抽出 fail-closed 纯函数 `validatePrdLedger(prd)`**：
   - 统一覆盖四类矛盾：孤儿 `criterionId`、修订原文仍处于 active、同一原文被重复修订、缺少 `reason`/`evidence`。
   - `prd_check`（含 `architectVerify`）强制调用并 fail-closed 拒签；`prd_status` 复用同一纯函数输出（消除重复逻辑），可选 `strict` 模式供 CI/离线校验抛错。
3. **提供零 LLM 确定性离线证据采集辅助模块**：
   - 仅复用 Git CLI（`git rev-parse HEAD`、分支、`git status --porcelain`）与 Node 原生 `node:crypto`（输出摘要 SHA-256）及受信任只读命令退出码；
   - 作为独立 verifier 采集客观证据的输入源，严禁执行来自不可信 worker 输出/证据文本的命令（防 `ASI01`/`ASI02`）。
4. **明确并写死诚实安全边界**：
   - 本 ADR **不声称**阻止持有文件写工具的 worker 直接编辑 `.omd/prd/*.json`，也不声称实现工具级 caller 身份强制；防文件篡改归宿主沙箱/权限域（未来如需强制隔离须另立 ADR）。
5. **借鉴 `dsh-doublecheck` 输出同构 `gate-report.json` 机器可读摘要（`S2甲`，`EV-40`）**：
   - 在不新增默认注册工具的前提下，由 `prd_status`（严格校验输出）与离线确定性采集辅助模块产出同构的机器可读 JSON 摘要（`schemaVersion`、`topic`、`storyId`、`criteriaRevision`、`gitHead`、`branch`、`worktreeClean`、`verdict: pass|fail|blocked`、`violations[]`、`architectVerified`、`generatedAt`），方便 CI/PR 复核与外部脚本消费，零 LLM token 税。
6. **Layer 2 严格后置**：
   - 仅当 Layer 1 在主仓实跑后仍被真实任务证实存在无法代码化的语义缺口（`T3`），才重新提交精简版 Layer 2 提案，且必须先做复用 Gap Memo 对比 `promptfoo`（MIT/Node）vs `inspect-ai`（UK AISI/MIT）+ `evalstats`（`EV-38`）及 `@deepseek-ai/dsh-sandbox-local`（`EV-32`）。

## Consequences / Risks

- **正面**：消除 `ralph/SKILL.zh.md` 与 `prd.mjs` 的承诺断层；零 LLM 成本、免疫提示注入；拦截 Stage B 全部 8/8 确定性假放行模式。
- **风险与缓解**：
  - *schema 膨胀*：新增可选字段可能突破预算门。缓解：严格限制在 ≤ `+1,500B` 且 `tests/lib/context-budget.test.js` 全量 ≤ `6,500` 字符。
  - *误杀合法完成（如无害脏文件/未提交报告）*：缓解：在实现设计中显式允许指定忽略路径或明确报告脏工作树原因，配套误杀回归样例（对应 `VC-03`）。
  - *假防篡改认知偏差*：缓解：在工具描述、`ralph/SKILL.zh.md` 与 README 同步明示“工具校验 ≠ 文件权限隔离”。

## Acceptance & Verification

1. **向后兼容单测**：既有 `prd_check({ cwd, topic, storyId, evidence })` 与旧 PRD JSON 全部通过。
2. **Stage B 40 例等价确定性校验**：8 类确定性假放行（过期 revision、脏 worktree、错分支、未绑定 criterion 等）100% 拦截，合法完成 0 误杀，0 额外 LLM token。
3. **Fail-closed 负向单测与摘要契约**：孤儿 amendment、原文仍 active、重复修订、缺 reason/evidence 时 `prd_check` 与 `architectVerify` 必拒签；`reconciliation.jsonl` 留 `verify`/`check` 审计行；严格校验与离线采集器输出符合 `gate-report.json` 同构字段契约（`S2甲`）。
4. **常驻预算门**：新默认工具 **= 0**；`omd_prd_*` schema 净增 **≤ +1,500 字节**；总 `omd` 工具 schema **≤ 6,500 字符**；技能目录净增 **0 字符**。
5. **主仓回归**：独立分支上 `npm test` 全绿（同步更新 `ralph/SKILL.zh.md` / `SKILL.md` 描述）。

## Rollback

新参数全部可选且保留旧 `prd_check` 路径与既有 PRD 字段结构；若出现兼容回归，直接 `git revert` 对应提交即可回退，零数据迁移、零不可逆写入。

## Review trigger

独立 Critic 复核完成并提交主仓执行前；或主仓实施后真实任务出现确定性误杀 / 发现不可代码化的语义缺口（评估是否重启 Layer 2）；或 DSH 宿主引入原生工具级 caller 身份/文件只读授权机制时。

## Approval

- **External evidence review**：已引用 `EV-04`、`EV-13`、`EV-21`～`EV-23`、`EV-28`、`EV-30`～`EV-33`、`EV-38`、`EV-39`、`EV-40`（含反证、`dsh-doublecheck` 对比与诚实边界）。
- **Independent Critic**：**REVISE（2026-12-23）** — 8 阻断项，含 6,500 硬门仅余 415 chars（非 1,500B）、全可选字段仍 fail-open、Observation/`criteriaRevision` 未定义、`status()` warnings 兼容冲突、`architectVerify` 自签、gate-report 未定义、验收不可证伪。全文见 [Critic 审计卡](../audits/2026-12-23-adr0006-critic.md)（EV-47）。**待修订后再提交二次签批；未实施。**
- **Human approval**：用户 2026-12-22 拍板 **`P4甲 + S2甲`** 批准立项并补录 `dsh-doublecheck@0.9.47` Gap Memo 与 `gate-report.json` 摘要结构；**本轮零代码改动**，主仓运行时实现须待独立 Critic 复核与二次签批后执行。
