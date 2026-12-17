# omd 退役兼容矩阵（compat-retirement）

> 目的：把「退役」从静默缺失变成可查文档——每个退役名都有 omd 等价物或显式差异说明（共识计划 W3-2/W3-4，Principle 2「可发现性即完整性」）。
> 来源（仓库实证）：上游处置 = reference/oh-my-claudecode/.github/CLAUDE.md:31「**Retired in 5.0.0 (removed, not aliased)**」＋完整 16 名单；别名机制实证 = reference/oh-my-claudecode/src/alias-retirement/registry.ts（learner→skillify 于 5.0.0 退役；psm→project-session-manager、cancel-ralph→cancel 别名存活）；omd 等价物 = assets/skills/ 名册 + lib/keywords.js 注册表逐项盘点。
> 口径：上游「移除不设别名」≠ omd 无等价物——omd 以本矩阵提供**显式继任映射**，旧肌肉记忆一查即达。

## A. 退役触发词（lib/keywords.js RETIRED_KEYWORDS，命中即吞并提示继任者）

| 退役词 | omd 继任者 | 差异说明 |
|---|---|---|
| ultrawork / ulw | autopilot | `autopilot <任务>` 全自治流水线（goal 续跑）；ultrawork 的并行面由 team 承载 |
| uw | autopilot | 同上 |
| ccg | autopilot / team | 生成引擎类任务走 autopilot；多代理协同走 team |

## B. OMC v5.0 退役 16 技能 → omd 等价物

| 退役技能 | omd 等价物 | 等效工作流配方 | 差异说明 |
|---|---|---|---|
| ultrawork | autopilot | `autopilot <任务>` | 并行子任务面→team |
| ultraqa | verify + omd-agent-quality-strategist | verify 门禁（证据）+ 质量策略评审（风险加权测试深度，GO/NO-GO） | 上游为独立循环 skill；omd 拆为门禁+角色 |
| ultrapilot | autopilot（长目标加 ultragoal） | `autopilot <目标>`；持久多目标用 ultragoal | 上游多模式合一 |
| swarm | team | 「用 team 做…」五阶段流水线（plan→prd→exec→verify→fix≤3） | 上游 4.1.7 起 swarm 已被 team 取代 |
| pipeline | graph 或 team | 确定性 DAG→graph（journal/fence）；阶段编排→team | 按确定性需求二选一 |
| merge-readiness | review + omd-agent-git-master + verify + team_merge_plan | 合并前配方：review（缺陷/风险）→ git-master（分支/历史）→ verify（证据）→ team_merge_plan（冲突候选+合并序） | 上游为单 skill；omd 为四件套配方（能力超集） |
| deep-dive | trace + analyze | 证据追踪：trace_begin/event/summary；只读深析：analyze（置信度+证据边界） | 上波单通道；omd 双通道分工 |
| sciomc | plan + omd-agent-architect | 结构化思辨入 plan，架构健全性由 architect 角色卡评审 | 同上拆分逻辑 |
| ccg | autopilot | 同 A 表 | — |
| omc-teams | team | 同 swarm 行 | — |
| setup | omd-setup | 安装/配置指引 + /omd-doctor 验装 | 更名 + 诊断面增强 |
| mcp-setup | omd-setup + omd-doctor | MCP 注册走 omd-setup；连通性冒烟走 omd-doctor（真握手计数） | 拆装分离 |
| omc-reference | wiki + /omd 帮助面 | 知识沉淀 `用 wiki 记录/查询…`；能力速查 /omd（全技能目录） | 上游手册型；omd 为知识库+速查双面 |
| learner | skillify + notepad/omd_memory_* | 经验提炼 skillify；持久记忆 notepad_write_priority / omd_memory_set | 上游 registry.ts 实证 learner→skillify；omd 记忆面为增值承载 |
| writer-memory | notepad 三区 | notepad_write_priority（永久）/write_working（7 天）/write_manual（永不清理） | 记忆分层化 |
| local-build-reminder | 无直接等价（如实差异） | 语义替代：omd-doctor（注册/冒烟诊断）+ events_read（派发审计面） | 构建提醒属宿主/CI 通知承载，dsh 无此事件面——依赖宿主，不硬造 |

