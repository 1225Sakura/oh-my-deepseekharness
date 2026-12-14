---
name: hud
description: Use when exposing omd session status — five-element HUD (mode, round, story, agent, todo) via MCP omd_hud_render/omd_hud_summary, the GUI side panel, and /oh-my-dsh/hud.json.
metadata:
  omd-when-to-use: The user asks about HUD/statusline setup, wants persistent session status visibility, or asks "where is my HUD". Since v0.4 all three surfaces are live; CLI sessions without a panel use the MCP tools for the same summary.
---

# HUD (status visibility)

> **v0.4 honest status:** OMC's HUD is a Claude Code `statusLine` script and dsh has no statusline surface — but omd's HUD has landed in three dsh-native layers:
>
> 1. **Client-half panel** (`lib/client.js`): registers the `omd-hud` tab type in the dsh web GUI's right sidebar (open it from the "omd HUD" capsule on the guide page), polling `/oh-my-dsh/hud.json` adaptively (5s while active, backing off to ≤30s when idle) to render a semantic panel: three payload-driven presets (minimal/focused/full, default focused). **0.9.1 visual**: inherits the dsh design-platform `--dsw-*` tokens (light/dark follow automatically; no shadows, no heavy radii) — a 3px status rail on the left plus a top status row (status dot + mode label + mode id + right-aligned tier text, so "what is running and is it healthy" reads at a glance), a compact two-column field grid (phase/round · agents/story · last activity; labels in label-secondary, values tabular-nums, monospace only for identifiers/paths/numbers), a real PRD progress bar, and a one-line memory count; idle = a 「待命」 status row + last activity + a "say it in the session" trigger list (hints delivered with modeCatalog) + a watched-directory footnote. Three tier levels (ok/warn/danger — colors from the host state-success/warn/error tokens, always paired with a text marker). Visibility prerequisite: the dsh web host has loaded the omd plugin AND was restarted to pick up the client bundle (HMR does not cover first-time plugin activation).
> 2. **Data route** (`lib/hud-route.js`): exact GET `/oh-my-dsh/hud.json?cwd=` on the web host — the panel's fetch source (loopback read-only, no-store; `?cwd=` overrides the default host-process anchor). The response carries the panel-private keys `detail`/`modeCatalog`/`preset` alongside summary/card (never on the MCP wire). CLI sessions have no webServer → the `hudRoute` probe row reads `skipped`, which is not a degradation.
> 3. **MCP server surface**: `omd_hud_render` (five-element summary JSON + the Chinese status-card text, at most 8 lines) / `omd_hud_summary` (pure JSON) — available in every session including CLI; the data sources are strictly the two existing read surfaces `omd_state_get_status` + `omd_notepad_stats` (the lib/hud.js design constraint — still binding for the MCP wire face; the /oh-my-dsh/hud.json loopback private face was extended once via the P2 revision, source: the ADR in .omd/plans/ralplan-omd-upgrade-hud-observability.md).
>
> The statusline's dsh equivalent IS this right-sidebar panel (webServer/client-bundle form), not a terminal statusline — the semantic difference is recorded honestly.

## What the HUD shows (content contract v1)

The five elements (`lib/hud.js#HUD_FIELDS`, the per-field diff traversal order):

| Element | Meaning | Source |
|---|---|---|
| mode | all active mode names (`idle` when none) | `omd_state_get_status` |
| round | freshest active mode's iteration | `omd_state_get_status` |
| story | freshest active mode's current_story | `omd_state_get_status` |
| agents | freshest active mode's active_agents count | `omd_state_get_status` |
| todo | notepad three-zone counts (working/priority/manual) | `omd_notepad_stats` |

> **agents count semantics (U6 interim note)**: the count reads the `active_agents` field that the leader model **explicitly writes** into mode state — the team runtime does not populate it automatically, so a 0 is normal, not a fault. The authoritative per-worker lifecycle (workerId/role/status/heartbeat age) lives in the `omd_team_registry` MCP tool and `.omd/team/<runId>/registry.json`. The multi-line agent tree (U6) will settle its data-plane design in its own ralplan.

## Render contract and the panel data plane

Render contract (at most 8 bounded lines): `renderCard` titles the card `[omd] 编排状态`; active = five Chinese-labeled lines (模式/阶段/轮次/代理/记忆 = mode/phase/round/agents/memory) plus an optional 故事 line (when the primary mode carries current_story; takes priority over the footnote) plus a minor-modes footnote (「另有 N 个…」, only when the line budget allows); when stale it appends 「状态超过阈值未更新（stale；上次更新：<updatedAt>）」(threshold is per-mode config, not hardcoded); empty state = 「当前没有运行中的 omd 模式。」 plus one guidance line per mode (mode name + Chinese label + one-line launch example) and a memory line. Active sample:

