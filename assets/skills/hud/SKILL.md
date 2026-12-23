---
name: hud
description: Use when exposing omd session status — five-element HUD (mode, round, story, agent, todo) via MCP omd_hud_render/omd_hud_summary, the GUI side panel, and /oh-my-dsh/hud.json.
metadata:
  omd-when-to-use: The user asks about HUD/statusline setup, wants persistent session status visibility, or asks "where is my HUD". Since v0.4 all three surfaces are live; CLI sessions without a panel use the MCP tools for the same summary.
---

# HUD (status visibility — orchestration overlay)

**ADR-0005 (2026-12-23)**: the web HUD is narrowed to an **omd orchestration overlay**. It keeps omd-owned orchestration facts and lets the host's official panels own generic context usage, cost/model/effort/token summaries, goal/todos, host subagents, the activity timeline, and tools/skills counters.

## Three surfaces

1. **Client-half panel** (`lib/client.js`): the `omd-hud` right-sidebar tab polls `/oh-my-dsh/hud.json` (5s while changing, backing off to ≤30s). It uses the dsh design-platform `--dsw-*` tokens, a status row with a text tier marker, a focusable custom tooltip (`data-tip`), and loading/idle/error states. Preset comes from `Config.hudPreset` (minimal/focused/full, default focused) with a local override in the settings card. The panel does **not** call `useProjection`; host projections are deliberately not read.
2. **Data route** (server): exact GET `/oh-my-dsh/hud.json?cwd=` — loopback read-only, `no-store`, with the `hudRoute:false` kill switch. `?cwd=` overrides the host-process anchor; an invalid path gets 404. CLI sessions have no webServer → the route probe reads `skipped` (not a degradation). The MCP wire is unchanged.
3. **MCP server**: `omd_hud_render` (five-element summary + Chinese status card, ≤8 lines) and `omd_hud_summary` (pure JSON) in every session. Data sources for the MCP wire remain only `omd_state_get_status` + `omd_notepad_stats`.

## What the HUD shows (content contract v1)

| Element | Meaning | Source |
|---|---|---|
| mode | all active mode names (`idle` when none) | `omd_state_get_status` |
| round | freshest active mode's iteration | `omd_state_get_status` |
| story | freshest active mode's current_story | `omd_state_get_status` |
| agents | freshest active mode's active_agents count | `omd_state_get_status` |
| todo | notepad three-zone counts (working/priority/manual) | `omd_notepad_stats` |

The MCP card starts `[omd] 编排状态`; active mode text uses `current_phase`, round, story and memory; a stale mode appends a line containing `未更新` (the threshold comes from the server's `staleAfterMs`); the idle card says 「当前没有运行中的 omd 模式。」 and renders the launch hints delivered by `modeCatalog`. `tier` is ok/warn/danger; on the private route `tier` is promoted to warn when `toolCalls.fallbackCount > 0` and was ok (danger is never demoted). `detail.tier` is the single source for the panel.

## Panel data plane after ADR-0005

Top-level keys: `ok,cwd,summary,card,at,detail,modeCatalog,preset,lastActivity,toolCalls`. `detail` carries `primary`, `modes[]`, `tier`, `lastActivity`, and optional `prd`, `interventions`, `teammates`, `handoffs`, `context`. `modeCatalog` is the five-mode catalog (name/label/hint; `Config.language=en` gives English); the client only renders it and falls back to the mode id. `preset` is minimal/focused/full. The route reads `.omd/state/events.jsonl` into `toolCalls={total,byTier,fallbackCount}` (64 KiB tail window; route budget only).

Retained orchestration cards (focus in parentheses):

- Status row + primary mode / `current_phase` / iteration / **PRD progress** (from a state `prd_path` inside `.omd`).
- **Team lanes / handoffs** — active team mode shows the five-stage track (plan/prd/exec/verify/fix) from `current_phase` and `detail.handoffs`, plus teammate lanes from `teammates`.
- **需要你** — omd intervention signals only (`detail.interventions`). Host questions use the host's native UI.
- **固定负载 / 路由预算** — `detail.context={protocolChars,catalogChars,core,extension,skills}` (same source as injection and `omd_context_audit`); full also shows `toolCalls` by tier and fallback.
- **记忆** — notepad three-zone counts (working/priority/manual).

Removed by ADR-0005: the host projections `contextPressure`/`contextBreakdown`, `tokenUsage`, `modelSelection`, `goal`, `todos`, `userQuestions`, `subagent`/`subagentTiming`, `omdActivity`/`turnOutline`, and the data fields `detail.counts`, `detail.effort`, `detail.recent`; the `lib/projection/*` `omdActivity` registration is gone. The settings card has two card toggles (fixed load, memory), three presets plus server default, and reset; it is localStorage-only.

**Honest boundary**: tier/state is informational; the route is loopback read-only and has no cookie auth for custom routes (already documented in the lib header) — keep `hudRoute:false` on untrusted multi-user hosts. `buildHudContext` still computes the fixed-load figures at registration; the data is static, not a per-request token count. Per-request context assembly measurement stays `omd_context_audit`.

**Mirror**: `node scripts/hud-preview.mjs` renders the real bundle into light/dark preview pages using host tokens; `scripts/hud-audit.mjs` checks overflow/truncation/contrast on those pages. Run the mirror after changing the panel.

## Answering HUD questions honestly

- Do NOT write scripts into `~/.claude/` or edit `settings.json`; those do not exist under dsh.
- A missing panel usually means the host has not restarted to load the client bundle, or the session is CLI (use the MCP surface). Diagnose honestly.
- Read surfaces: `omd_hud_render`, `omd_hud_summary`, `omd_state_get_status`, `omd_state_list_active`. HUD is a visibility skill: it holds no state and writes nothing.