## D. 0.9.0 退役面（dsh 0.2.x 收窄 + 宿主缝迁移）

| 退役项 | 继任者 | 差异说明 |
|---|---|---|
| `omd_lsp_start` / `omd_lsp_stop` / `omd_lsp_status` / `omd_lsp_document_symbols` / `omd_lsp_diagnostics` | `omd_lsp_query`（+ 宿主 `dsh-lsp-stdio` 行 config） | 语言服务器进程管理整体归宿主 seam；**symbols/diagnostics 不再提供**（seam 闭集只有 4 个语义操作）；新增 implementation/hover |
| Config `codeIntel.lspServers` 注册表 | 宿主 `@deepseek-ai/dsh-lsp-stdio` 行的 `config`（command/args/扩展名映射） | omd 不再自管服务器生命周期；配置位置从 omd 行迁到宿主 lsp-stdio 行 |
| `vscode-jsonrpc` / `vscode-languageserver-protocol` / `vscode-uri` 可选依赖 | 无（删除） | ~300 行自研进程管理 + 3 依赖一并退役；`npm install` 不再拉 vscode-* |
| `@deepseek-ai/dsh-mcp-client` peer | 无 | omd 代码零引用（MCP 时代遗留）；peer 清单 8→7 |
| dsh 0.1.2 / 0.1.5 / 0.1.7 兼容线 | `>=0.2.2-rc.1 <0.3.0-0 \|\| >=0.3.0-rc.3 <0.4.0-0`（0.9.1 抬下限自 `>=0.2.0-rc.1`；0.2.3 线 2026-12-09、0.3.0-rc.3 线 2026-12-17 均先挡住、`scripts/preflight-host.mjs` 预飞行全绿后纳入） | 四线并集收窄为 0.2.x 单线；0.9.1 抬到真实可用线 0.2.2（subagent-names）；devDeps 钉实装 0.2.2-rc.5；`tests/package-peer-range.test.js` 对本机宿主真实版本断言 |
| team 技能里的 `spawn_teammate` | `subagent` / `subagent_fork`（可命名）或 `omd_delegate({ role, name })` | `spawn_teammate` 是幻觉名（宿主从未有此工具）；宿主 0.2.2 subagent-names 后 `send_message({ agent })` 按名寻址 |
| team/cancel 对 `interrupt_agent` 的默认依赖 | shutdown `send_message` + `list_agents` 确认 | 宿主 0.2.2-rc.1 内置预置默认关闭 `interrupt_agent`；仅在工具面存在时才用 |
| `package.json` `files` 内 `null` 条目 / keywords `graph-dag` `mcp` | 无 | 误入与过期元数据清理 |

## E. 0.9.1 兼容加固退役面（对 dsh 0.2.2-rc.5，详见 `docs/host-compat.md`）

