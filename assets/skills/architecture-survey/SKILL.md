---
name: architecture-survey
description: Use when surveying module structure for shallow modules, assumption seams, and misplaced logic — reports ranked candidates with evidence only, never refactors.
metadata:
  omd-when-to-use: 每隔数天活跃构建后、一批 ticket 落地后，或仓库「比上周更难改」时做周期性架构盘点；只产出排序候选，不动手修。
---

**A surveyor charts the reef; the captain decides whether to dredge.** The survey reads the water, reports what it found with evidence, and stops. It is the maintenance twin of the analyze channel: analyze answers one deep question with a confidence-graded verdict; the survey answers "where is this repo getting harder to change, and what would deepen it" — periodically, and in ranked bulk.

## When to survey

- Periodically — every few days of active building, or after a batch of tickets lands.
- Out of turn, when edits start touching more files than they should, interfaces grow to satisfy one caller, or tests must change in lockstep for unrelated reasons.

A periodic rerun may be scheduled with the host's schedule tool (`schedule_create`) **only when the user explicitly asks for it** — an unattended survey has no captain present, so it needs a named landing spot (a wiki page or the notepad) for its report.

Scope the survey to one directory when the ask names one; otherwise cover the repo, weighted toward where future edits will land (read recent history first; let hot spots pull the walk).

## The survey

1. Read the repo's own rule surfaces first — AGENTS.md / CLAUDE.md / design docs and any architecture notes (for omd's own repo: docs/ and the omd wiki) — for the local definitions of seam and deep module.
2. Walk the module graph of the target area. Look for three finding classes:
   - **Shallow modules** — wide interface, thin behavior; callers know more than the module hides.
   - **Hypothetical seams** — a boundary crossed by exactly one adapter with no second caller; checkable by counting callers.
   - **Logic behind the wrong seam** — behavior living on the far side of a boundary that does not own its data.
3. Apply the **demolition test** to every suspect: if the module were removed, would its complexity vanish (a pass-through wearing a uniform) or reappear across its callers (load-bearing)? Only load-bearing shallowness is a finding.

## The report

Rank candidates by leverage against risk. Each candidate carries:

- **Evidence** — file:line for the interface, its callers, and the behavior.
- **The deepening move** — what to deepen, merge, or move, in one sentence.
- **The risk note** — what the move touches and what could break.

Every candidate states three vocabulary fields — **severity** (how much friction the shallowness causes), **confidence** (a survey finding is heuristic-class and therefore low by construction; the mechanically checkable end belongs to deterministic audits like the drydock --check), and **actionable** (is the deepening move specific enough to start from the report alone). End with the **top recommendation**: the one candidate to deepen first, and why.

**Survey, not rescue.** Findings are handed to the captain (or a planned ralph/team run) — the survey never refactors, patches, or "fixes one small thing" on its own. The boundary is the same one that keeps an audit from becoming an edit: evidence in, candidates out, hands off.

**Decision-record conflicts.** A candidate that contradicts an existing decision record (an ADR, a design doc, a recorded rejection) is nominated only when the friction is real: the report names the record and why the water has changed. Theoretical conflicts stay off the report — a recorded rejection is not re-litigated by default.

The report may be rendered with the `diagram` skill when a picture carries the structure better than prose; the prose report stays the source of truth either way.

## Handoff

The report is decision input, not work. Candidates feed the mission brief (launch Phase 1) or become grilling material for the next effort. Survey proposes; the captain disposes.

**Grill the top candidate on the spot.** When the captain wants to act on the survey now rather than filing it, the top recommendation becomes the first question of a design interview in the same session: what deepening it involves, what it costs, what it unblocks. The evidence is fresh and the captain is present — a finding worked now is a decided effort, not a report waiting to go stale. The survey still makes no edits; delivery goes through launch's own gates.

A candidate the captain declines with a load-bearing reason is offered as a decision record (ADR) — the same test launch applies: hard to reverse, surprising without context, a real tradeoff — so the next survey does not re-nominate the same reef. Declined without one, it simply sinks.

## Non-goals

- **No code edits.** The survey never refactors, not even "while it's fresh."
- **Not a gate.** Nothing blocks on the report.
- **Not merged into the drydock drift audit.** `--check` stays strictly mechanically checkable — high-confidence findings only. Architecture judgment is a low-confidence heuristic; mixing it in dilutes the contract.

## Completion definition

The survey is done when the report exists with evidence, rankings, and risk notes for every finding — and no file was modified other than the report's own landing spot, when one was named.

## Division of labor

| need | surface |
|---|---|
| one deep question, confidence-graded verdict | analyze channel |
| periodic ranked candidate list | this survey |
| deterministic rule checks | drydock --check / lint / CI |
| actually deepening a candidate | execute / a planned exec run |
