# ADR-0006 r5 Phase 2 实施报告（2026-12-23）

- **状态**：**Verified**（用户 2026-12-23 二次签批「批准」后实施；独立代码复核首轮 REVISE C1–C4 → 修复 → 复核 **PASS**，EV-53）。初始代码提交 **`6fbf353`**，修复 **`7f8f30a`**（前序文档提交到 `8ffef14`）。
- **范围**：只做 ADR-0006 r5 的 Evidence Contract Layer 1；未安装任何宿主、未跑真实 PTC/HOST 探测、未发版。
- **测试**：全量 `npm test` → **63 files / 656 tests passed**（初始 631；新增 `tests/state/prd-evidence.test.js` 24 tests（初版 19 + C1–C4 回归 5）+ context-budget 1 测试）；`npm test` 含静态 0-LLM 断言与 schema 门。
- **Schema 预算**：`sumToolSchemaChars(默认 24 工具)` **6,085 → 6,367**，净增 **282 chars**（≤415，余 133）；`omd_*` 工具仍 24 个，未新增默认工具；`prd_check` 545（291→545）、`prd_status` 228（200→228）；4 个可选参数全部上线，`strict` 未加 describe。
- **证据**：EV-52（初始实现）、EV-53（代码复核 C1–C4 + PASS）；[代码复核卡](2026-12-23-phase2-adr0006-code-review.md)。

## 1. 改动文件

| 文件 | 内容 |
|---|---|
| `lib/state/lib/prd-evidence.mjs`（新） | `validatePrdLedger`（顺序重放）、`parseEvidenceContract`、`criteriaRevisionOf`、`snapshotIdentity`/`sameSnapshotIdentity`、`observationPath`（sha256(storyId)）、`collectGitSnapshot`（固定 argv，execFile 无 shell / timeout / maxBuffer，可注入 execGit）、`checkDefinitionError`、`checkObservationEnvelope`、`evaluateObservationCriteria`、`hashRepoFile`、`verdictFromViolations` |
| `lib/state/tools/prd.mjs` | 4 个可选 schema 字段（`criterionIds` / `criteriaRevision` / `architectVerify` / `strict`）；legacy 完全保留；strict `prd_check`：重放台账、校验 check、读 Observation v1、实际 Git 核对、写 verification snapshot、清/绑 `architectVerified`；`prd_amend` 增 criteriaRevision+1/删 check/清状态；`prd_uncheck` 清状态；`prd_status({strict:true})` 返回 `gateReport`；export `buildGateReport` |
| `tests/state/prd-evidence.test.js`（新） | 24 tests（初版 19 + C1–C4 回归 5），覆盖 S1–S31 主链（见 §3）；含真实临时 git repo（init/commit/switch/detach） |
| `tests/lib/context-budget.test.js` | 新增 1 条 Phase 2 预算测试：`sumToolSchemaChars - 6085 ≤ 415` |
| `assets/templates/prd-template.json` | 增加 strict 示例 `evidenceContract`、`criteriaRevision`、criterion `check` |
| `assets/skills/ralph/SKILL.{zh,}.md` | 只改正文（frontmatter 未动，技能目录净增 0）：strict 模式、Observation v1、criterionIds/criteriaRevision、architectVerify 自报边界、amend 后 check 重建、签字失效；`docs/context-budget` 全绿 |
| `README.md` | 测试徽章/正文 631→651→656；files 62→63 |

## 2. 实现要点（与 ADR r5 对齐）

