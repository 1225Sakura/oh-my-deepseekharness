# Phase 3 启动报告：S10 独立模块、U4 关闭、用量盘点起算与双触发审计（2026-12-30）

- **Status**：**in-progress（Phase 3 未 Verified）**。S10 拆分、U4 关闭与两份只读审计脚本已落地；≥28 天用量观测窗已于 **2026-12-30 11:50:54（Asia/Shanghai）** 起算，**到期 2027-01-27 11:50:54**。未删改任何技能/角色，未改默认路由，未安装/升级 DSH，未发版。
- **依据**：ADR-0003（仅接受 Phase 3 范围，X4=甲）；用户 2026-12-30「开始 Phase 3」；roadmap Phase 3（`S4甲 + P5甲`，`STRUCT-002` / `STRUCT-003`）。
- **分支**：`optimization/phase3`，从已验证基线 `e56d3bb`（`optimization/phase0`）切出；原始未跟踪目录 `optimization/` 未触碰。

## 1. 已交付 / 已启动

### 1.1 S10 `run_code` 质量门拆为独立模块（STRUCT-002）

- 新模块：`lib/runcode-gate.js`（5,406 B / 96 行），**不依赖 `lib/defend.js` 或任何安全扫描/工具模块**，只依赖 `node:module` 的 `stripTypeScriptTypes`。它拥有：`RUNCODE_ERASABLE_CODE` / `RUNCODE_TOOL_NAMES` / `RUNCODE_DEFAULT_TIER(S)`、`erasableSyntaxAvailable`、`checkErasableSyntax`、`runcodeTier`、`runcodeDetection`、`runcodeGateDenial`、`registerRuncodeGate`。
- `lib/defend.js`：**20,978 → 17,205 B**（**348 → 281 行**，−3,773 B）。已不含 `node:module`、`stripTypeScriptTypes`、S10 检测器或 guard 闭包；只保留 compose：pre-execute 调 `runcodeDetection` 记台账、`registerRuncodeGate(ctx,{enforce: mode==='enforce', tiers: overrides, logger})` 负责 `ctx.tools.guard`、`dispose` 转调；保留 S10 旧导出面兼容。
- **行为等价**：默认 tier=`block`（可被 `defend.tiers` 的精确 `runcode.erasable` 或 `runcode.` 前缀覆盖）；guard 依旧同步、常驻注册、`monitor/off` abstain、`enforce+block` 才拒绝、合法/非本规则解析错误 fail-open、顶层与 PTC 内层 `run_code` 同样生效；guard 注册抛错仍 warn 并放行；`runcodeGuard.registered/available` 与 `dispose` 语义保持。
- 回归：新增 `tests/lib/runcode-gate.test.js`（8 tests，独立模块 9 个公开 API/行为 + 结构边界 + 与 defend 组合）；既有 `tests/lib/defend.test.js`（17 tests）未改且全绿。全量 `npm test` **64 files / 637 tests passed**（Phase 1 末 61 files / 616 tests，+3 files / +21 tests；含复核修复后新增的 torn-tail 与 CLI 守卫回归）。
- `lib/defend.js` 注释/导出仍引用新模块；`scripts/audit-dimension-closure.mjs` + `docs/dimension-framework.md` §6 已将 `omd:lib/runcode-gate.js` 映射 D5，并加入三个新脚本的 D16 映射；维度闭包/尾部哨兵/README 计数门均绿。

### 1.2 U4 正式关闭（`Rejected / Superseded`）

- `.omd/plans/upgrade-tracking.md` 顶部 U4 行已改为 `❌ Rejected / Superseded（2026-12-30，Phase 3 / ADR-0003）`，附记写明：DSH 0.3 原生 `workflow` + `agent-team` 已覆盖，按 ADR-0002 Host-first 不再立 DAG 运行时二期；但不删既有 `lib/graph/`、`bin/graph-runner.mjs`、graph 技能/节点资产。
- 明确区分历史：轮 15 已交付的一期 graph DAG 运行时 MVP 记录保留，本次关闭的是后续二期立项。`tests/docs/dimension-chain.test.js` L1g 末行哨兵同步为 U4 关闭记录，8/8 通过。

### 1.3 ≥4 周只读脱敏用量盘点（STRUCT-003 已起算）

