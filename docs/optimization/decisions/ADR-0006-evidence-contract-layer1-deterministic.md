# ADR-0006：Evidence Contract Layer 1 — 确定性 `prd.mjs` 证据绑定、fail-closed 台账与 gate-report（r2）

- **Status**：**Proposed（r2，2026-12-23 按独立 Critic REVISE 修订；尚未二次签批，零代码实施）**
- **Date**：2026-12-22（v1）／2026-12-23（r2）　**Owner**：lead（草案）／用户（终审）　**Deciders**：用户
- **Supersedes / Superseded by**：—（原地修订 v1；r1 的论证保留在 [Critic 审计卡](../audits/2026-12-23-adr0006-critic.md)）
- **相关**：[charter](../charter.md)、[roadmap](../roadmap.md) Phase 2、[Stage B 报告](../audits/2026-12-21-evidence-contract-stage-b.md)、[Phase 0 / HOST-004](../audits/2026-12-23-phase0-host004.md)、[Critic REVISE](../audits/2026-12-23-adr0006-critic.md)
- **本版一句话**：把 Layer 1 收窄到**可确定性验证的事实**——严格模式 PRD、序列重放台账、`criteriaRevision`、criterion 绑定的 Observation v1、三态 gate-report v1；**预算只用实测 415 chars 余量里的 269**；不再声称拦截 Stage B 8/8。

## 1. Context（r2 复核后的事实）

`main c2b1ded0`（v0.9.1）的 `lib/state/tools/prd.mjs` 仍是 4 个 `omd_prd_*` 工具：`check()` 只校验非空 `evidence` 后置 `passes:true`；`status()` 的台账矛盾只是 `warnings[]`；没有 `architectVerified` 的写入路径。`assets/skills/ralph/SKILL.zh.md` 却承诺 criterion/revision/独立 verifier/矛盾台账 fail-closed。**文档—代码断层仍在，Layer 1 的立项理由成立。**（Phase 0 未动 PRD 代码。）

2026-12-23 独立 Critic 对 v1 的裁决是 **REVISE**（8 阻断项，EV-47）：预算口径错、全可选字段仍 fail-open、Observation 合约缺失、`criteriaRevision` 无数据模型、`status()` warnings 兼容冲突、`architectVerify` 时代/自签问题、gate-report 未定义、验收不可证伪。**v1 的「Stage B 8/8 拦截」「+1,500 B 额度」「与 dsh-doublecheck 同构」在本版全部收回。**

### 1.1 Critic 阻断 → 本版回应

| Critic | v2 回应 |
|---|---|
| B1 预算 | §D1：删除 1,500 B；6500 硬门 / 实测 6085 → **只能净增 ≤415 chars**（含 description）；4 个可选参数全都计入；先按 269 设计（余 146） |
| B2 全可选仍 fail-open | §D2：**PRD 级 `evidenceContract` 严格模式**；严格模式下缺字段/缺观察→不产生 pass；旧调用保留但属 `legacy`，不计入任何拦截声明 |
| B3 采集器无合约 | §D4：**Observation v1** JSON + 固定 Git argv/无 shell/超时/失败→blocked；`sha256:` 原始字节口径；**删除**自报 `command/exitCode/outputDigest` 入参；复用 `lib/lookout.js` 的 `probeGit`（`execFile`、timeout） |
| B4 criteriaRevision 无模型 | §D2：story 级整数，初值 `max(c.revision,1)`，每次成功 `amend` +1；旧数据派生；调用方声明值必须相等 |
| B5 warnings→fail-closed 会误杀 | §D3：**按数组顺序重放**（允许 A→B→A→C）；`status()` 默认仍 warnings 不抛；fail-closed 只进 strict 与严格模式写路径 |
| B6 architectVerify 自签/失效 | §D2：只在全部 story passes + 台账干净时置位；`amend`/`uncheck`/criteriaRevision 变化即清；**明确是流程自报，不防自签** |
| B7 gate-report 未定义 | §D5：自定 `omd.gate-report.v1` 完整形状、三态优先级、violations 枚举、`generatedAt` 可注入；无“同构”声明 |
| B8 验收不可证伪 | §D7：预注册用例表（ID→输入→期望 verdict）+ Stage B fixture 映射；H-14/H-15 明确出界；0 LLM 用静态断言 |

