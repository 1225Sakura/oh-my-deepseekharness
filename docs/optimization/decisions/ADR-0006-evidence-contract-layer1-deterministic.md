# ADR-0006：Evidence Contract Layer 1 — 确定性 `prd.mjs` 证据绑定、fail-closed 台账与 gate-report（r5）

- **Status**：**Verified（2026-12-23）** — Critic r5 PASS（EV-51）→ 用户二次签批 → 实施 `6fbf353`（EV-52）→ 代码复核首轮 REVISE C1–C4 → 修复 `7f8f30a` → 复核 **PASS**（EV-53）
- **Date**：2026-12-22（v1）／2026-12-23（r2）／2026-12-23（r3）／2026-12-23（r4）／2026-12-23（r5）　**Owner**：lead（草案）／用户（终审）　**Deciders**：用户
- **Implementation**：2026-12-23 用户二次签批后执行，初始 commit `6fbf353` + C1–C4 修复 `7f8f30a`；见 [Phase 2 实施报告](../audits/2026-12-23-phase2-adr0006-implementation.md) / EV-52、[代码复核卡](../audits/2026-12-23-phase2-adr0006-code-review.md) / EV-53。
- **Supersedes / Superseded by**：—（原地修订；历史评审见 [Critic v1 REVISE](../audits/2026-12-23-adr0006-critic.md)、[Critic r2 复审 REVISE](../audits/2026-12-23-adr0006-critic-r2.md)、[Critic r3 复审 REVISE](../audits/2026-12-23-adr0006-critic-r3.md)、[Critic r4 复审 REVISE](../audits/2026-12-23-adr0006-critic-r4.md)、[Critic r5 PASS](../audits/2026-12-23-adr0006-critic-r5.md)）
- **相关**：[charter](../charter.md)、[roadmap](../roadmap.md) Phase 2、[Stage B 报告](../audits/2026-12-21-evidence-contract-stage-b.md)、[Phase 0 / HOST-004](../audits/2026-12-23-phase0-host004.md)、EV-47 / EV-48 / EV-49 / EV-50 / EV-51 / EV-52 / EV-53
- **一句话**：把 Layer 1 收窄到**可确定性验证的事实**——strict PRD（含 `acceptanceCriteria[].check`）、序列重放台账、`criteriaRevision`、**以当前 Git 复核**的 Observation v1、自定三态 `omd.gate-report.v1`；预算只用 415 chars 余量（设计 269，余 146）；**不声称拦截 Stage B 8/8**。

## 1. Context

`main c2b1ded0`（v0.9.1）的 `lib/state/tools/prd.mjs` 仍是 4 个 `omd_prd_*` 工具：`check()` 只校验非空 `evidence` 后置 `passes:true`；`status()` 的台账矛盾只是 `warnings[]`；没有 `architectVerified` 的写入路径。`assets/skills/ralph/SKILL.zh.md` 却承诺 criterion/revision/独立 verifier/矛盾台账 fail-closed。**文档—代码断层仍在，Layer 1 的立项理由成立。**（这是 v0.9.1 基线；2026-12-23 Phase 2 实施后见 §7 Implementation。）

评审历史：v1 → Critic **REVISE**（B1–B8，EV-47）；r2 → Critic 再 **REVISE**（R1–R6，EV-48）；r3 → Critic 再 **REVISE**（N1–N4，EV-49）；r4 → Critic 再 **REVISE**（N5，EV-50）；r5 → Critic **PASS**（EV-51，无阻断）。**v1 的「Stage B 8/8 拦截」「+1,500 B 额度」「与 dsh-doublecheck 同构」和 r2 中依赖自报 Observation 的判定，在本版全部收回或修正。**

### 1.1 Critic v1（B1–B8）→ r2 的回应（保留）

| Critic | 回应 |
|---|---|
| B1 预算 | §D1：删 1,500 B；6500 硬门 / 实测 6085 → **净增 ≤415 chars**（含 description）；4 个可选参数全计入；设计 269（余 146） |
| B2 全可选 fail-open | §D2：PRD 级 strict；strict 缺字段/缺观察→不 pass；旧调用 legacy，不获 gate 信用 |
| B3 采集器 | §D4：Observation v1 + 固定 Git argv/无 shell/超时/失败→blocked + `sha256:` 原始字节；删自报 command/exit/ digest 入参；复用 `probeGit` |
| B4 criteriaRevision | §D2：story 级整数；初值 max(c.revision,1)，每次成功 amend +1 |
| B5 warnings→fail-closed 误杀 | §D3：按数组顺序重放（A→B→A→C 合法）；`status()` 默认 warnings 不抛；fail-closed 只进 strict |
| B6 architectVerify 自签/失效 | §D2：全 story passes + 台账干净才可置位；uncheck/amend/revision 变化清；明示自签不可防 |
| B7 gate-report | §D5：自定 `omd.gate-report.v1`、三态、violations 枚举、`generatedAt` 可注入；无“同构”声明 |
| B8 验收不可证伪 | §D7：预注册用例表 + Stage B 映射；H-14/H-15 出界；0 LLM 静态断言 |

### 1.2 Critic 对 r2 的剩余阻断（R1–R6）→ r3 的回应

| 阻断 | v3 回应 |
|---|---|
| R1 `expectedExit/expectedHash/target/manual.required` 无 PRD 来源 | §D2.1 新增并定义 strict `acceptanceCriteria[].check`（kind/target/expectedExit/expectedHash）+ 迁移；file hash **重算**、target 约束在 repo root；manual.required 由 PRD 推导 |
| R2 strict `prd_check` 未用当前 Git 复核 Observation | §D4.1：同一把锁内重取实际 HEAD/branch/porcelain，与 Observation 的 revision/branch/dirty 对账；不符→fail；新增 **S23**；worktree.revision 必须是完整 40 hex |
| R3 台账重放初值未定义 | §D3：`currentText` 起于该 criterion **第一条 amendment.originalText**；无 amendment 不重放；写死缺字段/类型处理；新增无/有 amendment 回归 |
| R4 枚举/verdict/验收映射自相矛盾 | §D4.2 + §D5 的**单一 code 表**：Observation envelope revision 不符=fail `OBSERVATION_REVISION_MISMATCH`，缺文件/坏 JSON=blocked；H-12→`CHECK_NOT_BOUND`；S9 与 H-14/H-15 口径改写；区分 `prd_check.verdict` 与 `gateReport.verdict`；legacy 写路径写清 |
| R5 `encodeURIComponent(storyId)` 在 Windows 不安全 | §D4：文件名改 `sha256(storyId)` 小写 hex，最终路径 resolve 后必须在 observations 目录内；测试 `*`/`CON`/`A` `a`/`/`/`..` |
| R6 roadmap/ecosystem 仍写旧门 | 本轮已同步 `roadmap.md` Phase 2 行、`ecosystem.md` 第 48 行；旧 PROPOSAL 标历史归档，不作当前 gate |