- 新增 `scripts/phase3-usage-inventory.mjs` + 共用只读解码助手 `scripts/lib/session-archive.mjs`；新增 `tests/lib/phase3-usage-inventory.test.js`（8 tests：多帧 zstd 解码、窗口边界、双层计数/去重、Temp 会话排除、零初始化、28 天不可挪锚点、CLI）。
- **口径**：仅读本机 `~/.dsh/sessions` 的 DSH v4 `session.v4.jsonl(.zstd)`；只输出聚合计数，**不输出会话正文/参数/路径**，不联网、不上传。计数=`tool/call` 外显调用 + `tool/ptc-dispatch` 完成的 PTC 内层调用（失败也计尝试；不重复计 `tool/ptc-dispatch-start`）。默认排除路径含 `AppData/Local/Temp`（含 DSH 编码的 `-AppData-Local-Temp-`）或 `/tmp` 的合成会话。技能只计 `skill` 工具按 `name` 的加载；角色只计 `omd_delegate` 的 `role` 精确角色卡名（`omd-agent-*`），未填 role 单列。
- **正式观测锚点**（本地 gitignored `.omd/phase3/usage-inventory/state.json`）：`startedAt=2026-12-30T03:50:54.769Z`、`dueAt=2027-01-27T03:50:54.769Z`、`windowDays=28`。首张快照 `snapshot-initial.json`（重生成于修复后，`generatedAt` 仍为起算时刻）：窗口内（起算瞬间）所有调用计数为 0；快照时本机已有 232 个归档，其中扫描 210 个非临时归档、跳过 22 个 Temp 归档、0 不可读、0 torn tail、解析 310,514 行。**初始 0 不是「无人使用」的证据，只是 28 天窗口的零起点**；语料/行数随后续会话增长会变化，调用统计口径只认窗口。
- **全量历史背景（不代替 28 天窗口）** `baseline-all-time.json`（2026-12-30 04:01Z，非临时 210 归档；明细见本地文件）：真实本地归档的工具调用合计 `outerToolCalls=34,583`、`ptcCompletedCalls=44,424`（0 不可读、0 torn tail）；所计 50 个 omd 技能中仅 `execute=1`、`hud=1`（另 15 次是宿主/第三方技能），33 角色卡调用 0、未填 role 0、表外 role 0。此窗口前数据仅作背景，**不得据此删并任何技能/角色**。
- 到期命令（到期后再运行以取最终证据）：`node scripts/phase3-usage-inventory.mjs --out .omd/phase3/usage-inventory/snapshot-final.json`；`ready:true` 且 `windowUntil` 固定为 `dueAt` 才算 28 天窗完整。脚本不提供挪动起算点的开关（需用户显式删除/重建本地 state 才可重置，留痕责任在操作者）。

### 1.4 关键词路由 vs 原生 Skills `modelInvocable` 双通道审计（初版）

- 新增 `scripts/audit-keyword-routes.mjs` + `tests/lib/phase3-route-audit.test.js`（3 tests）。事实：`lib/keywords.js` 当前有 **9 条**关键词路由，不是旧 ADR 写的 8 条——**`wiki` 是自 2026-09 起就在册的显式路由**（`KEYWORD_REGISTRY` 第 9 条，`arm:true, anchored`）；旧 `8` 是文档漂移，本报告按实际 9 条审计。
- 机制实测（`detectKeyword` 对固定样例逐条执行 + `loadAssets` 的 `invocation`）：9/9 样例都命中预期 target；9/9 对应 skill 的 `modelInvocable=true`（`userInvocable=true`）。真实宿主最近一条完整 `user/message(source.kind=skill-catalog)`（2026-12-30T03:52:53Z，skillCount=59）中 9/9 target 全部可见；不完整 catalog 会被忽略。即**每条路由的确定性 hook 与原生模型可选 skill 目录同时存在**。
- 历史观测（全部非临时 210 归档，2026-12-21→2026-12-30 04:00Z，310,514 行；0 不可读、0 torn tail）：可观测 hook notice 消息 0；9 个 target 的 `skill` 加载均为 0；同归档 notice→后续同 target skill 的 1:1 时间配对 0（非因果字段，不称 confirmed）。**限制**：hook 注入发生在 `agent/pre-step` 的返回消息装配层，未必以独立 `user/message` 落进 v4 存档（本机 source.kind 统计未见 `plugin:oh-my-dsh:keyword-hook`）；0 只能作可观测下限，不能推断「从未触发」。
- **状态契约不一致发现（未改代码，交用户/后续 ADR 决策）**：`cancel`、`ai-slop-cleaner`、`wiki` 三条 `hook.arm=true` 会走 `writeModeState` 预写状态，但它们不在 `lib/hud.js MODE_LABELS` 的五模式（autopilot/ralph/team/ralplan/deep-interview）内；协议也写「仅 autopilot/ralph/team/ralplan/deep-interview 写模式状态」。其中 `cancel` 是独占控制词；`ai-slop-cleaner`/`wiki` 是普通技能。该不一致在本次前已存在，本审计只标记，不改行为。
- **处置建议（机制级初步，待 28 天窗口 + 独立 ADR/批准，不是已执行变更）**：