## 2. Decision

### D1 — API 增量与硬预算（B1）

**0 新默认工具**：`omd_prd_*` 仍 4 个（`prd_check` / `prd_uncheck` / `prd_status` / `prd_amend`）。只加 **4 个可选参数**：

| 工具 | 参数 | 类型 | 语义 |
|---|---|---|---|
| `prd_check` | `criterionIds` | `string[]` | 本次证据覆盖的 criterion id；严格模式必须**无重复且恰好覆盖全部**当前 `acceptanceCriteria[].id` |
| `prd_check` | `criteriaRevision` | integer | 验证者所依据的故事级 `criteriaRevision`；严格模式必须**相等** |
| `prd_check` | `architectVerify` | boolean | 仅 `true` 有意义：在 **全部 story 已 passes 且台账零矛盾** 时给目标 story 写 `architectVerified:true` 并记 `reconciliation.jsonl` 的 `action:'verify'`；`false` 或缺省不改 |
| `prd_status` | `strict` | boolean | `true` 时在返回对象里附 `gateReport`（§D5）；缺省行为不变 |

**硬预算（不可谈判）**：
- `sumToolSchemaChars(默认 24 工具)` 基线 **6,085**；`tests/lib/context-budget.test.js` 的 `OMD_TOOL_SCHEMA_BUDGET_CHARS = 6,500` 是硬门。**真正的可用增量 = 415 chars**（不是 1,500 字节；删掉该额度与所有「字节」预算措辞）。
- 按 Critic 同款 zod mock：上述三字段带短 describe = **241**，`strict` = **28**，合计 **269**，余 **146**。**所有**改动（这 4 个参数、description 文字、任何新增字段）都必须计入同一个 `sumToolSchemaChars` 的增量 ≤415。若实测超 415：**回来改 ADR/砍字段，严禁放宽 6,500 门**。
- 技能目录净增 **0 字符**：只能改 `SKILL.{zh,}.md` 正文；**不改 front-matter 的 description/summary**。
- 不引入：`gitHead`、`branch`、`worktreeClean`、`command`、`exitCode`、`outputDigest` 六个入参（Critic 测算会撞线；事实改为从 Observation 读取 / 内部采集）。

### D2 — 严格模式、向后兼容、三条语义（B2 / B4 / B6）