- **strict 开关**：PRD 顶层 `evidenceContract.version===1`；`expectedBranch` 必填；`ignorePaths` 字面相对路径（无 glob/绝对/..）；非法 → blocked `BLOCKED_CONFIG_INVALID`；无 `evidenceContract` 才是 legacy。legacy 旧四字段 `prd_check` 仍 `{ok:true}`，但 `architectVerify:true` → blocked `BLOCKED_LEGACY_UNVERIFIED`。
- **criteriaRevision**：story 级整数，缺省从 `max(acceptanceCriteria[].revision,1)` 派生；每次成功 `prd_amend` +1 并写回；strict `prd_check` 要求入参相等。
- **strict `prd_check`**：`validatePrdLedger(strict)` → criteriaRevision → criterionIds 全集合 → 每条 criterion `check` 合法（缺/错 → blocked `BLOCKED_CHECK_UNSPECIFIED`；非法声明路径在声明期也 blocked）→ 读 Observation v1（缺 → `BLOCKED_OBSERVATION_MISSING`；坏 JSON → `BLOCKED_OBSERVATION_INVALID`；信封 criteriaRevision 不符 → fail `OBSERVATION_REVISION_MISMATCH`）→ 同一锁内取实际 Git（fixed argv、无 shell、5s timeout）→ 实际 HEAD/branch/dirty 与 Observation 对账，同时重算 file SHA-256（repo root 约束，realpath 防逃逸）→ 任一 F 类 fail，否则 blocked，否则通过。
- **snapshot & 签字**：成功写 `story.verification = {criteriaRevision, criterionIds, gitHead, branch, worktreeClean:true}`；快照身份 = `{gitHead, branch, criteriaRevision, criterionIds}`（criterionIds 排序比较）。身份变化时先清 `architectVerified` / `architectVerifiedAgainst`；`architectVerify:true` 写 `architectVerifiedAgainst = 当前 identity`；`gateReport.pass` 要求两者匹配。`uncheck`/`amend` 删除 verification 与签字。
- **amend**：strict 下成功 amend 会 `delete c.check`、`criteriaRevision+1`、清 verification/architectVerified；必须从 PRD JSON 写回新 check 才能再 strict check（无新工具/schema 成本）。
- **gateReport**：`omd.gate-report.v1`，`prd_status({strict:true})` 返回 `gateReport`；`buildGateReport(prd,{now,snapshot,snapshotCode})` 是导出离线入口（实现签名按实际 Git snapshot 传入）；三态 fail>blocked>pass；`GIT_HEAD_CHANGED` 只在这里比较旧 snapshot 与当前 HEAD；`generatedAt` 用注入 `env.now`；无副作用不写文件。
- **Observation path**：`.omd/prd/observations/<topic>/<sha256(storyId)>.json`（小写 hex，规避 Windows 保留名/大小写碰撞）。envelope/字段见 `checkObservationEnvelope`。
- **compat**：旧 `tests/state/prd.test.js` 全部通过；`status()` 默认 `warnings[]` 仍按旧逻辑返回（warnings 仍是旧实现，`strict:true` 才走 `validatePrdLedger` 的 gateReport）。

## 3. 验收测试（新增 19 条，文件 `tests/state/prd-evidence.test.js`）

- S1/S2：strict check pass → gateReport blocked → architectVerify:true → pass；verification/architectVerifiedAgainst 存在。
- S3–S5：criteriaRevision mismatch；criterionIds 漏项/重复 → unbound。
- S6/S23：实际 dirty / Observation 自报 dirty → WORKTREE_DIRTY。S7：短名 branch feature/x 不符 rejected，改 expectedBranch+branch 后 accepted。
- S8–S10：stale revision、untrusted (worker/fresh=false)、exit mismatch。S11/S28：file SHA-256 重算（Observation actualHash 说谎仍通过/不符即 ARTIFACT_MISMATCH）；声明非法路径 → BLOCKED_CHECK_UNSPECIFIED；缺文件 → ARTIFACT_MISMATCH。
- S12/S16/S24：validatePrdLedger 纯函数——A→B→A→C 与无 amendment 合法；orphan/chain/final/missing(strict only)/duplicate 各码。
- S13：architectVerify:true 有 story passes:false → STORY_NOT_PASSED；S14/S30/S30b：uncheck 清签字/verification；HEAD change → gateReport fail GIT_HEAD_CHANGED；fresh check 成功并清旧签字、gateReport blocked；重新 architectVerify → pass。
- S15/S31：strict amend 清 check/verification/architectVerified、criteriaRevision+1；未补 check → BLOCKED_CHECK_UNSPECIFIED。S17/S18：git 不可用、无 HEAD、detached HEAD blocked。
- S19/S29：路径含空格/中文；storyId `*`/`CON`/`A`/`a`/`x/y`/`..` 文件名 sha256 各异且在 observations 目录内。S20：semanticGap / unstable / injection / blockedReason / manual 未审 blocked；S21/S25/S26：缺/坏 observation、缺 check、invalid evidenceContract blocked；S22：注入 now，generatedAt 稳定；S27：Observation criterionId:null → CHECK_NOT_BOUND；S28a/b 归类。
- 静态 0-LLM 断言：`lib/state/lib/prd-evidence.mjs` 不含 LLM/network 导入。