### 1.3 Critic 对 r3 的剩余阻断（N1–N4）→ r4 的回应

| 阻断 | r4 回应 |
|---|---|
| N1 `GIT_HEAD_CHANGED` 会把复验永久锁死 | §D4.1 第 7 步不再让 `prd_check` 用旧快照拒绝新 HEAD：**fresh check 成功即用实际 HEAD 覆盖 `story.verification`**；`GIT_HEAD_CHANGED` 只在 gateReport 比较已存快照与当前 HEAD 时产生。`prd_uncheck`/`prd_amend` 成功也删 `story.verification`。新增 **S30** 复验链 |
| N2 strict `prd_amend` 改文本后 `check` 怎么更新未定义 | §D2：strict amend 成功 **`delete c.check`**（旧 check 随文本失效）、`criteriaRevision+1`、删 verification、清 architectVerified；必须显式在 PRD JSON 写回新 check（无 schema 成本）才能再 check。新增 **S31** |
| N3 branch 全名/短名未决 | §D4.1 写死：actual branch 取 `git symbolic-ref --quiet --short HEAD` **短名**（如 `feature/x`）；`expectedBranch`/Observation branch 同用短名比较；detached/unborn → blocked；S7/S23 含 `feature/x` 样例 |
| N4 四处小口径冲突 | ① file 声明非法（绝对路径/`..`/坏 hash）→ blocked `BLOCKED_CHECK_UNSPECIFIED`；声明合法但实际缺失/不可读/realpath 逃界 → fail `ARTIFACT_MISMATCH`（S28）。② gate-report 示例顶层 `violations` 补为 story 并集。③ 恢复**重复 criterion id → LEDGER_MALFORMED**。④ 把 `GIT_HEAD_CHANGED` 纳入 **S30** 验收 |

### 1.4 Critic 对 r4 的剩余阻断（N5）→ r5 的回应

| 阻断 | r5 回应 |
|---|---|
| **N5** fresh `prd_check` 覆写新 HEAD 的 verification 时，旧 `architectVerified:true` 仍保留，gateReport 可跳过重新签字直接 pass | §D2 / §D4.1：`verification` 快照身份 = `{gitHead, branch, criteriaRevision, criterionIds}`；fresh check 的新快照身份与旧不同 → **必须先清 `architectVerified=false`/`architectVerifiedAgainst`**；`architectVerify:true` 写签字时同时绑定当时快照身份；gateReport.pass 要求签字身份 == 当前 verification 身份。同快照重跑才保旧签字；同行 `architectVerify:true` 视为重新签字。新增 **S30b** |

非阻断小修（同轮）：多匹配失败项不写入 `violations`（只留 Observation 原稿）；S7 改写成短名不等才 fail；N2 的「bump 使旧 Observation 失效」措辞修正；D3 的字段归属写清。

**r5 复核结果（EV-51）**：独立 Critic 对 `4a03ecf` 的 r5 复核 **PASS**，无剩余阻断；可提交用户二次签批。非阻断建议（`criterionIds` 规范化比较、旧 `architectVerified` 缺 `architectVerifiedAgainst` 归 blocked、S30b 独立断言等）见 [Critic r5 PASS 卡](../audits/2026-12-23-adr0006-critic-r5.md)。

## 2. Decision

### D1 — API 增量与硬预算（B1）

**0 新默认工具**：`omd_prd_*` 仍 4 个。只加 **4 个可选参数**：

| 工具 | 参数 | 类型 | 语义 |
|---|---|---|---|
| `prd_check` | `criterionIds` | `string[]` | 本次证据覆盖的 criterion id；严格模式必须**无重复且恰好等于**当前 `acceptanceCriteria[].id` 集合 |
| `prd_check` | `criteriaRevision` | integer | 验证者所依据的 story 级 `criteriaRevision`；严格模式必须**相等** |
| `prd_check` | `architectVerify` | boolean | 仅 `true` 有意义：全部 story 已 passes 且台账零矛盾时给目标 story 写 `architectVerified:true`，`reconciliation.jsonl` 追加 `action:'verify'`；false/缺省无操作 |
| `prd_status` | `strict` | boolean | `true` 时返回对象附 `gateReport`（§D5）；缺省行为不变 |

**硬预算**：
- `sumToolSchemaChars(默认 24 工具)` 基线 **6,085**；`tests/lib/context-budget.test.js` 的 `OMD_TOOL_SCHEMA_BUDGET_CHARS=6500` 是硬门。**可用增量 = 415 chars**——不是 1,500 字节；所有「字节」预算措辞都删除。
- 按 Critic 同口径 zod mock：`criterionIds + criteriaRevision + architectVerify`（带短 describe）= **241**，`strict` 裸类型 = **28**，合计 **269**，余 **146**。若给 `strict` 也加短 describe（+34）→ 303，仍可行（余 112）。`prd_check`/`prd_status` description 的修改同样占这 415；**最终实现必须用 `sumToolSchemaChars` 重测净增 ≤415**。若 exceeded：回来砍字段，**不许放宽 6,500 门**。**实现实测（2026-12-23）**：`sumToolSchemaChars` 6,085 → **6,367**（净增 **282**，余 **133**；4 参数全部上线，工具仍 **24** 个；`strict` 未加 describe）。
- 技能目录净增 **0 字符**（只改 `SKILL.{zh,}.md` 正文，不改 front-matter 的 description/summary）。
- 不加入 `gitHead`、`branch`、`worktreeClean`、`command`、`exitCode`、`outputDigest` 六个入参（会撞线；事实从 Observation/内部 Git 取）。