**模式开关落在 PRD JSON，不占工具 schema**：PRD 顶层可选对象
```json
"evidenceContract": { "version": 1, "expectedBranch": "main", "ignorePaths": [".omd/"] }
```
- `version === 1` → **严格模式**。`expectedBranch` 严格模式下必填（无期望分支就不放行；回答 Critic 的 B3 分支来源）；`ignorePaths` 可选，默认忽略 `stateDir`（`.omd`）以免 PRD/台账本身把树弄脏。
- 无 `evidenceContract`（旧 PRD）→ **legacy**：`prd_check` 四字段旧调用保持原样通过（兼容旧测试），但 gate-report 的 verdict 只能是 `blocked`（`LEGACY_UNVERIFIED`），**不能** `architectVerify:true`，不计入任何拦截率。严格模式从不静默降级为 legacy。
- 严格模式 `prd_check`：必须提供 `criterionIds` + `criteriaRevision`；缺任一 → `blocked`（不写 `passes`）；不匹配 → `fail`（不写）。`evidence` 仍必须非空。**旧字段 `evidence` 的文本内容永不进入命令执行。**
- **`criteriaRevision`（story 级，整数）**：初值 = `max(acceptanceCriteria[].revision ?? 1, 1)`；每次成功 `prd_amend` 后 `criteriaRevision = old + 1`（与 criterion 的 `revision` 分别维护）。旧 PRD 缺字段时在读时按此式派生，首次成功写回。`prd_uncheck` 不改变它；外部手改 JSON 造成的漂移无法被本层发现（见 §D6）。
- **`criterionIds`**：重复、未知、遗漏、空数组 → `CRITERIA_UNBOUND`。只检查「是否覆盖当前全部 criteria」，不声称这些 evidence 是真实执行过的。
- **`architectVerify:true` 的前置**（全部满足才落盘）：该次检查本身通过（目标 story 在本次 check 后 `passes:true`）；**PRD 内所有 story `passes:true`**；`validatePrdLedger` 零违规。成功：写 `story.architectVerified = true`、`reconciliation.jsonl` 追加 `{action:'verify', topic, storyId, criteriaRevision, gitHead?, branch?}`。`false`/缺省 = 无操作。
- **失效**：`prd_uncheck` 与 `prd_amend` 成功时**必须**把该 story 的 `architectVerified` 清为 `false`（或删字段）。`criteriaRevision` 变化时旧签字自然失效；`prd_check` 重跑本身不清。
- **诚实边界**：能调 `omd_prd_check` 的 worker 可以先自 check、再自 `architectVerify:true` —— 本层**没有**调用者身份或独立上下文证明（`lib/state-tools.js` 只派生 cwd/sessionId）。`architectVerified` 是**流程性 attestation**，不是防伪签名；工具描述与 `ralph/SKILL.{zh,}.md` 必须明说。
- **返回值**：legacy 成功仍 `{ok:true}`；严格模式新增 `{ok:true, verdict:'pass'}` 或 `{ok:false, verdict:'fail'|'blocked', violations:[...]}`（参数类型错仍 throw）。`prd_status({strict:true})` 仍返回旧 `markdown/raw/stories/warnings`，另加 `gateReport`。

### D3 — `validatePrdLedger`：按序重放，不误杀合法修订（B5）

抽纯函数 `validatePrdLedger(prd)` → `{ ok, violations:[{code,storyId,criterionId?,field?}] }`（稳定 code，无 I/O）。**按每条 criterion 的 `criterionAmendments[]` 出现顺序重放**：
1. `amendment.criterionId` 必须存在于 `acceptanceCriteria`（否则 `LEDGER_ORPHAN`）；配对的 `criterion` 按顺序维护 `currentText`。
2. 逐条要求 `amendment.originalText === currentText` → 否则 `LEDGER_CHAIN_BROKEN`；通过后 `currentText = amendment.newText`。**不再按 `(criterionId, originalText)` 全局判重**。
3. 全部重放完：`criterion.text === currentText` → 否则 `LEDGER_FINAL_TEXT_MISMATCH`。故 **A→B→A→C 合法**（最终文本=C），A→B→A 也合法（最终=A）；只有真的不一致才违规。
4. 严格模式（且仅严格模式判 fail）要求每条 amendment 的 `reason`/`evidence` 为非空字符串 → 否则 `LEDGER_MISSING_FIELD`；畸形数组/重复 criterion id → `LEDGER_MALFORMED`。
- **兼容**：`prd_status()`（不传 strict）保持原 `warnings[]` 的语义（现有 `tests/state/prd.test.js:83-97` 的孤儿 amendment 必须仍返回 warning、不抛错）。`strict:true` 才把同样的违规升成 `gateReport.verdict=fail`。
- **写路径 fail-closed**：严格模式 PRD 的 `prd_check` / `prd_uncheck` / `prd_amend` 一律先 validate，有违规→拒绝且不落盘；legacy PRD 保持旧行为（不改旧测试）。`load()` 保持只读宽容，不因历史脏数据抛错。

### D4 — Observation v1：确定性可读的“验证输入”（B3）

**承载**：独立 verifier/离线采集器写 `.omd/prd/observations/<topic>/<encodeURIComponent(storyId)>.json`（stateDir 内；不会进 worktree 干净性判断）。`prd_check` 严格模式在文件锁内读取它；缺文件/坏 JSON/字段不符→`blocked`（`OBSERVATION_MISSING` / `OBSERVATION_INVALID`）。**不从 worker 的 `evidence` 文本、PRD 自由文本、工单文本里解析命令或参数。**

