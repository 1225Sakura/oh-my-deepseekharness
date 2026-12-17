---
name: hud
description: omd 会话的状态可见性——HUD 五要素（模式、轮次、story、agent、todo）与三个已落地承载面：MCP omd_hud_render/omd_hud_summary、web GUI 右侧边栏 HUD 面板（client half）、/oh-my-dsh/hud.json 数据路由
metadata:
  omd-when-to-use: 用户问起 HUD/状态栏设置、想要持续的会话状态可见性、或问"我的 HUD 在哪"。v0.4 起三个承载面均已落地；CLI 会话无面板时经 MCP 工具拿同款摘要。
---

# hud（状态可见性）

> **v0.4 现状（诚实）**：OMC 的 HUD 是 Claude Code 的 `statusLine` 脚本，dsh 没有状态栏面——但 omd 的 HUD 已经以 dsh 原生形态落地三层：
>
> 1. **Client half 面板**（`lib/client.js`）：dsh web GUI 右侧边栏注册 tab 类型 `omd-hud`（guide 页「omd HUD」胶囊打开），自适应轮询 `/oh-my-dsh/hud.json`（活跃 5s，内容不变退避至 ≤30s） 渲染语义化面板：preset 三档（minimal/focused/full，缺省 focused）。**0.9.1 视觉**：继承 dsh design-platform 的 `--dsw-*` token（亮/暗自动跟随，无阴影无重圆角）——左侧 3px 状态色轨 + 顶部状态行（状态点 + 模式中文名 + 模式 id + 右侧状态文字，「什么在跑、健不健康」一眼可见）、字段区紧凑两列（阶段/轮次 · 代理/故事 · 最近活动；标签 label-secondary、值 tabular-nums，等宽只用于标识符/路径/数字）、PRD 真进度条、记忆一行三计数；空态=「待命」状态行 + 上次活动 + 「在会话里说」触发词列表（hint 随 modeCatalog 下发）+ 监测目录脚注。tier 三档色档（正常/警告/危险，颜色来自宿主 state-success/warn/error token、必带文字标记）。面板可见性前提：dsh web 宿主加载 omd 插件并已重启以装载 client bundle（HMR 不覆盖新插件激活）。
> 2. **数据路由**（`lib/hud-route.js`）：web 宿主 exact GET `/oh-my-dsh/hud.json?cwd=`，面板的取数面（loopback 只读、no-store；?cwd= 可覆盖默认宿主进程锚点）。响应在五要素 summary/card 之外下发 `detail`/`modeCatalog`/`preset` 面板私有键（不进 MCP wire）。CLI 会话无 webServer → `hudRoute` probe 记 skipped，不是降级。
> 3. **MCP server 面**：`omd_hud_render`（五要素 summary JSON + 至多 8 行中文状态卡文本）/ `omd_hud_summary`（纯 JSON）——任何会话（含 CLI）立即可用，数据源严格只有 `omd_state_get_status` + `omd_notepad_stats` 两个现成读面（lib/hud.js 设计约束——该约束仍适用于 MCP wire 面；/oh-my-dsh/hud.json loopback 私有面已经 P2 一次性修订扩展，修订来源=.omd/plans/ralplan-omd-upgrade-hud-observability.md ADR）。
>
> statusline 持续渲染在 dsh 的等价物就是这块右栏面板（webServer/client bundle 形态），不是终端状态栏——语义差异如实记录。

## HUD 该显示什么（内容契约 v1）

五要素（`lib/hud.js#HUD_FIELDS`，逐字段 diff 的遍历序）：

| 要素 | 语义 | 数据源 |
|---|---|---|
| mode | 全部活跃模式名（无活跃 → `idle`） | `omd_state_get_status` |
| round | 最新活跃模式的 iteration | `omd_state_get_status` |
| story | 最新活跃模式的 current_story | `omd_state_get_status` |
| agents | 最新活跃模式的 active_agents 计数 | `omd_state_get_status` |
| todo | notepad 三区计数（working/priority/manual） | `omd_notepad_stats` |

