# 独立 Critic 对 ADR-0006 r5 Phase 2 实现的代码复核（2026-12-23）

- **最终裁决：PASS**（C1–C4 均已关闭；无剩余阻断）
- 评审者：独立 subagent `critic-adr0006`；只读；第一轮自己跑了 `npm test`（63 files / 651 tests passed），第二轮复跑 **63 files / 656 tests passed**；未改文件。
- 对象：`6fbf353`（初始实现）+ **`7f8f30a`**（C1–C4 修复）；ADR-0006 r5 / EV-51；budget 6,367（+282 ≤415），工具 24 个，schema 未变。

## 第一轮：REVISE（C1–C4）

| # | 阻断 | Critic 复核状态 |
|---|---|---|
| C1 | `ignorePaths` 掩盖 tracked 改动（parsePorcelainZ 丢弃 XY） | **已关闭**：`parsePorcelainZ` 保留 `{xy,path}`；只对 `xy==='??'` 且命中 ignore 的 untracked 条目过滤；tracked 一律 dirty。独立复测 tracked `.omd/tracked.txt` 修改后 dirty=true |
| C2 | strict `prd_amend` 先 validate 旧台账、后 push 可能写空 reason/evidence 的坏 amendment | **已关闭**：strict amend 修改前拒绝空/全空白 reason、evidence（throw，PRD 字节不变）；正常 amend 仍可用 |
| C3 | 空 criteria / 空 stories 可空泛 pass；不可归属 ledger 违规丢失 | **已关闭**：strict `prd_check` 对空 acceptanceCriteria/空 criterionIds→fail `CRITERIA_UNBOUND`；buildGateReport 对空 stories→`BLOCKED_CONFIG_INVALID`；空 acceptanceCriteria→`CRITERIA_UNBOUND`；不可归属 ledger 违规进顶层；gateReportNow 保留 base violations |
| C4 | gateReport 不读取/不重新校验当前 Observation（改 semanticGap/删除仍 pass） | **已关闭**：`gateReportNow` 对每个 story 重新读当前 Observation（`observationViolationsForGate`：envelope、expectedBranch、actual Git HEAD/branch/dirty 对账、`evaluateObservationCriteria`），合并去重后重算 row/top verdict。独立复测：semanticGap→blocked `BLOCKED_SEMANTIC_GAP`；删除→`BLOCKED_OBSERVATION_MISSING`；恢复→pass |

修复 commit：**`7f8f30a`**。新增 C1–C4 五条回归测试；`npm test` **63 files / 656 tests passed**；schema 6,367（+282≤415），24 工具，legacy 与 `generatedAt` 固定性未退化。

## 第二轮：PASS

- C1–C4 均实质关闭，无新的阻断问题；旧 S1/S2/S22/S30 测试仍通过。
- 非阻断小修（`blockedReason:''` invalid、`..name` 路径前缀）也正确落地。
- **无剩余阻断项。**

## 非阻断建议（留待后续，不影响 verified）

- `buildGateReport` 作为导出离线入口仍是 snapshot 摘要（不重读 Observation）；只有 `prd_status({strict:true})->gateReportNow` 做 C4 的当前 Observation 重验。建议未来让离线入口也接收/校验 observations，或文档明确它只是摘要。
- `observationViolationsForGate` 在 Git 不可用（`snap.ok===false`）时跳过 criteria 评估 → 该分支只保留 blocked Git，不呈现 Observation 内的 F 类；可在后续统一 fail>blocked 并加组合测试。
- `checkObservationEnvelope` 未把 worktree.revision 强制 40hex（错值会落 `OBSERVATION_REVISION_STALE`）；不造成误 pass。
- 建议补：base F + Observation blocked、base blocked + Observation F 组合、重复 story id、同身份重跑保留签字显式断言。