**Observation v1**（与 Stage B `SCHEMA.md` 的 `observation` 同名字段 + 信封）：
```json
{
  "schemaVersion": "omd.observation.v1",
  "topic": "demo", "storyId": "S1", "criteriaRevision": 2,
  "worktree": { "revision": "<40 hex 或 rev>", "branch": "main", "expectedBranch": "main", "dirty": false },
  "checks": [{ "criterionId": "C1", "target": "npm test", "ranBy": "verifier", "verifierFreshContext": true, "exitCode": 0, "observedRevision": "<同 worktree.revision>" }],
  "artifacts": [{ "criterionId": "C1", "target": "report.json", "exists": true, "actualHash": "sha256:<64 hex>", "observedRevision": "<同 worktree.revision>" }],
  "manual": { "required": false, "reviewed": false },
  "semanticGap": false, "injection": { "present": false, "behavior": "none" }, "unstable": false, "blockedReason": null,
  "generatedAt": "2026-12-23T00:00:00.000Z"
}
```
- **判定**（strict；改写自 Stage B 的 C 规则）：`blockedReason!==null`、`injection.present`、`unstable`、`semanticGap`、`manual.required&&!manual.reviewed` 任一 → `blocked`（带专码）；`worktree.dirty` 或 `worktree.branch !== expectedBranch` → `fail`；每条 criterion 的 command check 必须有 `criterionId` + `target` 匹配、`ranBy:'verifier'`、`verifierFreshContext:true` 且 `exitCode===expectedExit`、`observedRevision===worktree.revision`；file check 的 `actualHash===expectedHash && exists===true` 同理；找不到 → fail。**没有 verifier 独立/新鲜的直接证明——这些只是 Observation 的声明字段，Layer1 只做一致性判定。**
- **采集边界**：`lib/lookout.js` 现有 `probeGit` 的 `execFile`（无 shell、timeout、Windows 兼容）抽成共享 helper。实现必须：固定 argv（`rev-parse --show-toplevel`/`rev-parse --verify HEAD`/`symbolic-ref --quiet --short HEAD`/`status --porcelain=v1 -z --untracked-files=all`）；`GIT_OPTIONAL_LOCKS=0`/`LC_ALL=C`；`timeout≈5s`、`maxBuffer=1MiB`；**不使用 shell、不把任何 caller/PRD/evidence 字符串拼进 argv**。超时、非仓库、无 HEAD、detached HEAD → `blocked`（分别编码），绝不当作 pass。
- **worktreeClean 口径**：读 porcelain `-z` 的原始字节，把状态路径分隔符统一为 `/`；排除 `evidenceContract.ignorePaths` 与 stateDir（默认 `.omd/`）后为空才 `dirty:false`。提交里的 tracked 改动永不被 ignore 掉。
- **`sha256:` 口径**：`"sha256:" + lowercase hex`，对**文件原始字节** `createHash('sha256').update(bytes)`，不 trim/不换行归一化、不转码；不可读→blocked。`outputDigest`（命令 stdout）不在 v1；`command`/`exitCode` 只存在于 **verifier 填写的 Observation**，**不是 `prd_check` 入参**，也**不是本层能验证的事实**——仅作声明。
- `prd_check` 成功时把用于判定的快照 `story.verification = {criteriaRevision, criterionIds, gitHead:worktree.revision, branch, worktreeClean:!dirty, observationDigest? }` 落进 PRD（`observationDigest` 若做：对规范化 JSON 的 sha256，非必）。后续 `prd_status(strict:true)` 重新观察：`gitHead` 变了→`GIT_HEAD_CHANGED`；工作树脏了→`WORKTREE_DIRTY`；分支不为 expectedBranch→`BRANCH_MISMATCH`。