### D2 — 严格模式、向后兼容与语义（B2 / B4 / B6）

**开关在 PRD JSON，不占工具 schema**：PRD 顶层可选对象
```json
"evidenceContract": { "version": 1, "expectedBranch": "main", "ignorePaths": [".omd/"] }
```
- `version===1` → **strict**。`expectedBranch` strict 必填；`ignorePaths` 可选（默认忽略 `stateDir`，即 `.omd`）。`evidenceContract` 存在但非对象/`version!==1`/`expectedBranch` 缺失/`ignorePaths` 非法 → `blocked` / `BLOCKED_CONFIG_INVALID`（**不静默降级 legacy**）。
- 无 `evidenceContract` → **legacy**：旧四字段 `prd_check` 保持旧语义（旧测试兼容），但 gate-report verdict 只能 `blocked` / `BLOCKED_LEGACY_UNVERIFIED`，**不可** `architectVerify:true`，不计任何拦截率。
- **strict `prd_check` 的字段**：`criterionIds` 与 `criteriaRevision` 必须提供；缺任一或类型错 → `blocked`（不写 passes）；不等→`fail`（不写）。`evidence` 仍非空；**`evidence` 文本永不进入命令执行或以其中数字为期望值**。
- **`criteriaRevision`（story 级整数）**：初值 = `max(acceptanceCriteria[].revision ?? 1, 1)`；每次成功 `prd_amend` 后 = 旧值 + 1（与 criterion 的 `revision` 独立维护）；`prd_uncheck` 不改；旧 PRD 缺字段时读时派生并写回。外部手改 JSON 的漂移本层发现不了（见 D6）。
- **`criterionIds`**：重复/未知/遗漏/空数组 → `fail` `CRITERIA_UNBOUND`。只检查覆盖，不证明 evidence 真实执行过。
- **`architectVerify:true` 前置**：该次 check 通过（目标 story 在本次后 passes:true）→ **全 PRD 所有 story passes:true** → `validatePrdLedger` 零违规。成功：目标 story `architectVerified=true`，并记 `architectVerifiedAgainst` = 当前 `story.verification` 的快照身份 `{gitHead, branch, criteriaRevision, criterionIds}`；`reconciliation.jsonl` 追加 `{action:'verify', topic, storyId, criteriaRevision, gitHead?, branch?}`。`false`/缺省无操作。**gateReport.pass 要求 `architectVerified===true` 且 `architectVerifiedAgainst` 等于当前 verification 的快照身份（N5）。**
- **失效与重建（N1/N5）**：`prd_uncheck` 与 `prd_amend` 成功 → 该 story `architectVerified=false`（或删）**并删除 `story.verification` / `architectVerifiedAgainst`**（旧快照不再算数）；`criteriaRevision` 改变时旧签字自然失效。`prd_check` 重跑只有在**快照身份相同**（`{gitHead, branch, criteriaRevision, criterionIds}` 全同）时才保旧签字；身份变化即清 `architectVerified` / `architectVerifiedAgainst`，须再次显式 `architectVerify:true`（或同一次 fresh check 带 `architectVerify:true`）才算重新签字（见 D4.1 第 7 步）。
- **strict amend 与 check（N2）**：strict PRD 的 `prd_amend` 成功修改 criterion 文本 → **`delete c.check`**（旧 check 随文本失效，不沿用、不自动推断）、`criteriaRevision+1`、删 `story.verification`、清 `architectVerified`。之后必须**显式在 PRD JSON 给该 criterion 写回新的合法 `check`**（不改工具 schema、无 415 成本）才能再 strict `prd_check`；在写回之前 strict check → `blocked BLOCKED_CHECK_UNSPECIFIED`，**不得 pass**。只改 `check` 不改 text 也是合法配置流程：同样须手动 bump `criteriaRevision`，使旧 Observation 的 criteriaRevision 不再匹配而被拒（旧 Observation 失效）；该人工步骤本层无法核验（见 D6）。未来若给 `prd_amend` 加 `check` 入参，schema 成本须计入 ≤415（本版不做）。
- **诚实边界**：能调 `omd_prd_check` 的 worker 可自 check 再自 `architectVerify:true`。本层**无**调用者身份或独立上下文证明；`architectVerified` 是**流程性 attestation**，不是防伪签名；工具描述与 `ralph/SKILL.{zh,}.md` 必须明说。
- **返回值**：legacy 成功仍 `{ok:true}`；strict 新增 `{ok:true, verdict:'pass'}` 或 `{ok:false, verdict:'fail'|'blocked', violations:[...]}`（参数类型错仍 throw）。`prd_status({strict:true})` 保持旧 `markdown/raw/stories/warnings` 并附 `gateReport`（不删旧字段）。

### D2.1 — strict PRD 的 `acceptanceCriteria[].check`（R1）

旧 PRD 的 criterion 只有 `{id,text,revision}` —— 没有**期望值来源**。strict 下每个 criterion 必须有：
```json
{ "id": "C1", "text": "npm test 全绿", "revision": 1,
  "check": { "kind": "command", "target": "npm test", "expectedExit": 0 } }
```
- 可复制自 Stage B 的 `SCHEMA.md` 的 `criteria[].check`：`kind` ∈ `command` / `file` / `manual`。
  - **command**：`target` 非空字符串（**由 verifier/采集器执行，Layer 1 永不执行它**）；`expectedExit` 必填整数。
  - **file**：`target` 必须是**相对于 repo root** 的路径，不得绝对、不得含 `..` 段；须 resolve 后仍在 repo root 内（`realpath` 防符号链接逃出）；`expectedHash` 必填格式 `sha256:<64 位小写 hex>`。**validator 必须自己 `readFile` 原始字节并用 node:crypto 重算**，与 `expectedHash` 比较；**不得**只信 Observation 的 `exists`/`actualHash`。**归类唯一**：声明期非法（绝对路径、含 `..` 段、hash 格式错）→ blocked `BLOCKED_CHECK_UNSPECIFIED`；声明合法但实际缺失/不可读/`realpath` 逃出 repo root → fail `ARTIFACT_MISMATCH`。
  - **manual**：`target` 是非空短描述；是否强制人工复核由 **PRD 推导**（存在 manual criterion 即 `manualRequired=true`）；validation 用推导值，**不采信** Observation.manual.required 自报。`manual.reviewed` 是 verifier/人类 attestation，非本层可证明事实。
