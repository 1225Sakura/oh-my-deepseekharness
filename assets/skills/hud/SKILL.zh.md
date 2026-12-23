---
name: hud
description: omd 会话的状态可见性——HUD 五要素（模式、轮次、story、agent、todo）与三个已落地承载面：MCP omd_hud_render/omd_hud_summary、web GUI 右侧边栏 HUD 面板（client half）、/oh-my-dsh/hud.json 数据路由
metadata:
  omd-when-to-use: 用户问起 HUD/状态栏设置、想要持续的会话状态可见性、或问"我的 HUD 在哪"。v0.4 起三个承载面均已落地；CLI 会话无面板时经 MCP 工具拿同款摘要。
---

# hud（状态可见性——编排覆盖层）

**ADR-0005（2026-12-23）**：web HUD 收窄为 **omd 编排覆盖层**——只保留 omd 自己的编排事实；上下文占用、成本/模型/effort/token、goal/todos、宿主子代理、活动时间线、通用工具/技能计数交给宿主官方面板。

## 三个承载面

1. **Client half 面板**（`lib/client.js`）：右侧边栏 `omd-hud` tab 轮询 `/oh-my-dsh/hud.json`（活跃 5s，内容不变退避至 ≤30s），继承 dsh design-platform `--dsw-*` token，带文字 tier 标记的状态行、可聚焦的自绘口径气泡（`data-tip`）与 loading/idle/error 状态。preset 来自 `Config.hudPreset`（minimal/focused/full，默认 focused），设置卡可本地覆盖。面板**不调用 `useProjection`**，不读宿主投影。
2. **数据路由**（server）：精确 GET `/oh-my-dsh/hud.json?cwd=`，loopback 只读、`no-store`，保留 `hudRoute:false` 关停阀。`?cwd=` 显式指定工作区；非法路径返回 404。CLI 无 webServer 时 probe 记 `skipped`（非降级）。MCP wire 不变。
3. **MCP server 面**：`omd_hud_render`（五要素摘要 + 中文状态卡，≤8 行）与 `omd_hud_summary`（纯 JSON）。MCP wire 的数据源仍只有 `omd_state_get_status` + `omd_notepad_stats`。

## HUD 显示什么（内容契约 v1）

| 要素 | 含义 | 来源 |
|---|---|---|
| mode | 全部活跃模式名（无活跃 → `idle`） | `omd_state_get_status` |
| round | 最新活跃模式的 iteration | `omd_state_get_status` |
| story | 最新活跃模式的 current_story | `omd_state_get_status` |
| agents | active_agents 的数量（模型填报，0 正常） | `omd_state_get_status` |
| todo | notepad 三区计数（working/priority/manual） | `omd_notepad_stats` |

MCP 卡标题 `[omd] 编排状态`；活跃行用 `current_phase`、轮次、故事与记忆，stale 模式追加含「未更新」的行（阈值取服务端 `staleAfterMs`）；空态写「当前没有运行中的 omd 模式。」并渲染 `modeCatalog` 下发的启动提示。tier 为 ok/warn/danger；私有路由在 `toolCalls.fallbackCount > 0` 且原为 ok 时提升为 warn（danger 不降级）。面板以 `detail.tier` 为单源。

## ADR-0005 后的面板数据面

顶层键：`ok,cwd,summary,card,at,detail,modeCatalog,preset,lastActivity,toolCalls`。`detail` 含 `primary`、`modes[]`、`tier`、`lastActivity`，以及可选的 `prd`、`interventions`、`teammates`、`handoffs`、`context`。`modeCatalog` 为五模式目录（名称/标签/hint；`Config.language=en` 下为英文），client 只渲染下发内容并在无 hint 时回落 mode id。`preset` 为 minimal/focused/full。`toolCalls={total,byTier,fallbackCount}` 来自 `.omd/state/events.jsonl` 的尾部 64 KiB 窗口（路由预算）。

保留的编排卡：

- 状态行 + 主模式 / `current_phase` / 轮次 / **PRD 进度**（由 state 的 `prd_path` 指向 `.omd` 内 PRD）。
- **编队/交接**：team 活跃时显示五阶段轨道（plan/prd/exec/verify/fix，取自 `current_phase` 与 `detail.handoffs`）及 `teammates` 队员泳道。
- **需要你**：仅 omd 干预信号（`detail.interventions`）；宿主提问用宿主原生 UI。
- **固定负载 / 路由预算**：`detail.context={protocolChars,catalogChars,core,extension,skills}`（与注入同源、与 `omd_context_audit` 同源）；full 另显示 `toolCalls` 的 tier 分布与 fallback。
- **记忆**：notepad 三区计数。

ADR-0005 移除：宿主投影 `contextPressure`/`contextBreakdown`、`tokenUsage`、`modelSelection`、`goal`、`todos`、`userQuestions`、`subagent`/`subagentTiming`、`omdActivity`/`turnOutline`，以及 `detail.counts`、`detail.effort`、`detail.recent`；`lib/projection/*` 的 `omdActivity` 注册已删。设置卡只保留两个卡片开关（固定负载、记忆）、三个 preset 加服务端默认、恢复默认；只存 localStorage。

**诚实边界**：tier/state 是信息性展示；路由是 loopback 只读、无自定义路由的 cookie 鉴权（文件头已录）；多用户/非可信本机应保持 `hudRoute:false`。`buildHudContext` 仍在注册期算静态固定负载，非逐请求 token；逐请求装配实测归 `omd_context_audit`。

**镜子**：`node scripts/hud-preview.mjs` 把真实 bundle 渲染成亮/暗预览页（宿主 token 内联）；`scripts/hud-audit.mjs` 对溢出/截断/对比度量测。改面板后先照镜子。

## 回答 HUD 问题须诚实

- 不要写脚本到 `~/.claude/`，也不要改 `settings.json`——dsh 下没有这些面。
- 面板不出现通常是宿主未重启加载 client bundle，或 CLI 会话（用 MCP 面）；诚实诊断。
- 读面：`omd_hud_render` / `omd_hud_summary` / `omd_state_get_status` / `omd_state_list_active`。HUD 是可见性技能：不持有状态、不写文件。