> **agents 计数语义（U6 过渡澄清）**：该计数读取模式状态里**领队显式写入**的 `active_agents` 字段——team 运行时本身不自动写它，未写时显示 0 属正常而非故障。team 队员的生命周期明细（workerId/role/status/心跳时长）以 `omd_team_registry` MCP 工具与 `.omd/team/<runId>/registry.json` 为权威数据面。多行 agent 树（U6）的数据面方案由其立项 ralplan 裁决。

渲染契约（至多 8 行有界）：`renderCard` 标题「[omd] 编排状态」；活跃态=模式/阶段/轮次/代理/记忆五行（中文标签）+ 可选「故事」行（主模式有 current_story 时，优先于小注）+ 次要模式小注（「另有 N 个…」，行数预算够才补）；stale 时附「状态超过阈值未更新（stale；上次更新：<updatedAt>）」（阈值随模式配置而定，不写死）；空态=「当前没有运行中的 omd 模式。」+ 五模式引导行（模式名+中文名+一句话启动示例）+ 记忆行。活跃样例：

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

面板私有数据面（仅 `/oh-my-dsh/hud.json` 下发，不进 MCP wire）：`detail`（{primary, modes[]}，fresh-first，透传 label/current_phase/stale 等状态字段）、`modeCatalog`（五模式「模式名+中文名+启动 hint」常量目录——`hint` 0.9.1 起随发（`autopilot <你的任务>` / `ralph: <任务>` / `用 team 做 <任务>` …），单源自 lib `MODE_LABELS`/`MODE_HINTS`，client 只渲染不内置；无 hint 条目回落 mode id）、`preset`（minimal/focused/full，缺省 focused，来源 dsh Config 键 hud.preset）。

> **P2 修订记录（U8）**：hud.json 私有面数据源由 `omd_state_get_status` + `omd_notepad_stats` 扩展为再加 `.omd/team/*/registry.json` 聚合（`workers` 键）与 `.omd/state/events.jsonl` 聚合（`toolCalls` 键）；该扩展仅 hud.json 私有面生效（loopback 只读路由 `/oh-my-dsh/hud.json`）；MCP wire 面（`omd_hud_render`/`omd_hud_summary`/`omd_state_get_status` 形状）零变化。修订来源=.omd/plans/ralplan-omd-upgrade-hud-observability.md ADR。

**workers / toolCalls 新数据面（仅 hud.json，U8 一期）**：

- `workers={list, truncated}`（对象包非裸数组）：list 元素恰六键 `{runId, workerId, role, status, spawnedAt, lastHeartbeatAt}`（不透传 registry.stale）；run 目录按 mtime 新者优先扫描，收满 50 名提前退出并标 `truncated:true`；list 内按 spawnedAt 新者优先。
- `toolCalls={total, byTier:{low,medium,high,explicit}, fallbackCount}`：聚合自 `.omd/state/events.jsonl`（append-only 派发事件总线，route/fallback 两类事件）；byTier.explicit 桶计 explicit=true 事件，low/medium/high 桶仅计 explicit=false 且 tier 非 null 事件。
- **events.jsonl 尾部窗口语义**：读面只取尾部 64 KiB（DEFAULT_EVENTS_WINDOW_BYTES）——`total`/`fallbackCount` 均为窗口内计数；旧 fallback 滑出窗口后 fallback>0 的 warn 色档自动消退，这是有意的「近期信号」语义，不是 bug。
- **events.jsonl 轮转（U8 二期）**：账本超过 `EVENTS_ROTATE_BYTES`（1 MiB）时锁内改名为主档 `events.jsonl.1`（单档归档；改名失败仅 warn 不阻断派发；ENOENT 首写跳过轮转）。读面/聚合只见当前主档——旧档有意落在「近期信号」窗口之外。跨进程 rename 竞态最坏=一行落 .1（不撕裂不丢失）。
- **trace.jsonl 体量守卫**：trace 读面取全量（seq/end/hypothesis 语义依赖），超过 `TRACE_MAX_BYTES`（8 MiB）策略性拒绝并给结构化错误（path/actualBytes/limitBytes）——请另开新 trace。
- **CLI 双端口径（EL2）**：CLI 会话下 hud.json 路由注册为 `enabled:false`（webServer 缺席）并以 skip 通告——设计内确定性降级，非静默吞没。
- **toolCalls.total 计数口径=路由判定**：落盘挂钩点在 model 校验/spawn 闸门之前，故含后续校验失败/spawn 失败车次（与 [routing] logLine 的 1:1 口径仅对成功派发成立）。
- **full preset 两区**：「队员」区（U6 起为**自适应 run 分组两级树**——workers.list 含 ≥2 个 distinct runId 时渲染组头行「run …<runId 末 8 字符> · N 名」（N=组内已渲染队员行数；截断腰斩 run 时由截断提示行兜底联读消歧）+ 队员行缩进（paddingLeft 12）；队员行内容仍为 workerId/role/status/心跳时长，truncated 时附截断提示行，一期纯时长显示、无 stale 阈值推导。单 run（list 全同 runId）保持 U8 平铺原状零组头；树上限=run 根→队员行两级，不虚构更深层级）与「工具调用」区（路由判定计数/tier 分布/fallback 行，fallback>0 时数值带 warn 色）——focused/minimal preset 不含两区，payload 缺键时跳过不炸。
- **版本交叉免疫（U6）**：旧 client 收到含 runId 的新 payload → 忽略新键照 U8 平铺渲染，不炸；新 client + 旧 server（payload 缺 workers/toolCalls 键）→ 两区整体跳过不炸；runId 字段缺席时组头兜底「-」（server 侧 `registry.runId ?? run.name` 恒非空，lib/hud-route.js:52）。