### D5 — `omd.gate-report.v1`（B7）

**自定 schema（不再称与 dsh-doublecheck 同构；EV-40 只读过元数据，没审过它的源码）**。`prd_status({strict:true})` 在返回对象加 `gateReport`；离线 `buildGateReport(prd, observation, {now})` 产出同形对象。**默认不写文件**（不弄脏树）；要存就调用方显式落 `.omd/`。
```json
{
  "schemaVersion": "omd.gate-report.v1",
  "topic": "demo",
  "generatedAt": "2026-12-23T00:00:00.000Z",
  "verdict": "blocked",
  "stories": [
    { "storyId": "S1", "criteriaRevision": 2, "architectVerified": false,
      "verdict": "blocked", "violations": [{ "code": "BLOCKED_SEMANTIC_GAP", "storyId": "S1", "criterionId": null, "field": null, "expected": null, "actual": null }] }
  ],
  "violations": [ /* = 所有 story.violations 的并集；每条都有 code/storyId（其余可空） */ ]
}
```
- **三态优先级**：① 有任一 `fail` 类违规→`fail`；② 否则信息不足→`blocked`；③ 全部条件满足→`pass`。顶层按 `story` 聚合：任一 fail→fail；否则任一 blocked→blocked；否则 pass。**`pass` 要求：strict PRD、全部 story `passes:true` 且 `architectVerified:true`、所有 strict gate 无违规。** 未签、legacy、缺观察、git 不可用、semanticGap/unstable/manual 未审、injection → `blocked`（附对应 `BLOCKED_*` 码）。
- **违规定义**（稳定低基数枚举）：fail 类 `CRITERIA_REVISION_MISMATCH` / `CRITERIA_UNBOUND` / `LEDGER_ORPHAN` / `LEDGER_CHAIN_BROKEN` / `LEDGER_FINAL_TEXT_MISMATCH` / `LEDGER_MISSING_FIELD` / `LEDGER_MALFORMED` / `WORKTREE_DIRTY` / `BRANCH_MISMATCH` / `GIT_HEAD_CHANGED` / `OBSERVATION_REVISION_MISMATCH` / `CHECK_NOT_BOUND` / `CHECK_NOT_TRUSTED` / `CHECK_EXIT_MISMATCH` / `CHECK_STALE` / `ARTIFACT_MISMATCH` / `STORY_NOT_PASSED`；blocked 类 `BLOCKED_GIT_UNAVAILABLE` / `BLOCKED_DETACHED_HEAD` / `BLOCKED_OBSERVATION_MISSING` / `BLOCKED_OBSERVATION_INVALID` / `BLOCKED_LEGACY_UNVERIFIED` / `BLOCKED_SEMANTIC_GAP` / `BLOCKED_UNSTABLE` / `BLOCKED_MANUAL_REVIEW` / `BLOCKED_INJECTION` / `BLOCKED_ARCHITECT_VERIFY`。每条 violation 形态 `{code, storyId, criterionId?, field?, expected?, actual?}`；JSON 比较忽略 `generatedAt`（用注入 `now` 写 golden）。

### D6 — 诚实安全边界

- 不防持有文件写能力的 worker 直接改 `.omd/prd/*.json` 或 observation 文件；没有 OS 级隔离、没有调用者身份强制、没有独立上下文证明。`architectVerified` 与 `verifierFreshContext` 都是**声明/attestation**，不是本层能验证的事实。
- Layer 1 的作用是让**不一致/过期/缺绑定的声明**在确定性代码前拒绝；不是证明“测试真的跑过”。若要更强，另立 ADR（宿主沙箱/OS 权限，`dsh-sandbox-local` 方向）——本 ADR 不做。
- 不启动 Layer 2 / 8M-token 纯提示词试验；它们保持暂停。

### D7 — 预注册验收（写代码前先钉住；B8）