| 退役项 | 继任者 | 差异说明 |
|---|---|---|
| 斜杠命令追问 `source: { kind: 'user' }` | `plugin:oh-my-dsh:command-followup`（`lib/sources.js` COMMAND_SOURCE） | 宿主把 `kind:'user'` 视为宿主鉴证的人类输入（`dsh-tool-goal` requireDirectHuman）；插件以 'user' 注入=伪造人类授权。追问轮不再是人类轮次 |
| `/omd-cancel` 追问里的「先 get_goal 再 update_goal(pause)」 | 命令层 `pauseGoalDirectly`（软探测 `ctx.get('goals')` → `goals.pause`） | 宿主 `/goal pause` 同款权威路径：invocation 本身就是人类直接动作；模型在追问轮调 pause 会被宿主拒绝 |
| 注入 source kind `oh-my-dsh:keyword-hook` | `plugin:oh-my-dsh:keyword-hook` | 宿主第三方生产者约定 `plugin:<name>`；**旧形态只读识别**（`isOmdSource`），历史存档重扫惰性、不改写 |
| 手抄 v4 准入四分支的回归测试（引用过期行号） | `tests/compat/v4-admission.test.js` 宿主真模块 oracle（两道门） | 规则变了会红；负对照钉死退役形态与裸字符串 |
| `omd_lsp_query` 无条件注册 + 「请安装 dsh-lsp」提示 | 缝缺席不注册 + probe 如实说明（dsh 0.2.2-rc.5 未分发 dsh-lsp） | 注册一个必然报错的工具只会污染 schema；定义仍在 28 项清单，开关全开时注册 37/38（`tools.trace`/`tools.events` 默认关再 −5 → 32） |
| peer 全部 `optional:true` | 硬 inject 的 6 包 `optional:false`，仅 `dsh-llm`/`dsh-storage-domain` optional | `peerDependenciesMeta` 如实反映硬/软依赖；`dsh-subagent` 进 peer 清单 |
| 技能 frontmatter 顶层 `when-to-use:` / `tier:`（Agent Skills 规范白名单外的自定义键） | `metadata.omd-when-to-use` / `metadata.omd-tier`（规范扩展位） | 官方校验器 skills-ref 对顶层多余键报错；96 个 `SKILL*.md` 值逐字节迁移，加载器旧写法只读兼容；`tests/assets/skills-spec.test.js` 守门 |
| `omd_delegate` 的 legacy `start(provider, request)` 回退（0.1.x/0.2.0 线派发 API） | 已删：只认 `startActivation(spec)`，缺席即抛形状不兼容错误 | engines 下限 ≥0.2.2-rc.1 保证 `startActivation` 在场；宿主 0.2.2/0.2.3 运行时原型都没有 `start`（`tests/compat/host-seams` + `delegate-contract` 钉死）。回退只被单测假服务覆盖过，从未对真实 0.2.0 宿主 exercised |
| `omd_delegate` 的 `startActivation({ request: { parent, prompt, … } })` 嵌套 spec | 扁平 spec：`prompt/parent/agentOptions/maxDepth` 在顶层 | 0.9.0 误读 `SubagentActivationSpec extends Omit<SubagentStartRequest,…>`；真宿主 `startActivation` 首行读 `spec.parent.id`，嵌套形状自 0.9.0 起 TypeError（`omd_delegate` 实际不可用）。单测 stub 曾同样写错而绿灯；现 stub 复刻宿主首行检查，`tests/compat/host-seams.test.js` 对已安装宿主源码+类型钉死契约 |

## defer 台账 schema

defer 裁决（共识计划 W2）的登记模板；登记处 = `.omd/state/defer-ledger.md`（运行态，gitignored 不入库）——**本节为已提交资产的 schema 锚**，fresh clone 可据此初始化台账。

| 字段 | 说明 |
|---|---|
| 项 | defer 的能力名（对应共识计划 W2 表 #） |
| 计量处 | 点燃判据在哪里计数（文件/登记行/需求记录） |
| 复核触发点 | 何时复核（如：每次 parity 重基线轮） |
| owner | 责任主体（非事件名） |
| 当前状态 | waiting / ignited / closed |

模板行：`| <能力项> | <计量处> | <复核触发点> | <owner> | waiting |`
硬约束（共识计划 P4）：缺任一三要素的 defer = 变相悬挂，不予通过。

## 软别名机制评估（W3-4 决定记录 · 2026-10-29）

**Decision**：RETIRED_NOTE 升级为「提示 + 携带继任用法示例」；否决「退役词直接激活继任模式」的真别名。

**评估**：现状 RETIRED_NOTE 只说改用 autopilot/team，用户需自行回忆用法形态。升级后示例随提示同行到达（如 ultrawork <任务> → `autopilot <你的任务>` / 「用 team 做…」），迁移成本降为零跳转。真别名（输入旧词→直接启动继任模式）被否决：肌肉记忆迁移应当显式——旧词静默变形会让用户在不知情的状态下启动重型编排，违背 omd 关键词面「显式优先」的一贯立场（team 无关键词触发同理）。

**Consequences**：核查实证——现行 RETIRED_NOTE 文案已携带继任用法示例（如 `autopilot <你的任务>` / 「用 team 做…」），升级项实为已完成态，无需改码；退役体验从「撞墙」变「指路」；无新增触发词，关键词面零膨胀。

**Follow-ups**：每次上游退役名单变化时同步本文件 A 表与 RETIRED_NOTE 示例。
