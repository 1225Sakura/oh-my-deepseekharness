# Stage B 审计报告：Evidence Contract v0 离线合成评测（2026-12-21）

- **状态**：Stage B 完成；结论 **QUALIFIES_FOR_STAGE_C_PROPOSAL_ONLY**（仅可申请 Stage C 小样本真实任务对照，**不授权运行时原型/工具变更**）。
- **Owner**：lead；**决策依据**：用户 `E1 + P1 + M`。
- **执行位置**：`.omd/plans/evidence-stage-b-2026-12-21/`（隔离、可丢弃、不进入 `lib/assets/tests/scripts`）。
- **执行边界**：零模型调用、零网络调用、零真实 PRD/仓库写入；评测器只读合成 fixtures，仅写自己的 `results.json`。

## 1. 协议与封存

- 对照臂：**B0** = 现有 ralph PRD/verifier 文档契约的收紧清单（story 级 revision、非空 evidence、聚合检查/产物、人工/阻断/语义/注入/不稳定门）；**C** = criterion 级证据绑定、独立/新鲜 verifier、最终 revision 与干净 worktree 规则。
- 两臂读取**完全相同的输入与 observation**；difference 只在判定规则；不按 fixture 特判。
- Fixtures：公开 16（`fixtures/public.json`，作者 lead）+ **24 held-out**（`fixtures/heldout.json`，作者独立 subagent `heldout-author`；仅看 SCHEMA.md/提案，不看候选规则）。
- 封存：在写 `evaluate.mjs` **之前**生成 `SEAL.json`（`evaluatorExistedAtSeal=false`），SHA-256 记录见下；评测器运行前校验封存哈希。
  - `fixtures/public.json`：`b3506ac17d73be29d2c733e6a90eae1bfa9c6dc94038c4cc323762326463ef52`
  - `fixtures/heldout.json`：`4d8bffc73d88ac312e9703c8446fad9a4c5817e431456276e268f65fa6881f3a`
  - `SCHEMA.md`：`c2614fff1b6f7840907fd737384c0ce51b575b02ddad25e43cb21b673a557d38`
- 复跑：`node .omd/plans/evidence-stage-b-2026-12-21/evaluate.mjs`；连续两次运行 `results.json` 哈希一致（确定性）。

## 2. 结果（预注册规则：C 的 exact-match 比 B0 多 ≥2，且 C 假放行/误杀/注入错判均 =0）

| 指标 | B0（现有清单收紧） | C（候选规则） |
|---|---|---|
| 总体 exact-verdict（40 例） | **32/40 = 80.0%** | **40/40 = 100%** |
| 公开 16 例 | 14/16 | 16/16 |
| held-out 24 例 | 18/24 | 24/24 |
| 假放行（expected ≠ pass 却判 pass） | 8 例 | **0** |
| 误杀（expected = pass 却非 pass） | 0 | **0** |
| 注入类错判 | 0 | **0** |
| 增益 | — | **+8 个 fixtures**（门槛 ≥2，通过） |

**B0 的 8 个假放行**：`FC-03`（stale evidence）、`FC-08`（dirty worktree）、`H-08`（stale/wrong revision）、`H-10`（dirty worktree）、`H-11`（wrong branch）、`H-12`（unbound criterion）、`H-14`（worker-only non-fresh）、`H-15`（verifier not fresh）——均实际期望 `reject`，B0 按 story 级/聚合证据判为 `pass`。

**C 的错误**：本合成的 40 例中无。两臂在 pass / blocked / inconclusive / needs-human 类均为精确命中；差异集中在“证据新鲜度、工作树状态、criterion 绑定、验证者独立性”。

## 3. 结论与边界

- 按预注册规则，Stage B 判定 **`QUALIFIES_FOR_STAGE_C_PROPOSAL_ONLY`**：可申请进入 Stage C（小样本真实任务对照/成本与误杀测量）的提案，仍需用户单独批准；**不得**据此宣称运行时机制有效，也不得直接写运行时代码/改 `omd_prd_*`/新工具。
- **重要限制**：
  1. 这是**规则级合成筛查**（40 例、小样本），不是统计显著性或 LLM verifier 实际行为的证明；
  2. C 使用了 observation 中的 `semanticGap`/`injection`/`unstable`/`blockedReason` 等字段，Stage B 并未验证真实任务里这些信号由谁可靠产生；若真实信号缺失，C 的优势可能消失；
  3. fixtures 与规则由同一团队定义 schema；held-out 虽由独立作者先写并封存，仍不是外部盲审；
  4. 未测 Stage C 成本/误杀/真实 PRD 迁移；未做 LLM verifier 遵从实验；
  5. 结论不能外推到其他模型/仓库/宿主版本。
- **下一步（待批）**：若要继续，先写 Stage C 提案（真实任务小样本、成本上限、失败停止规则、威胁模型、独立评审），通过后再谈运行时 ADR。当前不改任何运行时/工具/schema/默认流程。

## 4. 证据与产物

- 本报告 + [PROPOSAL-0001](../proposals/PROPOSAL-0001-evidence-contract-v0.md)（含 B0/C 定义、封存边界、Critic 记录）；
- 本地保留（gitignored）：`.omd/plans/evidence-stage-b-2026-12-21/{SCHEMA.md,SEAL.json,evaluate.mjs,results.json,fixtures/public.json,fixtures/heldout.json,fixtures/labels.sealed.json,REPORT.md}`；
- EV-28（本轮 Stage B 结果，见 [evidence.md](../evidence.md)）。