**counts / effort 数据面（2026-12-09，仅 hud.json 的 `detail` 面；MCP wire 不含）**：

- `detail.counts={scope, toolCalls, toolErrors, subagents, skillLoads[, sessions]}`：全程计数（上游 OMC「count tool, agent and skill calls over the whole transcript」的 omd 承载）。**口径如实**：由 interventions 台账在**进程内**监听 `tools/result` / `subagent/start` 累计——自会话进入台账起计，**不是存档回放**：宿主重启归零、恢复的会话从恢复点起计；台账最多保留 64 个会话（超出逐出最老者）；`subagents` = 该会话派发过的子代理数（含已结束者）；`skillLoads` 只计工具名为 `skill` 的调用。
- `scope` 三态：面板座带 `sessionId` 时请求 `?session=<id>`（字符集校验；非法/缺席即按工作区聚合）→ `session`（本会话）；台账没有该会话 → `cwd`（本工作区全部已知会话合计，附 `sessions`）；都没有 → `none`，此时**不注入** `counts`（卡与面板都不显示）。顶层键集白名单不变（计数只进 `detail`）。
- `detail.effort={map, last}`：`map` = 生效 Config 的 `tierEffort`（档位→推理档位）；`last` = events.jsonl 尾部最近一条带 `effort` 的路由事件 `{effort, tier, at}`（只读面，尾部 64 KiB 窗口语义同上）。
- **卡面**：`renderCard` 在 8 行预算内加一行 `计数: 工具 N（错 E）· 子代理 A · 技能 S`（工作区聚合带「本工作区 N 会话合计」后缀）；`omd_hud_render` 的 MCP 卡面不含 counts/effort。**面板**：full 预设出「本会话计数」与「推理档位（tierEffort）」两区；计数在 full 与 focused 都是 KPI 瓦片（数值在上、标签在下；有错时「错 N」紧邻数值、同一基线，用文字级危险色，值保持主文字色），minimal 只出卡。
- **实时上下文（2026-12-11，H-B）**：面板座位的标准 props 带 `useProjection`（宿主槽位契约），面板读官方会话投影 `contextPressure`（占用率=projectedTokens ?? pressureTokens ÷ contextWindow，取整百分比）与 `contextBreakdown`（系统提示/工具定义/消息三类在「三类之和」里的占比——官方口径是启发式估算、不求和、不代表总量）；一条条：总宽=占用率（占窗），内部按三类占比切分——与第一方「一条按占用长度画、内部按构成切分」同形；窗口未知时只能是满宽构成条，并点明「相对占比，非占窗」。算法与配色逐条照第一方 ContextMeter。座未注入、两键皆空或抛错 → 整面缺席，退回下面的静态字符面。
- **视觉语法（2026-12-11 以 dsh-context 为基准重做）**：浅灰画布 + 白卡（12px 圆角、1px 边框、微阴影、卡间 12px），一张卡回答一个问题；KPI 瓦片数值在上、标签在下；占比用 10px 构成条 + 图例行（右侧两列等宽数字，占比用最大余数法凑成 100）；每个数字带可聚焦的「?」口径提示；贯穿全高的 3px 状态色轨已移除（状态由状态卡的色点 + 文字承载，画布顶部留一条 2px 线）。
- **宿主投影卡（hud-cockpit P1，2026-12-12）**：面板读 7 个宿主官方会话投影（`goal`/`todos`/`userQuestions`/`subagent`/`subagentTiming`/`tokenUsage`/`modelSelection`，调用序列固定）——「目标」卡（目标句、轮次、阶段文字、任务清单）、「需要你」卡（待回答的提问 + omd 干预信号，全空不出）、「谁在干活」卡（子代理身份与计时）、「代价」卡（token 四桶两列 + 模型；只显示用量不估算成本）。投影缺席即不出卡。
- **omd 自有投影与活动时间线（hud-cockpit P3，2026-12-14）**：omd 经 `ctx.sessionProjections` 注册会话投影 `omdActivity`（`lib/projection/`，可选缝：注册表缺席不注册、不公告）——把宿主会话事件折成逐轮计数与旗标（调用按种类：文件/命令/omd/网页/其他；`omd_delegate` 调用成派发旗标并带角色与档位；技能加载按技能名计数；错误按 callId 对回工具名）。面板出「活动」卡（逐轮堆叠柱，点柱看该轮摘要：统计 + 轮次大纲的问答；full 另有图例与最近事件）与「已加载技能」卡。「谁在干活」卡在 full 里逐个列出干预台账里的代理（运行中在前）；focused 只给计数（U8/AC11：队员明细区是 full 专属）。
- **交互层与双语（hud-cockpit P2，2026-12-14）**：口径气泡由面板自绘——元素只挂 `data-tip`，根节点事件委托在滚动容器之外画气泡（夹在面板宽度内，下半部往上弹），不再用原生 `title`；交互态与动效只在作用域样式表 `HUD_CSS`（禁 `transition:all`、尊重减少动效、只用宿主 token）；加载态骨架屏；任务/最近事件/技能三张清单超过阈值给「展开全部（N）」链接式按钮（一个 `expanded` 状态对象）。预设按六个问题排卡：focused = 首卡 → 需要你 → 目标与任务 → 主模式 → 上下文 → 时间线 → 计数 → 记忆；下钻类（谁在干活、已加载技能、其他模式、工具调用、推理档位、代价、数据面）归 full。**中英双语**：面板文案在渲染树出口统一本地化（真 React 元素走 `cloneElement`；用户内容——目标句、待办、提问、轮次摘要——标 `data-raw` 原样放过；面板目录文案随 `?lang=` 跟宿主 UI 语言）（`localize`：整句字典 → 语序规则 → 片段规则；用户内容放过），语言跟宿主 UI 的 locale（`ctx.get('locale')`，可选依赖），缺席中文、其他语言回落英文；**服务端下发的文案跟 omd 的 `Config.language`**（模式名与触发提示，`language: en` 时英文；干预消息由客户端规则翻译）。覆盖面由测试钉住：英文环境下镜子的全部场景不残留中文、中英两次渲染的元素属性逐个相同、源码里每条中文可译或在豁免单上。
- **编队泳道与设置卡（hud-cockpit P4，2026-12-17）**：team 模式活跃时出「编队泳道」卡——五段流水线轨道（plan → prd → exec → verify → fix；当前阶段取自 team 模式状态的 `current_phase`，「已交接」取自 hud.json 的 `detail.handoffs`＝该阶段写过 `omd_handoff_write`），下面每个队员一条泳道（运行中 / 已结束 + 存活时长，读自 omd 干预台账）。设置卡由脚注的「设置」链开合：预设四选一（服务端默认 / 精简 / 聚焦 / 完整）与四张可选卡（计数 / 上下文 / 活动 / 记忆）的显示开关，只存浏览器本地 `localStorage`（`omd-hud.prefs.v1`），不改服务端 Config、不进 hud.json。三并发压测场景（`stress-three`）在镜子里同页渲染三个 full 面板。
- **改面板先照镜子**：`node scripts/hud-preview.mjs` 把真实 bundle 渲染成亮/暗页面（内联宿主令牌样式表），用无头截图与 DOM 量测评审——沙箱测试只能断言结构与文案，「精致」必须渲染出来看。
- `detail.context={protocolChars, catalogChars, core, extension, skills}`（2026-12-10，用户 D5-A）：上下文固定负载——`protocolChars` 是**注册期**用与注入同源的 `renderProtocol({config})` 求出的协议段字符数（「已注入」指 omd 协议段已注册，不是逐请求探针）；技能目录分层统计与 `omd_context_audit` 同源（`tierStats`）。静态面、不随请求变化；逐请求的装配实测仍用 `omd_context_audit`。卡面在预算内加一行 `上下文: 协议段 N 字符 · 技能目录 M（core a / ext b）`（优先级 全程计数 > 多模式小注 > 干预信号 > 上下文——静态数字最低，动态告警先占预算）；面板 full 与 focused 都出同一张「上下文（固定负载）」卡（协议段 / 技能目录两行键值）；有实时投影时这张静态面降为 full 里的一小节明细；`omd_hud_render` 的 MCP 卡面同样不带 context（与 counts/effort 同口径）。形状校验：五个数值字段齐全才注入，缺字段不显示 `?` 或假 0。
- **退避**：面板空转退避 key 取 `{summary, lastActivity, detail.tier/modes/prd/interventions}`——**不含卡面与计数**（否则每次工具调用都把轮询复位到 5s）。
tier 色档（仅 client 面板；MCP 卡恒纯文本、禁 ANSI）：ok=状态正常（活跃且非 stale）；warn=警告（主模式 stale，或活跃模式 current_phase 为 fix 且 fixLoops≥2）；danger=危险（任意活跃模式 state 为 failed）。hud-route 私有侧另在 toolCalls.fallbackCount>0 且原档为 ok 时把下发的 detail.tier 提升为 warn（danger 不降级，lib/hud.js deriveTier 零改动）。色档经 data-tier 属性落 DOM，且必带文字标记（状态正常/警告/危险）——颜色不是唯一信息载体。

