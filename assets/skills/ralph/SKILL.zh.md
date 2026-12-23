---
name: ralph
description: PRD 驱动的 fresh-agent 持久循环——逐轮迭代直到所有 story 带命令证据通过、且独立 verifier 评审签字
metadata:
  omd-when-to-use: '任务需要跨多轮、有证据兜底的保证完成。仅限显式调用（"ralph: <任务>"、"用 ralph 做…"）；只能由 direct human 在主会话启动。一次性 quick fix 或从想法到代码的自治流水线不要用本模式（后者用 autopilot）。'
  omd-tier: core
---

# ralph

<Purpose>
ralph 是构建在 dsh 原生 `ralph` 工具之上的 PRD 驱动持久循环：每一轮都是一个没有对话记忆的 fresh agent，共享工作区就是长期记忆，轮次之间只有一份有界的结构化报告流转。循环跑到结构化 PRD 里**每一条** story 都 `passes: true`（有原始命令证据背书）、且独立 verifier subagent 签字（`architectVerified: true`）为止。本文档是按 dsh 语义对 OMC ralph skill 的重写——没有 Stop hook，没有同上下文续跑。
</Purpose>

<Hard_Constraints>
- **只能主会话启动，且必须是 direct human 要求。** `ralph` 工具拒绝非人类与 subagent 权限。禁止在 subagent、workflow 或另一模式内部启动 ralph。
- **前台阻塞。** ralph 循环运行期间主会话不能交互做别的事。若 goal 续跑或另一模式 active，先读状态，然后拒绝并如实报告。
- **MVP 模式互斥**——不做 linked team/autopilot 组合。
</Hard_Constraints>

## Step 1 — PRD 准备（调用 ralph 工具之前）

1. **先读状态**：`omd_state_read({ mode: "ralph" })` + `omd_state_list_active({ cwd })`。另一模式 active 则拒绝；发现 stale 的 ralph PRD 则走下方 stale 协议。
2. **创建/精炼结构化 PRD**（下称 prd.json），位置 `.omd/prd/<topic>.json`，从模板 `assets/templates/prd-template.json` 起步。PRD 是结构化 JSON，不是 markdown 勾选清单。每条 story 字段：
   - `passes: boolean` —— 完成声明；只准在有证据时置位。
   - `acceptanceCriteria: [{ id, text, revision }]` —— 具体、可验证，每条对应一个可执行检查。**禁止泛化条目**（"implementation is complete" 之类）：启动循环前必须把脚手架条目改写成任务专属的验收标准。
   - `architectVerified: boolean` —— 独立评审签字。循环自身**永远不得**设置此字段；只有 Step 3 的 verifier pass 能置位。
   - `criteriaRevision` / 单条 criterion 的 `revision` —— 完成声明绑定验收标准版本，让"改完标准再宣称完成"可被检测。
   - `criterionAmendments[]` —— 修订台账（见下）。
   - `evidenceContract`（PRD 顶层，可选）—— 设 `{"version":1,"expectedBranch":"<branch>"}` 才启用 strict Evidence Contract（ADR-0006 r5）。strict 下每条 criterion 还要有 `check`：`{kind:"command",target,expectedExit}`、`{kind:"file",target,expectedHash:"sha256:…"}` 或 `{kind:"manual",target}`；`criteriaRevision` 是 story 级整数，criterion 成功修订后 +1。启用前先读 ADR-0006 r5。
3. story 按依赖排序；每条 story 应能在一轮左右完成。
4. `.omd/prd/progress.txt` 不存在则初始化。

## Step 2 — 启动循环

```
ralph(objective = "<PRD 路径> + 完成判据 + 证据契约", maxRounds = <上限>)
```

- `maxRounds` **必须设置**——它是熔断器；触顶即停，并报告剩余 story。
- objective 文本必须指示每一轮：
  1. 读 PRD 与 `progress.txt`；取优先级最高且 `passes: false` 的 story。
  2. 实现它（需要时经 `subagent` 委派 `omd-agent-executor`；独立工作背景并行）。
  3. **证据契约**：运行该 story 的验证命令，把**原始输出**写进本轮交接报告。没跑过检查就不得置 `passes: true`——无 evidence 的 `omd_prd_check` 调用会被工具拒绝。
  4. 通过 `omd_prd_check` 标记完成（结构化 PRD 操作——优先于手改 JSON）。**strict PRD**：先由独立 verifier 写 `.omd/prd/observations/<topic>/<sha256(storyId)>.json`（Observation v1，schema 见 ADR-0006 r5）；`omd_prd_check` 需传 `criterionIds`（恰好当前全部 id）与 `criteriaRevision`。缺 observation、工作树脏、branch 不符、revision 过期 → 工具拒绝；不得把 worker 自报当 verifier 证据。
  5. 追加 `.omd/prd/progress.txt`：实现了什么、改了哪些文件、留给后续轮次的经验与代码模式。

## 验收标准修订

当实测证明某条 criterion 在经验上为假，**不得**静默删除或弱化它。走 `omd_prd_amend` 修订：

