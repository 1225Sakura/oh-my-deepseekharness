---
name: cancel
description: Use when canceling any active omd mode (autopilot, ralph, team, ralplan, deep-interview) — cancelomd/stopomd — and cleaning up mode state.
metadata:
  omd-when-to-use: Triggered by the `cancelomd` / `stopomd` keywords or the `/omd-cancel` command; also when the user says stop while a mode is active, or when a mode finished and needs proper state cleanup. Deliberately does NOT match bare "cancel"/"stop" to avoid false triggers in everyday language.
  omd-tier: core
---

# cancel

Intelligent cancellation that detects and cancels the active omd mode. Cancel has special status in the keyword routing table: it is matched only by `cancelomd` / `stopomd` or `/omd-cancel`, can fire exclusively in any mode, and cannot be disabled.

## What it does

Auto-detects which mode is active and cancels it in dependency order:

1. **team** (graceful shutdown first — teammates must be released before state cleanup)
2. **autopilot** (goal pause — progress preserved for resume)
3. **ralph** (loop stop)
4. **ralplan** (consensus planning session)
5. **deep-interview** (interview session)

## Usage

```
/omd-cancel            # or say: cancelomd / stopomd
/omd-cancel --force    # clear every session's mode state (full workspace reset)
```

> Extra arguments such as `--force` are passed through verbatim into the cancel follow-up. The goal pause itself runs **directly in the command handler** (the same path as the host's `/goal pause`); the follow-up turn only does what needs the model.

## Implementation steps

### 1. Parse arguments

`--force` / `--all` → force mode (clear all sessions' state, not just the current one).

### 2. Detect active modes

- Call `omd_state_list_active` to enumerate `.omd/state/sessions/{sessionId}/…` and find every session with active modes.
- For each session (or just the current one in default mode), call `omd_state_get_status` to learn which mode is active and its phase.
- State files are the single source of truth — never infer "a mode is running" from conversation vibes.

### 3. Cancel per mode

#### team active

Follow the team shutdown protocol (spec §3.4):

1. Read team state (`omd_state_read({ mode: "team" })`) for `members` (the teammate-name list); if empty, fall back to `list_agents` and take every non-`lead` row.
2. For each name, `send_message({ agent: <name>, message: "shutdown" })`; idle/ready teammates wake on the message.
3. Wait for confirmations. Because dsh is message-driven (no timer face), confirmation is event-driven: process responses as they arrive at the next model step; do not busy-poll.
4. `list_agents` to confirm no member is still `running`; only when `interrupt_agent` is in the tool surface (built-in presets disable it by default), `interrupt_agent({ agent: <name> })` any member that ignores shutdown.
5. Only after all members are confirmed stopped or interrupted: `omd_state_clear({ mode: "team" })`.
6. Record unresponsive members in the cancellation report.

#### autopilot active

1. Pausing the goal depends on the **turn kind**: in a human turn (triggered by the `cancelomd` / `stopomd` keywords) → `get_goal` for goal_id/revision → `update_goal(action="pause")`; in the `/omd-cancel` follow-up turn (not a human turn) → the goal was already paused by the command handler (the command echo `goal：…` is authoritative), so **do not call any goal write tool** (the host's `requireDirectHuman` rejects create/pause/resume/edit) — only `get_goal` to confirm phase=paused; if the echo says the goals service is unavailable and `get_goal` still shows active, tell the user to run `/goal pause`. Plans/specs stay on disk for resume (OMC resume semantics).
2. `omd_state_clear({ mode: "autopilot" })`.
3. Report: "Autopilot cancelled at phase: {phase}. Progress preserved for resume — re-running autopilot continues from the preserved plans."

#### ralph active

1. `omd_state_clear({ mode: "ralph" })`. The ralph tool's foreground loop ends with the current round; `maxRounds` and the PRD stay intact.
2. `.omd/prd/` artifacts (prd.json, reconciliation.jsonl, progress.txt) are preserved — a later ralph invocation resumes from them after stale-check.

#### ralplan active

`omd_state_clear({ mode: "ralplan" })`. The consensus plan under `.omd/plans/ralplan-<slug>.md` is preserved.

#### autoresearch active

1. If the loop is goal-backed: same turn-kind split as autopilot — human turn `get_goal` → `update_goal(action="pause")`; `/omd-cancel` follow-up turn calls no goal write tool (the goal was paused by the command handler).
2. `omd_state_clear({ mode: "autoresearch" })`.
3. Audit artifacts under `.omd/autoresearch/` and `.omd/logs/autoresearch/` are preserved — resumable later after stale-check.

#### deep-interview active

`omd_state_clear({ mode: "deep-interview" })`. Any spec under `.omd/specs/` is preserved; if no spec was crystallized yet, the interview transcript in state is discarded — note this in the report.

#### No active modes

Report: "No active omd modes detected. Use `--force` to clear all session state anyway."

### 4. Always preserved

Regardless of mode or flags, these are NEVER deleted:

- `.omd/plans/` (autopilot specs, ralplan consensus plans)
- `.omd/specs/` (deep-interview specs)
- `.omd/prd/` (ralph PRDs, reconciliation log, progress.txt)
- `.omd/handoffs/` (team stage handoffs)
- `.omd/checkpoints/` (compaction-recovery snapshots)
- `.omd/notepad.md`

Cancel removes **mode state only** — resume depends on the preserved artifacts.

### 5. Report

Emit a structured cancellation report:

```
Cancelled:
- {mode}: {what was done — goal paused / teammates shut down M of N / state cleared}
Preserved:
- {artifact paths that remain for resume}
Warnings:
- {unresponsive teammates, failed clears, stale-state notes}
```

## Messages reference

| Mode | Success message |
|---|---|
| team | "Team cancelled. {M}/{N} teammates confirmed shutdown; state cleared." |
| autopilot | "Autopilot cancelled at phase: {phase}. Progress preserved for resume." |
| ralph | "Ralph cancelled. PRD and progress preserved under .omd/prd/." |
| ralplan | "Ralplan cancelled. Consensus plan preserved under .omd/plans/." |
| deep-interview | "Deep interview cancelled. {Spec preserved | No spec was written; transcript discarded}." |
| force | "All omd mode state cleared. Plans, PRDs, handoffs and checkpoints preserved." |
| none | "No active omd modes detected." |

## Degradation

If the MCP server is unavailable, perform the same detection and clearing with plain file tools against `.omd/state/sessions/{sessionId}/*-state.json` and say so explicitly. If `update_goal` is unavailable while an autopilot goal exists, clear the state file and tell the user the goal may still be armed — they can pause it from their side.

## State Contract (状态契约)

**Call shape convention**: `cwd`/`sessionId` are auto-derived from the current session — do NOT pass them (only pass `cwd` for multi-repo/worktree anchors).

Cancel is the cleanup endpoint of every mode's contract: it reads state (`omd_state_list_active({ cwd })` / `omd_state_get_status({ cwd })` / `omd_state_read({ mode })`), performs the mode-specific graceful stop (goal pause for autopilot, shutdown protocol for team), then `omd_state_clear`s the affected modes. It writes no new mode state itself. Artifact directories under `.omd/` are preserved in all paths.