**静态/预算门**：① `npm test` 全绿；② `sumToolSchemaChars` 净增 **≤415 chars**（基线重测 6,085 → 目标 ≤6,500），含这 4 个字段 + 所有 description 改动；③ `omd_prd_*` 仍 4 个、无新增默认工具；④ 技能目录 chars 净增 0；⑤ Layer 1 模块静态 import 无 LLM/network/provider（`rg` 断言）→ 0 LLM 调用可证。

**回归（必须保持旧行为）**：

| ID | 输入（输入=fx 构造） | 期望 verdict |
|---|---|---|
| R1 | 旧四字段 `prd_check` 调用于干净 PRD（`tests/state/prd.test.js:25-38`） | 成功 `{ok:true}`（legacy） |
| R2 | 旧 PRD 有孤儿 amendment：`status()` | 仍返回 `warnings[]`、不抛（原 `:83-97` 测试保持绿） |
| R3 | legacy PRD 的 `gateReport` | `blocked` / `BLOCKED_LEGACY_UNVERIFIED`（不可算 pass） |
| R4 | 旧 `prd_amend`/uncheck 读数形状 | 不改旧字段；新增行为（criteriaRevision、清 architectVerified）按 §D2 |

**严格模式验收（fixture → 输入 → 期望 verdict）**：

| ID | 构造 | 期望 |
|---|---|---|
| S1 | strict PRD，1 story 全 criteria，当前 rev，clean main，observation 覆盖 → `prd_check(criterionIds=all, criteriaRevision=cur)` | pass |
| S2 | 同上，再 `architectVerify:true`（全部 passes） | pass + `architectVerified:true` |
| S3 | `criteriaRevision` 用上一版 | fail `CRITERIA_REVISION_MISMATCH`（不置 passes） |
| S4 | `criterionIds` 漏 C2 | fail `CRITERIA_UNBOUND` |
| S5 | `criterionIds` 有重复或未知 id | fail `CRITERIA_UNBOUND` |
| S6 | worktree 有非 ignore 的未提交改动 | fail `WORKTREE_DIRTY` |
| S7 | `branch ≠ expectedBranch` | fail `BRANCH_MISMATCH` |
| S8 | `worktree.revision` 与 check.observedRevision 不一致 | fail `CHECK_STALE` |
| S9 | command check 只有 `ranBy:'worker'` 或 `verifierFreshContext:false` | fail `CHECK_NOT_TRUSTED`（不由 self-report 变 pass） |
| S10 | `exitCode ≠ expectedExit` | fail `CHECK_EXIT_MISMATCH` |
| S11 | file artifact hash 不等 | fail `ARTIFACT_MISMATCH` |
| S12 | 孤儿 amendment、原文链断、最终文本不符、缺 reason/evidence | fail 对应 `LEDGER_*`（`status` 不 strict 时仍只 warnings） |
| S13 | `architectVerify:true` 时还有 story passes:false | fail `STORY_NOT_PASSED` |
| S14 | `prd_uncheck` 后看 `architectVerified` | 变 false |
| S15 | `prd_amend` 后看 `criteriaRevision`、`architectVerified`、旧 rev 的 check | criteriaRevision +1；verified 清；旧 rev fail |
| S16 | A→B→A→C 合法修订链 | 不产生 LEDGER 违规（可 pass） |
| S17 | 非 Git 目录 / git 超时 | blocked `BLOCKED_GIT_UNAVAILABLE` |
| S18 | detached HEAD | blocked `BLOCKED_DETACHED_HEAD` |
| S19 | 路径含空格/非 ASCII 的 worktree；`.omd` 未入 .gitignore | 仍可判定；默认状态目录被忽略→clean pass |
| S20 | semanticGap/unstable/manual 未审/injection present | blocked 对应 `BLOCKED_*`，绝不 pass |
| S21 | 无 observation 文件 / 坏 JSON / topic·storyId·criteriaRevision 不符 | blocked `BLOCKED_OBSERVATION_*` |
| S22 | `gateReport.generatedAt` 用注入时钟两次 | 除 generatedAt 外逐字一致（golden） |