- 原 criterion 逐字保留进 `criterionAmendments[]`，附 `kind`（`replaced` | `superseded`）、`reason`、有界 `evidence`；`authority` 可选（默认 `user`）；时间戳由工具自动记录（`at` 字段）。
- strict 下缺 evidence/reason 的修订 → `LEDGER_MISSING_FIELD`。台账按 amendment 数组顺序重放（允许 A→B→A→C；无 amendment 的 criterion 合法），严格模式的矛盾台账 fail-closed；`omd_prd_status()` 不传 `strict` 时保留旧 warnings。
- **strict 的 amend 使旧 `check` 失效并被删除**；必须随后在 PRD JSON 写回新的合法 `check`，否则 strict `omd_prd_check` 返回 `BLOCKED_CHECK_UNSPECIFIED`。完成检查只验证 ACTIVE 标准。这不是削弱目标的工具：它存在是为了让"实测与计划不一致"朝实测一侧收敛，同时循环不松手。

## Step 3 — 独立评审（全部 story passes 之后）

当每条 story 都 `passes: true`，由**主会话** spawn 一个 `omd-agent-verifier` subagent 对照 PRD 验收标准做独立评审——天然不同上下文，这正是意义所在：

- verifier 重跑证据命令、逐条核对 criterion；笼统的"看起来做完了"式结论无效。
- **通过**：用 `omd_prd_check({ …, architectVerify: true })` 置 `architectVerified:true`（要求全部 story passes + 台账零违规；这是**流程自签、不防伪造**），然后按状态契约完成收尾。
- **拒绝**：修复发现项后再请 verifier 复验。拒绝不是停止条件。HEAD/branch/criteriaRevision 变了、fresh check 后会清掉旧签字，必须重新 `architectVerify:true`；`omd_prd_status({strict:true})` 返回 `gateReport`（`omd.gate-report.v1`，pass/blocked/fail）。

MVP 说明：单一 verifier pass 是底线。分层评审深度与强制 deslop pass 推迟到后续里程碑（与 OMC 的刻意分歧，如实记录）。

## stale 检测与和解

- PRD/状态超过 **2 小时**未动（`staleAfterMs: 7200000`）即 stale。异常退出（崩溃、强杀、取消）后重启时，输出 `[STALE PRD WARNING]`，附未完成 story 数与 last-touched 时长——向用户报告，**绝不自动续跑**。
- 仅当 story 配置的 `observableChecks`（`fileExists` / `fileContains`）**全部通过**，才允许自动和解为 `passes: true`。和解的 story 保持 `architectVerified: false`，仍须 verifier 签字。
- 每次和解决定追加进 `.omd/prd/reconciliation.jsonl`——审计日志是契约的一部分。

## progress.txt

跨迭代记忆：改了哪些文件、发现的代码库模式、不要再犯的错误。每轮追加；每个 fresh 轮次先读它。它替代 fresh 轮次所没有的对话记忆。

## 停止条件

- 全部 story `passes: true` + verifier 批准 → **收尾沉淀检查点**（见下）→ 完成（按状态契约清理）。
- 达到 `maxRounds` → 停止；报告剩余 story 及其证据状态。
- 根本性阻塞（缺凭据、需求不清、外部服务宕）→ 停止并报告。
- 用户说停 → 取消语义：清状态；PRD、progress.txt、reconciliation.jsonl 保留。

## 收尾沉淀检查点（显式记忆沉淀——替代 OMC hook 自动 learner）

dsh 没有 session-end hook。完成清理前必须显式沉淀一次：耐久项目事实 → `omd_memory_set`；可复利知识（progress.txt 里「不要再犯的错误」类条目尤其要看）→ wiki add 或 notepad priority；暂态进度不沉淀。无沉淀项时显式声明，不许静默跳过。

## 降级

`ralph` 工具不可用 → goal 驱动循环（`create_goal` + 每轮推进一条 story，PRD/证据契约不变）。goal 也不可用 → 纯 PRD + 用户人工推进。降级首次进入时显式告知一次。

## 状态契约

**调用形状约定**：`cwd`/`sessionId` 已从当前会话自动派生——无需传（仅多仓/worktree 锚显式传 `cwd`）；模式字段嵌套在 `state` 键下。

- **开始**：`omd_state_write({ mode: "ralph", state: { active: true, started_at: <ISO 8601>, current_phase: "execution", prompt_echo: <压缩 ≤1200 字符>, max_rounds: <上限>, prd_path: ".omd/prd/<topic>.json" } })`。状态文件：`.omd/state/sessions/{sessionId}/ralph-state.json`。
- **阶段转换**：每个轮次边界、每次阶段变化都更新 `state` 内的 iteration/进度字段。
- **完成/取消**：`omd_state_clear({ mode: "ralph" })`。`.omd/prd/` 下的一切（PRD JSON、progress.txt、reconciliation.jsonl）**保留**，供审计与恢复。
- **异常退出**：状态与 PRD 留在盘上；stale（>2h）状态只报告不自动续。
- **MCP server 挂了**：用普通文件工具对 `.omd/` 做同样的读写，并显式说明。