名实分离注明：五要素数据契约（mode/round/story/agents/todo）与工具名 `omd_hud_render`/`omd_hud_summary` 保持不变；卡与面板的呈现已更名「编排状态」并改用中文标签——上卡的「阶段」（current_phase）替代「故事线」（current_story）属呈现层选择，数据面照旧透传 story；旧称「HUD 摘要卡」仅存于历史版本。

## 各会话形态怎么拿 HUD

- **dsh web GUI**：右侧边栏 guide 页 →「omd HUD」胶囊（或已固定的 omd-hud tab）。面板不出现 → 先 `/omd-doctor` 看 `hudRoute` 探测行与 client bundle 装载（宿主需重启装载新 client 插件）。
- **任意会话（含 CLI）**：`omd_hud_render` 一句话拿卡；或自行 `omd_state_get_status` + `omd_notepad_stats` 两调用派生（契约同上表）。
- **队员/审查场景**：`omd_hud_summary` 拿纯 JSON 供机器消费。

## 诚实回答 HUD 问题

- **不要**往 `~/.claude/` 写脚本、不要编辑 `settings.json`——这些面在 dsh 下不存在。
- 面板不自动出现 = 大概率宿主未重启装载 client bundle，或 CLI 会话（本就该用 MCP 面）；如实诊断，不要承诺"刷新就有"。
- 数据路由只读且仅 loopback；/api 桥的 cookie 鉴权不覆盖它——暴露面是模式/计数级低敏摘要，此边界已记录在 lib/hud-route.js 头注。

## 状态契约

hud **不持模式状态**、不写任何东西——它是可见性技能。读面：`omd_hud_render` / `omd_hud_summary` / `omd_state_get_status` / `omd_state_list_active`；绝不调 `omd_state_write`/`omd_state_clear`，绝不碰文件。
