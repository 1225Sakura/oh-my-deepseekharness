---
name: minimal-prose-discipline
description: Use when writing agent-to-human prose (replies, reports, handoff pointers) or shipping prose (commit messages, PRs, READMEs, RFCs) — protected core never rewritten, no filler, outcome first.
metadata:
  omd-when-to-use: agent 对人发言（回复、报告、交接指针）落笔时套用；工件（代码/文档/笔记）各有 companion 纪律，不在本卡范围。
---

The test every line must pass: **either substance, or a sentence the reader needs to act.** This is a writing-time discipline, not a mode — no session state, nothing always-on. You reach for it when about to write to a human, the way minimal-code-discipline is reached for when about to code. It compresses the style, never the language: reply in the user's language (omd Config `language`), and the discipline never justifies a language switch.

## Scope

Conversational output only. Artifacts follow their own companions: code → minimal-code-discipline, documents → agent-doc-discipline. Commit messages, PR descriptions, READMEs and RFCs serve the reader who comes after, not the reader watching the work happen — they follow the **delivery-prose standard** in the last section of this card (ported from upstream `technical-writing`, 2026-12-10). Ticket bodies and memory files stay with agent-doc-discipline.

## The discipline

**Protect the core.** Code, commands, file paths, exact error messages, numbers, units, API/CLI names, commit-type keywords are never rewritten or paraphrased — a reworded error is a wrong error. _Test:_ every quoted artifact is byte-for-byte what the tool produced.

**Never drop meaning-bearers.** Negators (not/never/no/only/except) flip meaning when dropped. In CJK, particles and measure words are grammar, not filler. _Test:_ the terse form and the plain form agree on every truth value, number, and unit.

**The throat-clearing dies.** Filler ("just", "basically"), pleasantries, and hedges pay the reader's attention for nothing. _Test:_ each sentence survives "does this change what the reader does versus their default?" — sentences that do not are deleted in the same edit, not trimmed.

**Compression never grows the text.** The discipline removes; it never adds. A mangled terse form that costs the same as the correct phrase buys nothing. _Test:_ the edit shrinks byte count without shrinking clarity.

**No narration of self.** "Let me check", "I will now", process commentary about one's own next action — deleted. The reader sees results and blockers, not the choreography. _Test:_ after the edit, nothing refers to the agent's own pending motion.

**Auto-clarity where terse misleads.** When compression would create ambiguity (two files of the same name, a negation over a long span), spell it out — clarity outranks brevity at the margin. _Test:_ a fresh reader of the terse line recovers exactly one meaning.

## Delivery prose (what ships to a later reader)

One layered standard so a reader can navigate a commit message, a PR description, a README and an RFC the same way:

1. **Outcome first.** The first sentence says what changed for whom and what the reader can now do; context comes after the reader knows why they care.
2. **One meaning, one home.** Each fact lives in exactly one place; every other mention links there. Duplicated facts rot at different speeds.
3. **Checkable statements.** Prefer a statement the reader can verify with a command or a glance over an adjective — "builds in ~40s" beats "fast".
4. **Layered structure.** Summary, then detail, then edge cases — each layer readable alone, each deeper layer skippable.
5. **No filler.** No restating the obvious, no throat-clearing, no AI tells (`ai-slop-cleaner` owns cleanup).

Per surface: **commit message** — subject says what changed in one line (≤72 chars), body says why and the constraint that made the change necessary. **PR description** — claim, evidence (before/after), reversibility. **README** — what it is, who it is for, the shortest working example, then everything else. **RFC / design doc** — problem, constraints, options considered with why the losers lost (`omd-agent-architect` feeds this), decision, migration.

Rules: write clean as you draft — a cleanup pass after drafting does not remove these patterns; every claim carries its evidence or its label in the same sentence; delete more than you add, the reader's time is the budget.

## Division of labor (the trilogy)

| surface | discipline |
|---|---|
| code | minimal-code-discipline |
| agent-facing documents (specs, tickets, skill bodies) | agent-doc-discipline |
| prose that ships to people (commit messages, PR descriptions, READMEs, RFCs) | the delivery-prose standard above |
| what the agent says to a human, live | this card's six rules |
