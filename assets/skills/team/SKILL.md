---
name: team
description: Use when the user explicitly invokes team — the lead orchestrates role-carded teammates by name on the host-native subagent surface through the five-stage pipeline, with handoff docs between stages.
metadata:
  omd-when-to-use: 'EXPLICIT INVOCATION ONLY ("use team to …", "/team …"). No keyword trigger — the word "team" in ordinary text must NOT activate this skill, and inside worker sessions the whole keyword routing table is inert. Use for parallel multi-agent execution of a decomposable task. **The runtime IS the host**: teammates (`subagent` / `subagent_fork`, nameable), messaging (`send_message`), the roster (`list_agents`), and waiting (`wait_agent`) are host-native; the `team_task_*` board and `interrupt_agent` appear only when the host mounts the matching package. omd contributes the five-stage discipline, handoff docs, and role-card routing — not a runtime.'
  omd-tier: core
---

# team

## Positioning

The runtime is the host. Run `list_agents` first to see the roster and the available tool surface, then pick primitives from this table:

| Need | Primitive | Availability |
|---|---|---|
| Create a teammate | `subagent` / `subagent_fork` (optional `name`) or `omd_delegate({ role, name })` hard-routed | Always in standard presets |
| Message a teammate | `send_message({ agent: <name>, message })` | Always; **address by name** — the name comes from `omd_delegate`'s returned `name` or from `list_agents` |
| See the roster | `list_agents` → `{ name, status, description }` rows | Always; the root agent is named `lead` |
| Wait for changes | `wait_agent({ timeout_ms })` | Always |
| Shared task board | `team_task_create/get/list/update` | Visible only when the host mounts the agent-team package **and Agent Teams / Team mode is enabled for this session** (new sessions default off); if absent, ask the user to enable Team mode in the host or explicitly fall back to the `.omd/plans/team-<slug>.md` task table |
| Interrupt a teammate | `interrupt_agent({ agent })` | **Disabled by default in built-in presets**; when absent, send a shutdown `send_message` and confirm via `list_agents` |

Naming rules: lowercase letter first, then lowercase letters/digits/hyphens, ≤32 chars; `lead` is reserved for the root; omitted names default to `agent-1`, `agent-2`, … **Name teammates explicitly at dispatch** (e.g. `reviewer`, `impl-auth`) — reports and follow-up `send_message` calls both rely on that name.

If `team_task_*` is absent from the tool surface: do not claim the native task board is in use — tell the user they can enable Agent Teams in the current host session, or say this run is using the file task-table fallback; omd never toggles host Team mode automatically.

omd contributes exactly three things:

1. **Five-stage discipline** (the pipeline skeleton in this file)
2. **Stage handoff docs** (`omd_handoff_write`/`omd_handoff_read`, fixed five-section format)
3. **Role-card routing** (`omd-agent-*` cards go through `omd_delegate`'s provider/model hard route; the card body is inlined into the teammate prompt)

## Mode lifecycle (mutual exclusion unchanged)

- **Start**: `omd_state_list_active()` first to confirm no other active mode; then `omd_state_write({ mode: "team", state: { active: true, started_at, current_phase: "team-plan", prompt_echo: <compressed ≤1200 chars>, team_name: <slug>, members: [] } })`. After every dispatch append the teammate name to `members` — the cancel protocol uses it to reach the whole team.
- **Finish**: after the whole team confirms wrap-up, `omd_state_clear({ mode: "team" })`.
- **Cancel** (`/omd-cancel` or the user says stop): for each name in `members`, `send_message({ agent, message: "shutdown" })`; confirm nothing is `running` via `list_agents`; only when `interrupt_agent` is in the tool surface, interrupt the ones that ignore it; then `omd_state_clear({ mode: "team" })`. `.omd/handoffs/` and `.omd/plans/` are never deleted.

## Five-stage pipeline

```
team-plan → team-prd → team-exec → team-verify → team-fix(≤3) → complete/failed/cancelled
```

Before each next-stage dispatch, you **must** `omd_handoff_write({ stage, sections })` (fixed five-section format) — context that lives only in the lead's conversation is lost on compaction or restart.

- **team-plan**: decompose the goal → pick teammate roles (`omd-agent-*` catalog) → lay out the task board: with `team_task_create`, create tasks (`write_scopes` marks each task's file-write boundary, `blocked_by` marks dependencies, `owner` takes a teammate name; query unassigned work with `unowned: true`); without it, write a task table into `.omd/plans/team-<slug>.md` (columns: id / owner / scope / blocked_by / acceptance criteria).
- **team-prd**: converge on acceptance criteria at the requirements level (may live in the same plans file).
- **team-exec**: dispatch in parallel with `omd_delegate({ role, name, prompt })` (card inlined, tier-routed), or `subagent({ name, prompt })` when no card applies. Teammates report via `send_message({ agent: "lead", message })`; the lead collects with `wait_agent` and steers with `send_message`. For large changes, create an isolated worktree first via the host `worktrees` service.
- **team-verify**: independent review by the `omd-agent-verifier` / `qa-tester` roles; escalate decisions with `ask_user_question` (single-answer or costly-error calls belong to the human).
- **team-fix (≤3)**: verify fails → targeted fix and re-verify; 3 rounds cap → failed.

## Collaboration discipline

- Teammates are **leaf executors**: they do not orchestrate or re-dispatch (leaf-guard mechanically hides orchestration tools via `tools.restrict`).
- Exactly one static tier evaluation before dispatch (see the `omd_delegate` tool description); off-table roles fall to the session default tier.
- The task board (or plans task table) is the single authority: with a board, claim via `team_task_update` CAS (carry `expected_revision`) and attach evidence on completion.
- Teammate reports all go through `send_message` (progress / blocker / done / question), signed with each teammate's own name.
- Before the terminal state: `list_agents` to confirm every teammate is `inactive`; with a board, `team_task_list` to clear it (complete the done, delete the abandoned).
