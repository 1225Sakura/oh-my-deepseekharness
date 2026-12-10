---
name: blast-radius
description: "Map what a change could break beyond the diff: dependents found by search and AST, classified certain/likely/unlikely, the real ones proven by running their checks. Use before risky refactors."
metadata:
  omd-when-to-use: 高风险重构、签名/数据形状/行为变更、依赖升级或配置默认值翻转之前；或用户问「这会坏什么」时。只做映射与取证，不改代码。
  omd-summary: "Map what a change could break beyond the diff; classify and prove by running checks"
  omd-credits: "impact-analysis: pstack by Lauren Tan (github.com/cursor/plugins/tree/main/pstack); port pstack-claude by Michael Denyer; via oh-my-claudecode v5.8.10"
---

# Blast Radius

The diff tells you what changed; it does not tell you what breaks. This skill maps the dependents of a change and proves what it can — by running code, not by reasoning alone.

## When to use

- a signature, data shape, or behavior other code calls changed
- a dependency bump, config default flip, or migration
- the user asks "what could this break?"

## Workflow

1. **Name the change surface**: exported symbols, persisted formats, CLI flags, API contracts, timing assumptions. List them explicitly.
2. **Map dependents**: grep for each symbol; use `omd_ast_grep_search` where the pattern is structural (it catches uses text search misses); follow re-exports one more hop than feels necessary. A large surface may be mapped by delegating `omd-agent-explore` through `omd_delegate` — the mapping comes back, the classification stays here.
3. **Classify each dependent**:
   - **certain** — calls the changed surface directly
   - **likely** — consumes a type or format the change touches
   - **unlikely** — shares a module but not the surface
4. **Prove what you can**: for every certain and likely impact, run the exact check that would catch the break — its test, its typecheck, its build, or a one-off command exercising the path (proof order follows the `verify` skill). Report real output. Impacts you cannot execute a check for are listed as **unverified**, not as safe.
5. **Report**: the surface, the dependent counts by class, per-impact verification with evidence, and the unverified remainder named honestly.

## Rules

- "It should be fine" is not a classification; every claim is certain, likely, unlikely, or unverified, with its reason in the same sentence.
- Reasoning reduces the search space; execution settles the verdict.
- The report never edits code; fixes found this way go through `execute`.

## State contract

None — the survey is read-only and holds no mode state under `.omd/state/`; the report is the only output.