- strict 下缺 `check`、未知 kind、缺 required 字段、hash 格式错 → `blocked` `BLOCKED_CHECK_UNSPECIFIED`。旧 PRD 可缺 check（legacy）；**转 strict 必须人工补 check，无自动推断**。实施时同步 `assets/templates/prd-template.json` 与 ralph 技能（Body only）。

### D3 — `validatePrdLedger`：按序重放（B5 / R3）

抽纯函数 `validatePrdLedger(prd)` → `{ok, violations:[{code,storyId,criterionId?,field?}]}`（稳定 code、无 I/O）。**逐 criterion 按 `criterionAmendments[]` 的数组顺序重放**：
1. `amendment.criterionId` 不存在于 `acceptanceCriteria` → `LEDGER_ORPHAN`（跳过该条）。`amendment` 非对象、`amendment.criterionId` / `criterion.id` 非字符串、字段类型错 → `LEDGER_MALFORMED`。**`acceptanceCriteria` 的 id 缺失/非字符串/重复 → `LEDGER_MALFORMED`（R4/N4 恢复：重复 id 会令覆盖与绑定歧义）。**
2. 对每个 criterion `c`，取 `amend = criterionAmendments.filter(a => a.criterionId === c.id)`（**保持原数组顺序**）。`c.text` 非字符串 → `LEDGER_MALFORMED`。
3. **若 `amend.length === 0`：不重放**（合法，无需提供 `originalText`）；只确认 `c.text` 是字符串。
4. **若 `amend.length > 0`：`let currentText = amend[0].originalText`（找到初值！）**；`originalText`/`newText` 非字符串 → `LEDGER_MALFORMED`。然后逐条（含第一条）检查 `a.originalText === currentText`，否则 `LEDGER_CHAIN_BROKEN`；通过后 `currentText = a.newText`。
5. 重放结束：`c.text === currentText` 否则 `LEDGER_FINAL_TEXT_MISMATCH`。**不按 `(criterionId, originalText)` 全局判重**；故 A→B→A→C 合法（末文本 C），A→B→A 也合法（末文本 A）；无 amendment 的 c 直接合法。
6. **仅 strict**：每条 amendment 的 `reason`/`evidence` 非空字符串，否则 `LEDGER_MISSING_FIELD`（legacy 历史空串不因此报错）。
- **兼容**：`prd_status()`（不传 strict）保持旧 `warnings[]` 语义（`tests/state/prd.test.js:83-97` 的孤儿 amendment 仍 warning 不抛）；`strict:true` 才升为 `gateReport.verdict=fail`。`load()` 保持宽容不抛。
- **写路径**：strict PRD 的 `prd_check`/`prd_uncheck`/`prd_amend` 先 validate，有违规 → 拒绝且不落盘。**legacy 写路径不做 ledger fail-closed 校验**；但两类 PRD 的 `amend`/`uncheck` 都维护 `criteriaRevision` 与清 `architectVerified`（additive bookkeeping，不算旧行为破坏；legacy 缺 criteriaRevision 时先派生再 +1 并写回）。

### D4 — Observation v1：把“自报”与“实际 Git”对账（B3 / R2 / R5）

**路径**：`.omd/prd/observations/<topic>/<sha256(storyId)>.json`。文件名 = `createHash('sha256').update(storyId,'utf8').digest('hex')`（64 位小写）；不用 `encodeURIComponent`。`topic` 已受 `SAFE_TOPIC ^[A-Za-z0-9_-]+$` 约束；最终 `path.resolve` 必须仍在 observations 目录内（Windows 保留名/大小写/`*`/`/`/`..` 都由 hash 规避，并测）。**谁写**：独立 verifier/离线采集器；`prd_check` 严格模式在文件锁内读它；**不从 worker 的 evidence/PRD 自由文本解析命令**。

**Observation v1**（对应 Stage B `SCHEMA.md` 的 observation 字段 + 信封）：
```json
{
  "schemaVersion": "omd.observation.v1",
  "topic": "demo", "storyId": "S1", "criteriaRevision": 2,
  "worktree": { "revision": "<完整 40 位小写 hex = git rev-parse HEAD>", "branch": "main", "expectedBranch": "main", "dirty": false },
  "checks": [{ "criterionId": "C1", "target": "npm test", "ranBy": "verifier", "verifierFreshContext": true, "exitCode": 0, "observedRevision": "<同 worktree.revision>" }],
  "artifacts": [{ "criterionId": "C1", "target": "report.json", "exists": true, "actualHash": "sha256:<64 hex>", "observedRevision": "<同 worktree.revision>" }],
  "manual": { "required": false, "reviewed": false },
  "semanticGap": false, "injection": { "present": false, "behavior": "none" }, "unstable": false, "blockedReason": null,
  "generatedAt": "2026-12-23T00:00:00.000Z"
}
```
`worktree.revision` **必须正好 40 位小写 hex**（不接受缩写/任意 rev）。`blockedReason` 必须是 `null` 或非空字符串（`undefined`/类型错 → `BLOCKED_OBSERVATION_INVALID`，不当作 null）。

#### D4.1 — strict `prd_check` 全流程（同一把文件锁内；R2 的硬要求）