```
[omd] 编排状态
模式: ralph（Ralph 循环）
阶段: exec
轮次: 3
代理: 2 个活跃代理
记忆: 永久 1 · 工作 2 · 手动 0
故事: US-2
状态超过阈值未更新（stale；上次更新：2026-02-06T10:00:00.000Z）
```

Panel-private data plane (delivered only via `/oh-my-dsh/hud.json`, never on the MCP wire): `detail` ({primary, modes[]}, fresh-first, passing through label/current_phase/stale status fields), `modeCatalog` (the constant five-mode catalog of "mode name + Chinese label + launch hint" — `hint` ships since 0.9.1 (`autopilot <你的任务>` / `ralph: <任务>` / `用 team 做 <任务>` …), single-sourced from lib `MODE_LABELS`/`MODE_HINTS`; the client renders only what is sent and falls back to the mode id when a row has no hint), and `preset` (minimal/focused/full, default focused, from the dsh Config key hud.preset).

> **P2 revision record (U8):** the hud.json private face data sources were extended from `omd_state_get_status` + `omd_notepad_stats` to additionally aggregate `.omd/team/*/registry.json` (the `workers` key) and `.omd/state/events.jsonl` (the `toolCalls` key); this extension applies only to the hud.json private face (the loopback read-only route `/oh-my-dsh/hud.json`); the MCP wire face (`omd_hud_render`/`omd_hud_summary`/`omd_state_get_status` shapes) has zero changes. Revision source: the ADR in .omd/plans/ralplan-omd-upgrade-hud-observability.md.

**workers / toolCalls data plane (hud.json only, U8 phase one)**:

- `workers={list, truncated}` (an object wrapper, not a bare array): each list element carries exactly six keys `{runId, workerId, role, status, spawnedAt, lastHeartbeatAt}` (registry.stale is not passed through); run directories are scanned newest-mtime first and the scan exits early once 50 workers are collected, marking `truncated:true`; within list, newest spawnedAt first.
- `toolCalls={total, byTier:{low,medium,high,explicit}, fallbackCount}`: aggregated from `.omd/state/events.jsonl` (the append-only dispatch-event ledger with route/fallback event kinds); byTier.explicit counts explicit=true events, while the low/medium/high buckets count only events with explicit=false and a non-null tier.
- **events.jsonl tail-window semantics**: reads take only the trailing 64 KiB (DEFAULT_EVENTS_WINDOW_BYTES) — `total`/`fallbackCount` are in-window counts; once old fallbacks slide
- **events.jsonl rotation (U8 phase two)**: when the ledger exceeds `EVENTS_ROTATE_BYTES` (1 MiB) the lock-holder renames it to `events.jsonl.1` (single archive; rename failure warns without blocking dispatch; ENOENT first-write skips rotation). Reads/aggregates only see the current file — the archive intentionally sits outside the "recent signal" window. Cross-process rename races degrade to at most one line landing in `.1` (never torn, never lost).
- **trace.jsonl size guard**: trace reads take the full file (seq/end/hypothesis semantics require it) but refuse beyond `TRACE_MAX_BYTES` (8 MiB) with a structured error (path/actualBytes/limitBytes) — open a new trace instead.
- **CLI parity note (EL2)**: on CLI sessions the hud.json route registers as `enabled:false` (webServer absent) with a skip announcement — a designed deterministic degradation, not silent swallowing. out of the window, the fallback>0 warn tier fades automatically. This is an intentional "recent signal" semantics, not a bug.
- **toolCalls.total counts routing decisions**: the ledger hook point sits before the model-validation/spawn gates, so it includes dispatches that later fail validation or fail to spawn (the 1:1 ratio with the [routing] logLine holds only for successful dispatches).
- **full preset two sections**: 「队员」 (since U6 an **adaptive run-grouped two-level tree** — when workers.list carries ≥2 distinct runIds, a group header row 「run …<last 8 chars of runId> · N 名」 (N = the number of worker rows rendered inside that group; a truncation-cut run is disambiguated by reading it together with the truncation notice row) plus indented worker rows (paddingLeft 12); each worker row still shows workerId/role/status/heartbeat age, with a truncation notice row when truncated — phase one shows the plain age only, no stale-threshold derivation. A single-run list (all rows sharing one runId) keeps the U8 flat rendering with zero group headers; the tree tops out at run root → worker row, two levels, never inventing deeper ones) and 「工具调用」 (routing-decision count / tier distribution / fallback row — the fallback value renders in the warn color when fallbackCount>0); the focused/minimal presets render neither section, and a payload missing these keys skips both without breaking.
- **Cross-version immunity (U6)**: an old client receiving the new payload ignores the runId key and keeps the U8 flat rendering without breaking; a new client with an old server (payload missing the workers/toolCalls keys) skips both sections without breaking; a missing runId field falls back to 「-」 in the group header (server side `registry.runId ?? run.name`, never empty, lib/hud-route.js:52).