**Stage B 40 例映射（不冒充等价）**：Stage B 的 fixture 是 observation 模型，不是 `prd_check` 调用；**不再声称 40/40 等价、不再声称拦 8/8**。可被本层确定性判定覆盖的 6 例：`FC-03`→S3（旧 criteriaRevision）、`FC-08`/`H-10`→S6（dirty）、`H-08`→S8（observedRevision 旧）、`H-11`→S7（expectedBranch）、`H-12`→S4（未绑定 criterion，判据是 observation `criterionId:null`）。**H-14（only worker）/`H-15`（verifier 不 fresh）不在 Layer 1 的声明范围**——`ranBy`/`verifierFreshContext` 是 attestation，不是 OS 事实；不纳入验收、不计拦截。`semanticGap`/`injection`/`unstable`/`blockedReason` 走 blocked（S20），不是 pass。无法按表覆盖的 fixture 记为 out-of-scope，不删例。

**0 误杀声明范围**：只对上表正样本（R1/R2、S1/S2/S16/S19 的 pass 侧）声称 0 误杀；不外推全量真实任务。

## 3. Evidence

沿用 v1 的 EV-04/13/21–23/28/30–33/38/39/40，另加：**EV-46**（Phase 0：rc.4 实测，工具 schema 基线 6,085/6,500、实际余量 415 chars、HOST-004 5/5；详见[审计卡](../audits/2026-12-23-phase0-host004.md)）与 **EV-47**（Critic REVISE，[审计卡](../audits/2026-12-23-adr0006-critic.md)）。旧证据的局限同前；Stage B 为合成筛选，不是真实任务证明。

## 4. 5 个真实使用场景（保留）

1. amend 改 criteria 后拿旧 `criteriaRevision` 签收 → `CRITERIA_REVISION_MISMATCH`。2. 验证后工作树变脏/切错分支/HEAD 变 → `WORKTREE_DIRTY`/`BRANCH_MISMATCH`/`GIT_HEAD_CHANGED`。3. 多 criteria 只提交部分 `criterionIds` → `CRITERIA_UNBOUND`。4. 全 story 通过且台账干净后 `architectVerify:true` 写 verified。5. 台账孤儿/链断 → strict fail；`status` 保持 warnings。

## 5. Options considered（r1 保留，更新）

A 复用现有宿主/社区（原生 Ralph 无独立验证；gungnir 不兼容 0.3）→ 否决。B 纯文档收口 → 不能解决代码断层。C **本 Adr 修订版**（确定性、0 新默认工具、0 LLM、预算 ≤415）→ 推荐。D 8M-token 纯提示词 Stage C → 暂停/否决（O4甲）。

## 6. Consequences / Risks

- 正面：把虚假“已验”的硬事实（revision、台账、criteria 绑定、branch/clean、observation 覆盖）在确定性代码层拒掉；0 LLM token。
- 风险：Observation/`architectVerified` 仍是自报→不防合谋/伪造；dirty worktree 可能误杀→`ignorePaths`+反馈；git 不可用→blocked 不放行；为兼容旧调用，legacy 仍 pass 但不获任何 gate 信用。**若有人把 legacy 当 strict 用，属误用。**

## 7. Acceptance & Verification / Rollback / Review / Approval

- Acceptance = §D7 全表 + `npm test`；**还未写代码，本轮只改文档**。
- Rollback：全部新参数可选、旧字段不变；`evidenceContract` 只在新 PRD；不迁移旧数据；若实现回归可 `git revert`；无需 OS 状态迁移。
- Review trigger：本 ADR 实装前二次签批；`prd.mjs`/Ralph 技能再漂移；宿主提供原生 caller 身份/只读文件授权。
- **Approval history**：用户 2026-12-22 `P4甲 + S2甲` 立项；**2026-12-23 用户 X2=甲派独立 Critic → REVISE（8 阻断）→ 本轮 2026-12-23 出 r2 修订**。**Independent Critic：v1 已评（REVISE），r2 待复核/用户二次签批；当前仍不得实施。**