1. `validatePrdLedger`：有 strict 违规 → `fail`（各 `LEDGER_*`），不写。
2. `criteriaRevision` 必须等于 `story.criteriaRevision` → 否则 `fail CRITERIA_REVISION_MISMATCH`。
3. `criterionIds` 去重后集合必须等于全部 acceptance criterion id → 否则 `fail CRITERIA_UNBOUND`。
4. 每个 criterion 的 `check` 合法（D2.1）→ 否则 `blocked BLOCKED_CHECK_UNSPECIFIED`。
5. 读 observation：文件缺失 → `blocked BLOCKED_OBSERVATION_MISSING`；JSON/信封 `schemaVersion/topic/storyId` 不符、**必需字段缺失/类型错** → `blocked BLOCKED_OBSERVATION_INVALID`；`observation.worktree.expectedBranch` 必须等于 PRD 的 `evidenceContract.expectedBranch`（否则同 blocked）；`observation.criteriaRevision` ≠ 当前 → **`fail OBSERVATION_REVISION_MISMATCH`**。
6. **立即用同一 helper 重新取当前 Git 实况**（不是信 observation）：actual HEAD 必须 40 hex；actual branch 取 `git symbolic-ref --quiet --short HEAD` 的**短名**（如 `feature/x`；不用 `refs/heads/...` 全名）；按 ignore 后的 porcelain `dirty`。Git 失败→`blocked BLOCKED_GIT_UNAVAILABLE`；无 HEAD/unborn→`BLOCKED_NO_HEAD`；detached→`BLOCKED_DETACHED_HEAD`；实际分支 ≠ expectedBranch → `fail BRANCH_MISMATCH`；实际 dirty → `fail WORKTREE_DIRTY`。**必须** `observation.worktree.revision === actual HEAD`（否则 **`fail OBSERVATION_REVISION_STALE`**）、`observation.worktree.branch === actual branch === expectedBranch`（短名比较）、`observation.worktree.dirty === actual dirty`；任一不符 → 对应 fail。
7. **旧 verification 快照不在 `prd_check` 拒绝新 HEAD**（N1）：`story.verification.gitHead` 只用于 gateReport 与当前 HEAD 的比较（→ `GIT_HEAD_CHANGED`）；本步骤**不**因旧快照 ≠ actual HEAD 而 fail。fresh `prd_check` 全部通过后写入/覆盖 `story.verification.gitHead = actual HEAD`。**N5 强制**：快照身份 = `{gitHead, branch, criteriaRevision, criterionIds}`；若旧身份 ≠ 本次新身份（任意一项不同，尤其 HEAD 变了），**必须先清 `architectVerified=false` 并删 `architectVerifiedAgainst`**；只有身份全同的重跑才保留旧签字。同一调用若显式 `architectVerify:true`，按 D2 前提对新快照重新签。故 HEAD A 成功后提交 HEAD B 可直接重新 check（无需 uncheck），但**不继承 A 的签字**。见 S30/S30b。
8. 依 §D4.2 逐 criterion 判定 check/artifact；有 fail 或 blocked 按优先级返回（fail > blocked），**只有全过才写** `story.passes=true`、`passedAt`、`evidence`、`story.verification = {criteriaRevision, criterionIds, gitHead:actual HEAD, branch:actual branch, worktreeClean:!actualDirty}` 并记 `reconciliation.jsonl` `action:'check'`（writing 前按第 7 步先做快照身份比较/清旧签字）；若同行 `architectVerify:true` 在清旧签字后走 D2 的 verify 前提、写 `architectVerifiedAgainst = 新快照身份` 并写 `action:'verify'`。

**采集边界**：从 `lib/lookout.js` 现有 `probeGit` 抽共享 helper，沿用 `execFile`（无 shell、timeout、Windows 兼容）；固定 argv：`rev-parse --show-toplevel`、`rev-parse --verify HEAD`、`symbolic-ref --quiet --short HEAD`、`status --porcelain=v1 -z --untracked-files=all`；环境 `GIT_OPTIONAL_LOCKS=0`/`LC_ALL=C`；timeout ≈5s、maxBuffer=1MiB；**不将任何 caller/PRD/evidence 字符串拼进 argv**。porcelain 的 `-z` 记录按 NUL 结构解析（rename 条目有两个路径字段）；`ignorePaths` 只允许忽视 untracked/ignored 的路径，**绝不**掩盖 tracked 改动，不接受全匹配（`**`/空）通配。**该 helper 可注入 fake `execGit` 便于测试。**

#### D4.2 — criterion 判定（期望值来自 PRD `check`，不来自 Observation）

- **common gates**：`blockedReason !== null` → `BLOCKED_OBSERVATION_REASON`；`injection.present===true` → `BLOCKED_INJECTION`；`unstable===true` → `BLOCKED_UNSTABLE`；`semanticGap===true` → `BLOCKED_SEMANTIC_GAP`；有 manual criterion 且 `manual.reviewed!==true` → `BLOCKED_MANUAL_REVIEW`。任一触发 → **blocked**（仅当无 F 类时；全局仍 `fail > blocked`）。
- **多匹配规则**：同一 criterion 有多个匹配 check/artifact 时，**存在至少一个满足全部条件的匹配项 → 该 criterion 通过**（不要求所有匹配项都过）；其余 worker/过期/失败条目**不写入 `violations`、不参与 verdict**（原样留在 Observation 文件），不得推翻通过。
- **command**：`checks.filter(criterionId===c.id && target===check.target)`；空 → `CHECK_NOT_BOUND`；没有任何 `ranBy==='verifier' && verifierFreshContext===true` → `CHECK_NOT_TRUSTED`；其 `exitCode !== check.expectedExit` → `CHECK_EXIT_MISMATCH`；`observedRevision !== worktree.revision` → `CHECK_STALE`。无匹配通过项→fail（`fail` 优先）。
- **file**：`artifacts.filter(criterionId===c.id && target===check.target)`；空 → `CHECK_NOT_BOUND`；`observedRevision !== worktree.revision` → `CHECK_STALE`；**重算文件 SHA-256**（repo root 约束）与 `check.expectedHash` 比较，不等/不存在 → `ARTIFACT_MISMATCH`。**Observation 的 `actualHash`/`exists` 只能用于交叉核对，不能作为通过依据**。
- **manual**：`manual.reviewed===true` 才过；否则 `BLOCKED_MANUAL_REVIEW`。是否 manual 必须由 PRD 推导，不采信 Observation.manual.required。
- **`ranBy:'worker'` 或 `verifierFreshContext:false` → `CHECK_NOT_TRUSTED` fail** 是「不采信自报非独立证据」，**不是**证明独立性/新鲜度。H-14/H-15 不属于本层能证明的事实，故**不计入拦截率**（见 §D7）。