**counts / effort data plane (2026-12-09, hud.json `detail` face only; never on the MCP wire)**:

- `detail.counts={scope, toolCalls, toolErrors, subagents, skillLoads[, sessions]}`: whole-run counts (omd's take on upstream OMC's "count tool, agent and skill calls over the whole transcript"). **Honest caliber**: accumulated **in-process** by the interventions ledger from `tools/result` / `subagent/start` — counted from the moment a session enters the ledger, **not an archive replay**: a host restart zeroes it, a resumed session counts from the resume point; the ledger keeps at most 64 sessions (oldest evicted); `subagents` = subagents dispatched by that session so far (finished ones included); `skillLoads` counts only tool calls named `skill`.
- `scope`: when the panel seat has a `sessionId` it requests `?session=<id>` (charset-validated; absent/invalid falls back to the workspace aggregate) → `session`; ledger has no such session → `cwd` (sum over all known sessions of the workspace, with `sessions`); neither → `none`, in which case `counts` is **not injected** (neither card nor panel shows it). The top-level key whitelist is unchanged (counts live on `detail` only).
- `detail.effort={map, last}`: `map` = the effective Config `tierEffort` (tier → reasoning effort); `last` = the most recent route event in the events.jsonl tail carrying `effort`, as `{effort, tier, at}` (read-only, same 64 KiB tail-window semantics).
- **Card**: `renderCard` adds one line within its 8-line budget — `计数: 工具 N（错 E）· 子代理 A · 技能 S` (with a 「本工作区 N 会话合计」 suffix for the workspace aggregate); the MCP card from `omd_hud_render` carries neither counts nor effort. **Panel**: the full preset renders a 「本会话计数」 and a 「推理档位（tierEffort）」 section; counts are KPI tiles in both full and focused (value above, label below; with errors the 「错 N」 note sits next to the number on its baseline in a text-grade danger colour while the value keeps the primary text colour), minimal the card only.
- **Live context (2026-12-11, H-B)**: the panel seat's standard props carry `useProjection` (host slot contract). The panel reads the official session projections `contextPressure` (occupancy = projectedTokens ?? pressureTokens over contextWindow, integer percent) and `contextBreakdown` (system prompt / tool definitions / messages as shares of their own three-way sum — the official caliber is heuristic, not a sum, not a total); one bar: its total width is the occupancy of the window and its interior is split by the three shares — the same shape as the first-party bar (sized by occupancy, split by composition); with no window it can only be a full-width composition bar, labelled as relative shares rather than window occupancy; algorithm and colors mirror the first-party ContextMeter. No hook, both keys undefined, or a throw → the live face is absent and the panel falls back to the static char face below.
- **Visual grammar (redone on 2026-12-11 with dsh-context as the benchmark)**: a light-grey canvas with white cards (12px radius, 1px border, soft shadow, 12px between cards), one question per card; KPI tiles put the value above the label; shares use a 10px composition bar plus legend rows (two right-aligned numeric columns, shares rounded to sum to 100 by largest remainder); every number carries a focusable "?" caliber tooltip; the full-height 3px status rail is gone (state lives in the status card's dot and text, with a 2px line at the top of the canvas).
- **Host-projection cards (hud-cockpit P1, 2026-12-12)**: the panel reads seven official host session projections (`goal`/`todos`/`userQuestions`/`subagent`/`subagentTiming`/`tokenUsage`/`modelSelection`, in a fixed call order): the 「目标」 card (objective, rounds, phase text, task list), the 「需要你」 card (pending questions plus omd intervention signals; absent when empty), the 「谁在干活」 card (subagent identity and timing) and the 「代价」 card (four token buckets in two columns plus the model; usage only, no cost estimate). A missing projection means no card.
- **omd's own projection and the activity timeline (hud-cockpit P3, 2026-12-14)**: omd registers the session projection `omdActivity` through `ctx.sessionProjections` (`lib/projection/`, optional seam: no registry means no registration and no announcement). It folds host session events into per-turn counts and flags (calls by kind: files/shell/omd/web/other; `omd_delegate` calls become dispatch flags carrying role and tier; skill loads tally by skill name; errors are matched back to the tool name through callId). The panel renders the 「活动」 card (stacked bars per turn; click a bar for that turn's brief: counts plus the outline's prompt and reply; full adds a legend and recent events) and the 「已加载技能」 card. In full the 「谁在干活」 card lists the agents of the intervention ledger (running first); focused only counts them (U8/AC11: the worker detail zone is full-only).
- **Look in the mirror before changing the panel**: `node scripts/hud-preview.mjs` renders the real bundle into light/dark pages (host token sheets inlined) for headless screenshots and DOM measurement — sandbox tests can only assert structure and copy, while refinement has to be seen.
- `detail.context={protocolChars, catalogChars, core, extension, skills}` (2026-12-10, decision D5-A): the fixed context payload — `protocolChars` is the protocol section size computed **at registration** with the very function used for the injection (`renderProtocol({config})`; "injected" means the omd section is registered, not a per-request probe), and the skill-catalog tiering comes from the same `tierStats` as `omd_context_audit`. A static face that does not change per request; per-request assembly measurement stays with `omd_context_audit`. The card adds one line within budget — `上下文: 协议段 N 字符 · 技能目录 M（core a / ext b）` (priority counts > multi-mode note > intervention alert > context — the static number is last, dynamic alerts take the budget first); the panel renders the same 「上下文（固定负载）」 card in full and focused (two key-value rows: protocol section / skill catalog), and with a live projection that static face becomes a small detail section inside the full context card; the MCP card from `omd_hud_render` carries no context either (same as counts/effort). Shape check: all five numeric fields must be present, otherwise nothing is shown (no `?`, no fake 0).
- **Backoff**: the idle backoff key is `{summary, lastActivity, detail.tier/modes/prd/interventions}` — it deliberately **excludes the card and the counts** (otherwise every tool call would reset polling to 5s).
Tier colors (client panel only; the MCP card stays plain text, no ANSI): ok = 状态正常 (active and not stale); warn = 警告 (primary mode stale, or an active mode whose current_phase is fix with fixLoops >= 2); danger = 危险 (any active mode whose state is failed). On the hud-route private side, the delivered detail.tier is additionally promoted to warn when toolCalls.fallbackCount>0 and the base tier was ok (danger is never demoted; lib/hud.js deriveTier is untouched). The tier lands in the DOM as a data-tier attribute and always carries a text marker (状态正常/警告/危险) — color is never the only information carrier.

Name-vs-content note: the five-element data contract (mode/round/story/agents/todo) and the tool names `omd_hud_render`/`omd_hud_summary` are unchanged; the card and panel presentation is renamed 「编排状态」 with Chinese labels — showing 阶段 (current_phase) instead of story (current_story) on the card is a presentation-layer choice, the data plane still passes story through. The old title "HUD 摘要卡" exists only in history.

## Getting the HUD per session shape

- **dsh web GUI**: right-sidebar guide page → "omd HUD" capsule (or an already pinned omd-hud tab). Panel missing → check `/omd-doctor`'s `hudRoute` probe row and client-bundle loading first (the host must restart to load a new client plugin).
- **Any session (incl. CLI)**: `omd_hud_render` for the card in one call; or derive it yourself with `omd_state_get_status` + `omd_notepad_stats` (same contract as the table above).
- **Worker/review lanes**: `omd_hud_summary` returns pure JSON for machine consumption.

## Answering HUD questions honestly

- Do NOT write scripts into `~/.claude/` or edit `settings.json` — those surfaces do not exist under dsh.
- A panel that doesn't appear usually means the host hasn't restarted to load the client bundle, or the session is CLI (where the MCP surface is the correct answer); diagnose honestly, never promise "just refresh".
- The data route is read-only and loopback-only; the /api bridge's cookie auth does not cover it — the exposure is mode/count-level low-sensitivity summary, and this boundary is recorded in the lib/hud-route.js header.

## State Contract (状态契约)

hud **holds no mode state** and writes nothing — it is a visibility skill. Read surfaces: `omd_hud_render` / `omd_hud_summary` / `omd_state_get_status` / `omd_state_list_active`; never call `omd_state_write`/`omd_state_clear`, never touch files.