## 4. 已知边界 / 说明

- 未安装或修改任何宿主 DSH（遵守用户 Y3=丙；本轮无需临时安装）；未重跑 HOST-004 PTC。
- 仍是**流程性 attestation**：`architectVerified` 可被任何能调用工具者自签、`verifierFreshContext`/`ranBy` 是 Observation 自报；`Observation v1` 由独立 verifier/采集器写（本实现定义合约、读与校验；没有内置 CLI 采集器/模型自动生成）。
- **C4 修复后**：`prd_status({strict:true})` 的 `gateReportNow` 会重新读取当前 Observation 并调用 `evaluateObservationCriteria`、并入 violations 重算 verdict。导出的离线 `buildGateReport` 仍只是「已存 verification snapshot + 当前 Git」的 snapshot 摘要，**不重读 Observation**，不要直接拿它当最终 gate（Critic 非阻断建议）。
- 旧 `status()` 的 warnings 保留旧逻辑（历史兼容，不升级为 strict 失败）；strict 以 gateReport 为准。
- 未提交/未跟踪的根 `optimization/` 仍是原始输入快照。

## 5. 提交

- 代码+测试+stocks/template：`6fbf353 feat(prd): implement ADR-0006 r5 Evidence Contract Layer 1`。
- 记分文档 EV-52/登记/ADR 状态为随后的 docs commit。


## 6. 代码复核修复（EV-53）

独立 Critic 对 `6fbf353` 的只读复核：首轮 **REVISE（C1–C4）** → 修复提交 **`7f8f30a`** → 第二轮 **PASS（无剩余阻断）**。

| # | 修复 |
|---|---|
| C1 | `parsePorcelainZ` 保留 `{xy,path}`；`collectGitSnapshot` 只过滤 `xy==='??'` 的忽略 untracked；tracked `.omd` 文件修改仍 dirty |
| C2 | strict `prd_amend` 改任何字段前拒绝空/全空白 `reason`/`evidence`（throw、不写文件） |
| C3 | strict `prd_check` 空 `acceptanceCriteria` / 空 `criterionIds` → fail `CRITERIA_UNBOUND`；`buildGateReport` 空 stories → `BLOCKED_CONFIG_INVALID`、空 criteria → `CRITERIA_UNBOUND`；不可归属 ledger 违规进顶层并保留 |
| C4 | `gateReportNow` 重新读取当前 Observation（envelope / expectedBranch / actual Git 对账 / `evaluateObservationCriteria`），合并去重后重算 row/top verdict；`buildGateReport` 导出仍 snapshot-only |
| 非阻断 | `blockedReason:''` 判 invalid；`hashRepoFile` 的 `..name` 前缀误拒修正 |

第二轮 Critic 自己复跑 `npm test` → **63 files / 656 tests passed**，schema 6,367（+282 ≤415）不变，24 工具。新增 5 条 C1–C4 回归测试。详见 [代码复核卡](2026-12-23-phase2-adr0006-code-review.md)。

## 7. 提交补充

- **`7f8f30a`** `fix(prd): close C1-C4 from independent Phase 2 code review`（代码 + tests + README 656）。
- 随后 docs commit：EV-53、代码复核卡、状态 Verified。