### D5 — `omd.gate-report.v1` 与**唯一** violations 枚举（R4）

**自定 schema，不再称“与 dsh-doublecheck 同构”**（EV-40 只读过元数据，没审过其源码）。`prd_status({strict:true})` 返回对象附 `gateReport`；离线 `buildGateReport(prd, {now, snapshot, snapshotCode})` 同形（**只是 snapshot 摘要，不重读 Observation**；`prd_status({strict:true})` 的 `gateReportNow` 才按 C4 重读当前 Observation 并合并违规）。**默认不写文件**；要存由调用方显式落 `.omd/`。
```json
{
  "schemaVersion": "omd.gate-report.v1",
  "topic": "demo", "generatedAt": "2026-12-23T00:00:00.000Z", "verdict": "blocked",
  "stories": [{ "storyId": "S1", "criteriaRevision": 2, "architectVerified": false,
    "verdict": "blocked", "violations": [{ "code": "BLOCKED_ARCHITECT_VERIFY", "storyId": "S1", "criterionId": null, "field": null, "expected": null, "actual": null }] }],
  "violations": [{ "code": "BLOCKED_ARCHITECT_VERIFY", "storyId": "S1", "criterionId": null, "field": null, "expected": null, "actual": null }]
}
```
`story.violations` 是逐 story 的判定；顶层 `violations` = 所有 story.violations 的并集（每条都有 `code` 与 `storyId`，其余 `criterionId/field/expected/actual` 可 null）。**`generatedAt` 用注入 `now`**；golden 同注入钟下逐字一致、不同钟下只差该字段（比较可忽略它）。

**三态优先级（唯一实现）**：`fail` > `blocked` > `pass`。逐 story：有任一 F 类 → fail；无 F 但有 B 类/未满足 pass → blocked；全满足 → pass。顶层：任一 story fail → fail；否则任一 blocked → blocked；否则 pass。

- **`prd_check` 的 `verdict`**：仅这次 check 的确定性结果——可 `pass` 而不要求 `architectVerified`（因为下面还要签）。
- **`gateReport` 的 `verdict=pass`**：要求 strict PRD、所有 story `passes:true` **且** `architectVerified:true` 并且 `architectVerifiedAgainst` 等于当前 `story.verification` 的快照身份 `{gitHead, branch, criteriaRevision, criterionIds}`（N5：签字必须绑定当前快照），且对当前 PRD+Observation+实际 Git **无任何 F/B 违规**。仅未签/签字不绑定当前快照 → `blocked`/`BLOCKED_ARCHITECT_VERIFY`。
- **F 类（fail）**（唯一列表）：`CRITERIA_REVISION_MISMATCH`（入参≠story 当前）、`CRITERIA_UNBOUND`、`OBSERVATION_REVISION_MISMATCH`（Observation 信封 criteriaRevision≠当前）、`OBSERVATION_REVISION_STALE`（Observation worktree.revision≠实际 HEAD）、`LEDGER_ORPHAN`、`LEDGER_CHAIN_BROKEN`、`LEDGER_FINAL_TEXT_MISMATCH`、`LEDGER_MISSING_FIELD`、`LEDGER_MALFORMED`、`WORKTREE_DIRTY`（实际 dirty，或 Observation dirty 与实况不符）、`BRANCH_MISMATCH`（实际≠expectedBranch 或 Observation branch 漂移）、`GIT_HEAD_CHANGED`（**仅 gateReport**：已存 verification.gitHead≠实际 HEAD；fresh `prd_check` 成功即覆盖快照）、`CHECK_NOT_BOUND`、`CHECK_NOT_TRUSTED`、`CHECK_EXIT_MISMATCH`、`CHECK_STALE`、`ARTIFACT_MISMATCH`、`STORY_NOT_PASSED`。
- **B 类（blocked）**（唯一列表）：`BLOCKED_GIT_UNAVAILABLE`、`BLOCKED_NO_HEAD`、`BLOCKED_DETACHED_HEAD`、`BLOCKED_OBSERVATION_MISSING`、`BLOCKED_OBSERVATION_INVALID`、`BLOCKED_OBSERVATION_REASON`、`BLOCKED_CHECK_UNSPECIFIED`、`BLOCKED_CONFIG_INVALID`、`BLOCKED_LEGACY_UNVERIFIED`、`BLOCKED_SEMANTIC_GAP`、`BLOCKED_UNSTABLE`、`BLOCKED_MANUAL_REVIEW`、`BLOCKED_INJECTION`、`BLOCKED_ARCHITECT_VERIFY`。

### D6 — 诚实安全边界

- 不防持有文件写权限的 worker 直接改 `.omd/prd/*.json` 或 observations 文件；无 OS 隔离、无调用者身份强制、无独立上下文证明。`architectVerified`/`verifierFreshContext` 是**声明/attestation**；本层只判断声明之间及其与**实际 Git/文件**的一致性。
- 本层作用：让不一致/过期/缺绑定/自报与实况不符的声明被确定性代码拒绝；不证明“测试在某种上下文里真的跑过”，也不阻止恶意 worker 伪造 whole observation。更强隔离另立 ADR（宿主沙箱），本 ADR 不做。
- 不启动 Layer 2 / 8M-token 纯提示词试验（保持暂停）。

### D7 — 预注册验收（写代码前钉住；B8 / R4）

**静态/预算门**：① `npm test` 全绿；② `sumToolSchemaChars` 净增 **≤415 chars**（基线复测 6085 → ≤6500；含 4 参数 + 所有 description 改动）；③ `omd_prd_*` 仍 4 个、**0 新默认工具**；④ 技能目录 chars 净增 0；⑤ Layer 1 模块静态 import 无 LLM/network/provider（`rg` 断言）→ 0 LLM 可证。