| target | 确定性 hook | 资产 modelInvocable / 真实 catalog | 历史加载 | 初步处置 |
|---|---|---|---|---|
| cancel | activation（arm） | true / 可见 | 0 | 保留硬路由（独占控制）；**校正非五模式的 arm 写状态语义** |
| ralph | activation（arm，anchored） | true / 可见 | 0 | 保留硬路由（状态预写+显式锚定） |
| autopilot | activation（arm，messageStart） | true / 可见 | 0 | 保留硬路由 |
| ralplan | activation（arm，anchored） | true / 可见 | 0 | 保留硬路由 |
| deep-interview | activation（arm，messageStart） | true / 可见 | 0 | 保留硬路由 |
| ai-slop-cleaner | activation（arm，messageStart） | true / 可见 | 0 | **候选交回原生按需加载**；同时修非五模式写状态不一致 |
| review | guide（不写状态） | true / 可见 | 0 | **候选交回原生按需加载**（当前仅重复注入指引） |
| tdd | guide（不写状态） | true / 可见 | 0 | **候选交回原生按需加载** |
| wiki | activation（arm，anchored） | true / 可见 | 0 | **候选交回原生按需加载**；同时修非五模式写状态不一致 |

- **明确没有做**：不改 `KEYWORD_REGISTRY`、`hook.js`、`skills.js`、任何 `SKILL*.md`/角色卡，不改 `modelInvocable`，不依据历史 0 调用删改能力。最终「哪些保留硬路由/哪些交回原生」需等 28 天窗口数据与用户对状态语义的单独裁决。

## 2. 验证与可复现命令

- `npm test`：**64 files / 637 tests passed**（含 syntax gate、docs dimension/tail/README count gate）。
- `node scripts/audit-dimension-closure.mjs`：omd 面孤儿 0（映射已更新）。
- `node scripts/audit-keyword-routes.mjs --out .omd/phase3/audits/route-baseline.json`：已实跑；输出仅机制/聚合计数。
- `node scripts/phase3-usage-inventory.mjs --init --out .omd/phase3/usage-inventory/snapshot-initial.json`：已实跑并起算；旧 `state.json` 不会被 `--init` 重置。
- `git diff --check`：见提交前记录。

## 3. 未完成（不写 Verified）

1. **28 天观测窗仍在进行**：最早 2027-01-27 11:50:54（Asia/Shanghai）到期；到期前只能称 in-progress。到期后补最终脱敏快照、按频次出 50 技能/33 角色结论，再考虑 Phase 3 Verified。
2. **S10 独立复核**：首轮 REVISE（无 blocker/high；M1+L1–L6）已全部修复并复测；第二轮 **PASS**，无剩余 blocker/high/medium（见 §4）。
3. **路由处置与状态不一致**：`cancel`/`ai-slop-cleaner`/`wiki` 的 arm 状态语义、review/tdd 指引是否交回原生，等窗口数据后需独立 ADR/用户批准；本轮未改默认路由或技能。
4. Phase 4（rc.4 预飞、manifest/patch、OIDC、发布）仍未开始，须待 Phase3 收口与二次签批。

## 4. 独立复核

- 独立只读复核 `phase3-reviewer`（2026-12-30）：首轮 **REVISE（无 blocker/high；1 medium M1，low L1–L6）**，同时确认 **S10 拆分行为等价**、无网络/上传、去重口径正确、路由/状态不一致发现成立。
- 复核发现与处置：**M1** zstd 解码由原始魔数切分改为对齐宿主 `scanZstdFrames` 的结构帧扫描（只解完整帧，撕裂尾帧单独计 `filesTornTail`，不丢前面完整帧）→ 已修并加多段截断/torn Tail 回归；**L1** `--init` 报告泄露绝对 state 路径 → 已移除并加回归；**L2** 原 `confirmed…` 配对过强 → 改名 `noticeThenSkillLoadPairsByTarget`，同归档贪心 1:1 上限并注明非因果；**L3** 无 catalog 时机制文案误称已确认、忽略 incomplete → 动态文案 + 只看完整 catalog；**L4** ADR/roadmap 仍有“8 路由/未实施”→ 已改 9 路由（含 wiki）与 Phase 3 in-progress；**L5** stripTypeScriptTypes 注释 → 更正为 Node 24 仍发 ExperimentalWarning；**L6** CLI 组合校验 + test 标题/未用 import → 已修。
- 修复后复跑：目标 5 文件 **46/46** tests；全量 **64 files / 637 tests passed**；`git diff --check` 干净。
- **第二轮只读复核（同一独立 reviewer）：VERDICT PASS**——无剩余 blocker/high/medium；M1 与 L1–L6 逐项确认已修，S10 行为等价；README 64 files / 637 tests 与实际一致。