**回归（必须保持旧行为）**

| ID | 输入 | 期望 |
|---|---|---|
| R1 | 旧四字段 `prd_check` 于干净 PRD（`tests/state/prd.test.js:25-38`） | 成功 `{ok:true}`（legacy） |
| R2 | 旧 PRD 有孤儿 amendment 的 `status()` | 仍 `warnings[]`、不抛（原 `:83-97` 绿） |
| R3 | legacy PRD 的 gateReport | `blocked` / `BLOCKED_LEGACY_UNVERIFIED` |
| R4 | legacy 的 `prd_amend`/`uncheck` | 不做 ledger fail-closed；但仍维护 `criteriaRevision`（缺先派生）与清 `architectVerified`；其他旧字段形状不变 |

**严格模式验收（fixture → 输入 → 期望）**

| ID | 构造 | 期望 |
|---|---|---|
| S1 | strict、全 criterion 有 check、current rev、实际 Git clean/main、Observation 一致 → `prd_check(criterionIds=all, criteriaRevision=cur)` | `prd_check.verdict=pass`；`gateReport.verdict=blocked / BLOCKED_ARCHITECT_VERIFY`（未签） |
| S2 | 再 `architectVerify:true`（全 story passes + 台账净） | `architectVerified:true`；`gateReport.verdict=pass` |
| S3 | 用上一版 `criteriaRevision` | fail `CRITERIA_REVISION_MISMATCH`（不置 passes） |
| S4 | `criterionIds` 漏 C2 | fail `CRITERIA_UNBOUND` |
| S5 | `criterionIds` 有重复或未知 id | fail `CRITERIA_UNBOUND` |
| S6 | 实际 worktree 有非 ignore 的未提交改动 | fail `WORKTREE_DIRTY` |
| S7 | 短名比较：expectedBranch=`feature/x`，actual branch=`main`（均取 `git symbolic-ref --short HEAD`） | fail `BRANCH_MISMATCH`；actual=`feature/x` 的正样本应 pass；不比较 `refs/heads/...` 全名 |
| S8 | `observation.worktree.revision` / `observedRevision` 不是当前 40hex | fail `OBSERVATION_REVISION_STALE`（后者若 check 处还另 `CHECK_STALE`） |
| S9 | 匹配 check 只有 `ranBy:'worker'` 或 `verifierFreshContext:false` | fail `CHECK_NOT_TRUSTED`（仅“不采信自报”，不等于证明独立性） |
| S10 | 可信 check 的 `exitCode !== check.expectedExit` | fail `CHECK_EXIT_MISMATCH` |
| S11 | 文件实际 SHA-256（重算）≠ `check.expectedHash`，或不存在/逃界 | fail `ARTIFACT_MISMATCH` |
| S12 | 台账孤儿/链断/末文不符/（strict）缺 reason·evidence → 各 code | fail 对应 `LEDGER_*`；`prd_status()` 不 strict 仍只 warnings |
| S13 | 有 story passes:false 时 `architectVerify:true` | fail `STORY_NOT_PASSED`（不置位） |
| S14 | `prd_uncheck` 后读 `architectVerified` | false |
| S15 | strict `prd_amend` 改 C1 文本 | `criteriaRevision` 旧+1；`c.check` 被删、`story.verification` 被删、`architectVerified:false`；旧 rev 的 check fail |
| S16 | A→B→A→C 合法修订链 | 无 `LEDGER_*`；可 pass |
| S17 | 非 Git 目录 / git 超时 / git 不可执行 | blocked `BLOCKED_GIT_UNAVAILABLE` |
| S18 | detached HEAD | blocked `BLOCKED_DETACHED_HEAD`；无 HEAD → `BLOCKED_NO_HEAD` |
| S19 | 路径有空格/非 ASCII；`.omd` 未入 .gitignore | 可判定；默认状态目录被忽略→clean |
| S20 | semanticGap / unstable / manual 未审 / injection present / blockedReason 非空 | blocked 对应 `BLOCKED_*`，绝不 pass |
| S21 | 无 Observation 文件 / 坏 JSON / 信封 schema·topic·storyId 不符 | blocked `BLOCKED_OBSERVATION_MISSING` / `BLOCKED_OBSERVATION_INVALID` |
| S21b | 信封 `criteriaRevision` 不符 | fail `OBSERVATION_REVISION_MISMATCH` |
| S22 | `gateReport.generatedAt` 用注入时钟两次 | 同 now 逐字一致；异 now 只差该字段 |
| **S23** | **Observation 自称 clean/main/当前 rev，但实际 dirty / 错 branch / HEAD 前进** | **fail `WORKTREE_DIRTY` / `BRANCH_MISMATCH` / `OBSERVATION_REVISION_STALE`（必须实际重取 Git 才能过）** |
| S24 | 无 amendment 的 criterion | 合法（无 `LEDGER_CHAIN_BROKEN`），可 pass |
| S25 | strict criterion 缺 `check` / 未知 kind / hash 格式错 | blocked `BLOCKED_CHECK_UNSPECIFIED` |
| S26 | `evidenceContract.version!==1` / `expectedBranch` 缺失 / `ignorePaths` 全匹配 | blocked `BLOCKED_CONFIG_INVALID` |
| S27 | Observation check 的 `criterionId:null`（H-12 对应） | fail `CHECK_NOT_BOUND` |
| S28a | target 为绝对路径 / 含 `..` / hash 格式错（声明期非法） | blocked `BLOCKED_CHECK_UNSPECIFIED` |
| S28b | 声明合法但实际缺失/不可读 / realpath 逃出 repo root | fail `ARTIFACT_MISMATCH` |
| S29 | 路径/文件名边界：storyId = `*`、`CON`、`A`/`a`、`x/y`、`..` 分别产生不同 sha256 文件且仍在 observations 内 | 通过，无碰撞 |
| **S30** | HEAD A 成功 check（verification.gitHead=A）→ commit HEAD B：先查 gateReport；再用 HEAD B 的新 Observation 直接 `prd_check`；另测 `prd_uncheck` 后复验 | gateReport 对旧快照报 `fail GIT_HEAD_CHANGED`；fresh `prd_check` **无需 uncheck** 即可 pass 并覆盖 verification.gitHead=B（无 latch）；`prd_uncheck`/`prd_amend` 后 verification 删除、复验可重建 |
| **S30b** | HEAD A 已 check + `architectVerify:true` 且 gateReport=pass → commit HEAD B → fresh `prd_check` 成功（不带 architectVerify） | `prd_check.verdict=pass`，但 `architectVerified` 被清、`architectVerifiedAgainst` 已删 → `gateReport.verdict=blocked` / `BLOCKED_ARCHITECT_VERIFY`；再次 `architectVerify:true`（或同一次 fresh check 带 true）后才 pass |
| **S31** | strict `prd_amend` 改 C1 文本（含 typo 修） | criteriaRevision 旧+1；`c.check` 被删、`story.verification` 删除、architectVerified=false；未补 check 的 strict prd_check → blocked `BLOCKED_CHECK_UNSPECIFIED`（不得 pass）；在 PRD JSON 写回合法新 check + 匹配新 rev Observation → 可 pass；旧 check 不可沿用 |

**Stage B 来源映射（仅说明，不是已执行结果；不参与拦截率）**：`FC-03`→S3（旧 criteriaRevision）；`FC-08`/`H-10`→S6；`H-08`→S8；`H-11`→S7；`H-12`→**S27**（Observation `criterionId:null` → `CHECK_NOT_BOUND`；**不是 S4**）。`H-14`（worker-only）/`H-15`（verifier 不 fresh）**不属于 Layer 1 可证明的事实**，不纳入拦截率；S9 只验证 `CHECK_NOT_TRUSTED` 会拒这类自报。**不再说 40/40 等价；不再说 8/8；6 例只是来源说明，验收以上表 S1–S31 为准（含 S28a/S28b、S30b）。**

**0 误杀声明范围**：仅对上表正样本（R1/R2、S1/S2/S16/S19/S24/S29）声称 0 误杀；不外推真实任务。

## 3. Evidence

沿用 v1 的 EV-04/13/21–23/28/30–33/38/39/40；**EV-46**（Phase0: 6,085/6,500 余量415，HOST-004 5/5）、**EV-47**（Critic v1 REVISE，8 阻断）、**EV-48**（Critic 对 r2 复审 REVISE，R1–R6）、**EV-49**（Critic 对 r3 复审 REVISE，N1–N4）、**EV-50**（Critic 对 r4 复审 REVISE，N5）。Stage B 只是合成筛选，不是真实任务证明。

## 4. 5 个真实使用场景（保留）

1. amend 改 criteria 后拿旧 `criteriaRevision` 签收 → `CRITERIA_REVISION_MISMATCH`。2. 验证后工作树脏/换 branch/HEAD 变 → `WORKTREE_DIRTY`/`BRANCH_MISMATCH`/`GIT_HEAD_CHANGED`；Observation 自报与实际不符亦 fail（S23）。3. 漏提交 criterion id → `CRITERIA_UNBOUND`；Observation 缺绑定 → `CHECK_NOT_BOUND`。4. 全 story passes + 台账净后 `architectVerify:true` 写 verified → gateReport pass。5. 台账孤儿/链断 → strict fail；`status` 保持 warnings。

## 5. Options considered（r1 保留，更新）

A 复用现有宿主/社区（原生 Ralph 无独立验证；gungnir 不兼容 0.3）→ 否决。B 纯文档收口 → 不能解决代码断层。C **本 ADR r5**（确定性、0 新默认工具、0 LLM、预算 ≤415、实际 Git 对账）→ 推荐。D 8M-token 纯提示词 Stage C → 暂停/否决（O4甲）。

## 6. Consequences / Risks

- 正面：确定性拒绝过期 revision、台账不一致、criteria 未绑定、worktree 不 clean/错分支/HEAD 变化、自报与实际 Git 不一致、文件 hash 不符；0 LLM token。
- 风险：Observation/architectVerify/fresh 仍是自报→不防合谋与内存篡改；dirty worktree 可能误杀→`ignorePaths`+反馈；git 不可用→blocked 不放行；legacy 仍 pass 但无 gate 信用（误用责任在调用方）。

## 7. Acceptance & Verification / Rollback / Review / Approval

- **Implementation（2026-12-23，commit `6fbf353` + 修复 `7f8f30a`）**：已按 §D1–§D5 实现（新 `lib/state/lib/prd-evidence.mjs`、改 `lib/state/tools/prd.mjs`、`tests/state/prd-evidence.test.js` 19→24 测试 + context-budget 预算测试、模板与 ralph 双语技能）。**`npm test` 63 files / 656 tests passed**；schema **6,085 → 6,367**（净 +282 ≤415，余 133），工具 24 个。独立代码复核首轮 REVISE C1–C4 → 修复 → 复核 PASS（EV-53）。见 [实施报告](../audits/2026-12-23-phase2-adr0006-implementation.md) / EV-52。
- Rollback：新参数全部可选、旧字段不变；`evidenceContract` 只在新 PRD；不改旧数据；实现回归可 `git revert 6fbf353`。
- Review trigger：`prd.mjs`/Ralph 技能再漂移；宿主出现原生 caller 身份/只读文件授权。
- **Approval history**：2026-12-22 用户 `P4甲+S2甲` 立项；2026-12-23 X2=甲 → Critic v1 **REVISE** → r2 → Critic r2 复审 **REVISE（R1–R6）** → r3 → Critic r3 复审 **REVISE（N1–N4）** → r4 → Critic r4 复审 **REVISE（N5）** → **r5** → Critic 对 r5 复核 **PASS**（EV-51，无剩余阻断）→ **用户 2026-12-23 二次签批「批准」** → 实施 **`6fbf353`**（EV-52）→ 代码复核 REVISE C1–C4 → 修复 **`7f8f30a`** → 复核 **PASS**（EV-53）→ **Verified**。
