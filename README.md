# oh-my-dsh (omd)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE) [![Node.js >=22.19.0](https://img.shields.io/badge/node-%3E%3E22.19.0-brightgreen)](https://nodejs.org/) [![Tests: 626 passed](https://img.shields.io/badge/tests-626%20passed-brightgreen)](./tests)

**DeepSeek Harness 的多智能体编排层** —— OMC / OMX 编排理念的 dsh 宿主适配实现。
Multi-agent orchestration layer for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness), adapted from:

- [oh-my-claudecode (OMC)](https://github.com/Yeachan-Heo/oh-my-claudecode) — Claude Code 编排层
- [oh-my-codex (OMX)](https://github.com/Yeachan-Heo/oh-my-codex) — Codex 编排层

omd 以单个 dsh 插件交付：注入编排协议到系统提示词、注册 50 个 skill 目录（**分层目录**：core 13 带全文描述常驻，extension 37 只带压缩摘要——目录 token 省 30%）+ 33 个 `omd-agent-*` 角色卡（66 个双语文件；角色卡不进目录，派发时内联全文）与 3 个斜杠命令、提供 38 个进程内注册的 `omd_` 前缀工具（`ctx.tools.register` 直注册，无子进程；`cwd`/`sessionId` 自动从会话锚派生）。三种执行模式（autopilot / ralph / team）：autopilot 与 ralph 由 dsh 原生 `goal` 循环驱动前台迭代；team 由宿主原生 subagent 面承载（`subagent`/`subagent_fork` 按名编排 + `send_message`/`list_agents`/`wait_agent`），omd 只贡献五阶段纪律与交接文档。0.9.0 新增四个自愈面：**上下文审计**、**飞行前扫描**、**干预面**、**安全门**。

---

## 安装 / Install

```bash
# 发布后（npm 包名 @sakura12/oh-my-deepseekharness——注意裸 oh-my-dsh 是 npm 上另一个已停更的包）
dsh plugin --profile <profile> add @sakura12/oh-my-deepseekharness

# 本地开发（指向本仓库路径；以你的检出路径替换）
dsh plugin --profile <profile> add /path/to/oh-my-deepseekharness
```

> `<profile>` 是 dsh 的隔离配置/插件组合单元（本机如 `web`）；`dsh plugin` 实为转发 pnpm 到该 profile 目录，add/remove 均用 npm 包名。**装完必须重启或重载 profile**（重开 `dsh web`）再开新会话，插件树才会重载生效——然后在会话里输入「setup omd」走安装向导，或直接 `/omd-doctor` 验装。

要求：**dsh 0.3.0 线宿主自身要求 Node.js `^24.22.3 || >=26.13.1`**（omd 包内 `engines.node` 仍保留 `>=22.19.0`，实际组合以较严者为准）；**dsh 宿主 `>=0.2.2-rc.1 <0.3.0-0 || >=0.3.0-rc.3 <0.4.0-0`**（0.9.0 收窄到 0.2.x 线，0.9.1 抬到真实可用线 0.2.2——team 协议与 `omd_delegate({name})` 依赖 0.2.2 的 subagent-names；实装 0.2.2-rc.5 实测全绿；0.2.3-alpha.4 经**预飞行**验证后纳入——`node scripts/preflight-host.mjs` 在临时目录装新宿主线跑 oracle 与三个真实轮次脚本，全绿才纳入范围；`tests/compat/` 用宿主真模块做准入/seam oracle——宿主 `dsh-app-boot` 用 `includePrerelease:true` 判定 engines，rc 预发布线全部覆盖；**0.3.0-rc.3 于 2026-12-17 按同一纪律纳入**——旧范围曾让升级后的宿主拒载 omd，oracle、真实轮次三脚本与放行门在 0.3.0-rc.3 上全绿后以并集放宽，零产品代码改动，见 `docs/host-compat.md` §1.2）。`@deepseek-ai/*` 依赖均为宿主义务（peerDependencies）：硬 inject 的 6 个（tools/skill/system-prompt/commands/storage/subagent）标 `optional:false`，`dsh-llm`/`dsh-storage-domain` 走动态 import 降级路径标 optional（见下文「依赖边界」与 `docs/host-compat.md`）。可选能力依赖（optionalDependencies，缺席显式降级不阻断）：`@ast-grep/napi`（`omd_ast_grep_*`）。LSP 能力自 0.9.0 起走宿主 `ctx.lsp` 能力缝——**dsh 0.2.2-rc.5 未随宿主分发 `@deepseek-ai/dsh-lsp`**，缝缺席时 `omd_lsp_query` 不注册（按能力探测显式降级，`/omd-doctor` 能力矩阵如实说明）。

验装：安装后在会话中输入 `/omd-doctor`（不确定可用入口时先 `/omd` 看速查）。

**开发改动 → GUI 生效（install-local）**：profile 依赖若从 npm 解析（如 `^0.8.1`），仓库里的改动不会到达运行中的 GUI。闭合链路：

```powershell
pwsh scripts/install-local.ps1   # npm pack → 装进 profile → 按提示重启 dsh web
```

> 注意：该脚本是直接覆盖 profile `node_modules` 的快装路径；下次在 profile 里跑 pnpm install/add 会被冲掉。长期方案是把 profile 依赖改为本地路径（`dsh plugin add <仓库路径>`）或发布新版。

---

## 快速上手 / Quick Start

三种执行模式，一句话启动：

| 模式 | 一句话示例 | 说明 |
|---|---|---|
| **autopilot** | `autopilot 帮我做一个 CLI 字数统计工具` | 自然语言触发，goal 驱动的全流程自动编排（访谈→规划→执行→双评审门→沉淀检查点）；命中时飞行前扫描自动随激活块注入 |
| **ralph** | `ralph: 把 README 的测试徽章数字同步到当前实际值` | 显式触发：行首 `ralph:` 或「用 ralph …」（锚定守卫防误触发；`/ralph` 斜杠形态经技能面加载，同效）；PRD + 证据契约的迭代循环，前台阻塞 |
| **team** | `用 team 调研插件市场生态并出报告` | 无关键词，只能显式调用；五阶段流水线 + 宿主原生协作面（队员经 `omd_delegate({ role, name })` 或 `subagent({ name })` 命名派发 / `send_message({ agent })` 按名通信 / `team_task_*` 任务板（宿主挂载 agent-team 时）/ `omd_handoff_*` 交接） |

**ralph 分工**（宿主 0.2.2 自带原生 `ralph` 工具）：omd ralph = PRD + 证据契约 + 独立 verifier 签字的前台循环；原生 `ralph` = 无 PRD 的轻量 fresh-agent 循环（只有有界报告、不独立验证）。用户显式要 Ralph 式迭代且不需证据台账时才用原生；要可审计的"完成"用 omd ralph。

三个斜杠命令与取消/诊断入口：

| 操作 | 命令 |
|---|---|
| 速查帮助 | `/omd`（模式关键词 / 技能总览 / HUD 与记忆入口） |
| 取消当前模式 | 输入 `cancelomd`（或 `stopomd`），或斜杠命令 `/omd-cancel` |
| 验装诊断 | `/omd-doctor`（注册计数 / Config / 工具内冒烟 / `.omd` 可写性） |

> 退役关键词 `ultrawork` / `ulw` / `uw` / `ccg` 不再触发，命中时会提示改用 autopilot 或 team（如 `autopilot <你的任务>`）。
>
> 触发词 `code review` / `代码评审` 命中的是**行内指引块**（轻量提示），不是完整 review 技能流程；要完整评审请显式调用（如「用 review 技能评审这次改动」）。

---

## 能力速览 / Capabilities

| 维度 | 内容 |
|---|---|
| 执行模式 | **3** 种：autopilot（goal 循环）/ ralph（PRD 迭代）/ team（五阶段流水线 + 宿主 subagent 面），模式互斥 + 触发守卫防误触发 |
| 角色 | **33** 个委派角色卡（`omd-agent-*`：OMC 19 + OMX 移植 14——api-reviewer / style-reviewer / performance-reviewer / quality-reviewer / quality-strategist / build-fixer / dependency-expert / information-architect / vision / product-analyst / product-manager / ux-researcher / researcher / explore-harness），各带档位（low 5 / medium 17 / high 11）与职责资产；不进模型目录，`omd_delegate` 派发时内联全文 |
| Skills | **50** 个（中英双语资产）**分层目录**：core 13（autopilot / ralph / team / ralplan / deep-interview / cancel / plan / execute / review / verify / tdd / map / omd-doctor）目录带全文描述；extension 37 只带压缩摘要（含 2026-12-10 移植的 `blast-radius`、`fix-ci`）（≤96 字符，省 30% 目录 token；扩展键在 `metadata.omd-*`，frontmatter 合规 Agent Skills 开放标准），命中后经 `skill` 工具加载全文；不确定用哪个先用 `map` |
| 内置工具 | **38** 个 `omd_` 前缀进程内工具定义（`ctx.tools.register` 直注册，无子进程；**默认注册 25 个（有 `ctx.lsp` 缝）/ 24 个（无缝——dsh 0.2.2-rc.5 实况）**——默认关闭 13 个：`omd_trace_*`×4 与 `omd_events_read`（Config `tools.trace` / `tools.events` 开启）+ 2026-12-17 新增 8 个（诊断族 5 个 `tools.diagnostics` + `omd_notepad_prune` `tools.notepadPrune` + `omd_ast_grep_*`×2 `codeIntel.astGrep`），`omd_lsp_query` 按能力探测门控）：状态面 28（`omd_state_*`×5 / `omd_notepad_*`×6 / `omd_prd_*`×4 / `omd_handoff_*`×3 / `omd_events_*`×1 / `omd_trace_*`×4 / `omd_hud_*`×2 / `omd_ast_grep_*`×2 / `omd_lsp_query`×1）+ 插件直注 10（`omd_memory_*`×4 / `omd_delegate` / `omd_context_audit` / `omd_lookout` / `omd_interventions` / `omd_defend_report`+`omd_defend_scan`）；`cwd`/`sessionId` 由 `exec.agent` 会话锚自动派生（cwd 可显式覆盖用于多仓/worktree） |
| 上下文审计 | `omd_context_audit`：审计每次请求携带的固定负载——工具 schema 字符（含 omd_* 归因与最重 Top8）、协议段/运行时 context、技能目录分层统计、粗估 token，给出可执行精简建议（借鉴 dsh-context-doctor） |
| 飞行前扫描 | `omd_lookout`：autopilot/ralph 关键词命中时自动随激活块注入；也可手动调。扫 brief（破坏性命令/密钥/范围模糊）、workspace（脏树/无测试/.env/大文件/.omd 未 ignore）、模式状态（互斥冲突/stale）。**纯建议，绝不阻断**（借鉴 OMC lookout） |
| 干预面 | `omd_interventions` + HUD：监听宿主 `tools/result`/`agent/error`/`subagent/start|end`/`agent/status`，自动检测 repeated-error（同错误 ≥3 次）/ tool-error-storm（60s ≥5 错）/ stale-teammate（队员超 `team.staleAfterMs` 无 end）；HUD 卡与 `hud.json` 的 `detail.interventions` 同步显示；上下文压力经宿主 tokenMeter（借鉴 OMC Intervention + dsh-budget） |
| 安全门 | `omd_defend_report` / `omd_defend_scan`：三缝（`agent/pre-step` + `tools/pre-execute` + `tools/post-execute`）检测间接 prompt 注入（忽略指令/伪造 system/角色重置/外传凭证/隐瞒用户）、敏感路径（.env/私钥/.ssh/.aws/凭证）、密钥形态、破坏性命令。**默认 `monitor`**（全部记录，绝不改决策）；`enforce` 下 block 级→deny/block、ask 级→ask；规则分级可按 code/前缀覆盖（借鉴 dsh-defend） |
| Team 纪律 | 五阶段流水线（team-plan→prd→exec→verify→fix(≤3)→终态）+ 交接文档契约（`omd_handoff_*` 五段固定格式）；协作/生命周期由宿主原生 subagent 面承载，大改动用宿主 `worktrees` 服务隔离 |
| HUD | 三层承载：web GUI 右侧边栏 `omd-hud` 面板（client half，`lib/client.js`，自适应轮询五要素卡：活跃 5s，空转退避至 ≤30s）/ 数据路由 `GET /oh-my-dsh/hud.json`（loopback 私有面聚合 `.omd/state/events.jsonl` 派发事件总线为 `toolCalls`、干预信号为 `detail.interventions`）/ 工具面 `omd_hud_render` `omd_hud_summary`（CLI 会话同款摘要）；2026-12-09 起私有 `detail` 面新增全程计数 `counts`（工具/子代理/技能——进程内累计，宿主重启归零；面板座带 `sessionId` 时经 `?session=` 按会话取）、`effort`（`tierEffort` 映射 + 最近一次下发的推理档位）与 `context`（协议段字符数——注册期与注入同源；技能目录分层，同 `omd_context_audit` 口径）；面板的「上下文」区优先读宿主官方会话投影 `contextPressure` / `contextBreakdown`（座注入 `useProjection`，与聊天输入框环形计量器同规则同色），计数为统计瓦片、每个数字带「?」口径提示；面板以 dsh-context 为基准做过视觉重做（浅灰画布 + 白卡、KPI、构成条），`scripts/hud-preview.mjs` 可离线渲染亮/暗页面、`scripts/hud-audit.mjs` 在无头 Chromium 里量溢出/截断/对比度；读 10 个宿主官方会话投影出目标与任务、需要你、谁在干活、代价、活动（逐轮时间线）；自注册 `omdActivity` 会话投影作时间线与已加载技能的数据源；面板文案中英双语（跟宿主 UI 语言），预设按六个问题排卡 |
| 代码智能 | `omd_ast_grep_search` / `omd_ast_grep_replace`（结构化语法检索/重写，$VAR/$$$VARS 元变量，dryRun 默认不落盘）；`omd_lsp_query`（宿主 `ctx.lsp` 缝薄适配器，单工具 4 操作：definition/references/implementation/hover；1-based 游标，locations 相对 workspace 根；**仅宿主提供 `ctx.lsp` 缝时注册**——dsh 0.2.2-rc.5 未分发 dsh-lsp，此时该工具不在 schema 里） |
| Hook | c2 keyword-hook（`agent/pre-step` 原生拦截点，唯一 hook 电线；命中 autopilot/ralph 顺带飞行前扫描；注入消息 source 为 producer-owned kind `plugin:oh-my-dsh:keyword-hook`，过宿主 session format v4 两道准入门——扫描面只认人类 `kind:'user'` 且排除 omd 自产）+ 机械 leaf-guard（`agent/created` → leaf 作用域 `tools.restrict` 隐藏编排工具）+ 安全门三缝监听 |
| 跨会话记忆 | `omd_memory_set/get/list/delete`（宿主 storage domain 承载）+ notepad 三区（priority 永久 / working 7 天 / MANUAL 永不清理）+ autopilot/ralph 收尾沉淀检查点 |
| 路由 | c3 自适应路由（4 特征 + 表上限钳制 + fallback 审计）+ `omd_delegate` 硬路由工具（tier/model 经 spawn 路径强制生效；`tierEffort` 可按档位下发推理档位；可选 `name` 透传宿主 subagent 命名，回传 `name` 供 `send_message` 按名续谈） |

功能点对齐全景（OMC/OMX 45 功能点：✅35 / ⚠️0 / ❌0 / 🚫10 含决定记录）见 `docs/feature-parity-audit.md`。

---

## 配置 / Config

插件配置（cordis Config，schemastery 校验）：

| 键 | 类型 / 默认 | 说明 |
|---|---|---|
| `language` | `'zh' \| 'en' \| 'both'`，默认 `'zh'` | 资产语言：中文 / 英文 / 中文正文+英文术语 |
| `tiers.low` | 模型标识，默认 `'inherit'` | 档位→模型映射；值可为 `provider/model` 或 **`'inherit'`**（继承主会话模型） |
| `tiers.medium` | 同上，默认 `'inherit'` | 同上 |
| `tiers.high` | 同上，默认 `'inherit'` | 同上 |
| `roleOverrides` | `dict<string>`，默认 `{}` | 角色级覆盖，优先于 tiers，如 `{ "omd-agent-code-reviewer": "deepseek/deepseek-v4-pro" }` |
| `tierEffort` | `dict<string>`，默认 `{}` | 档位→推理档位映射，如 `{ "low": "low", "high": "xhigh" }`（宿主 reasoningEffort id，以 provider 的模型档位表为准）；省略的档位继承主会话档位。`omd_delegate` 按最终档位经 `agentOptions.reasoningEffort` 下发（与模型路由独立；显式 model 派发不套用） |
| `tools.trace` / `tools.events` | `bool`，默认 `false` | 低使用工具族开关：`omd_trace_*`×4 / `omd_events_read`（关闭只是不注册，定义清单不变） |
| `tools.notepadPrune` | `bool`，默认 `false` | `omd_notepad_prune` 开关（2026-12-17 新增默认关；全量语料 3,198 会话实测**零调用**） |
| `tools.diagnostics` | `bool`，默认 `false` | 诊断族 5 个工具开关：`omd_context_audit` / `omd_lookout` / `omd_interventions` / `omd_defend_report` / `omd_defend_scan`（2026-12-17 新增默认关；实测合计 12 次调用 = 0.0028%）。**只撤工具面**——defend 三条安全缝与 interventions 事件订阅照常注册，`defend.mode` 的 monitor/enforce 行为与 HUD 干预信号零变化 |
| `stateDir` | 字符串，默认 `'.omd'` | 项目状态目录名（改名注意：协议与技能文档多处按 `.omd/` 举例，改名后文档示例同步失效，非必要不建议改） |
| `autopilot.maxIterations` | 自然数 ≥1，默认 `10` | autopilot 最大轮次（`create_goal` 的 max_goal_rounds 默认值） |
| `autopilot.maxQaCycles` | 自然数 ≥1，默认 `5` | QA 循环上限 |
| `autopilot.maxValidationRounds` | 自然数 ≥1，默认 `3` | re-validation 轮次上限 |
| `team.staleAfterMs` | 自然数 ≥1，默认 `300000` | 队员无心跳 stale 阈值（干预面 `stale-teammate` 规则同口径） |
| `hudRoute` | 布尔，默认 `true` | HUD 数据路由 `/oh-my-dsh/hud.json` 开关（安全阀：该 loopback 只读路由无鉴权、`?cwd=` 可读任意已存在目录的 `.omd` 摘要——多用户/非可信本机环境可关闭；`omd_hud_render` 不受影响） |
| `hudPreset` | `'minimal' \| 'focused' \| 'full'`，默认 `'focused'` | HUD 面板预设 |
| `codeIntel.astGrep` | 布尔，**默认 `false`**（2026-12-17 由 `true` 改） | `omd_ast_grep_*` 开关（`@ast-grep/napi` 缺席时工具显式报错）。默认关闭依据：全量语料 3,198 会话 / 424,253 次工具调用实测**零调用**，两族合计 819 字符常驻 schema；**证据强度低**（0.9.0 新增，观测窗口仅约 1 周）——设 `true` 即恢复 |
| `codeIntel.lsp` | 布尔，默认 `true` | `omd_lsp_query` 开关（走宿主 `ctx.lsp` 缝；宿主无该缝（dsh 0.2.2-rc.5 实况）或设为 `false` 时工具**不注册**，probe 记 `codeIntel.detail`。**0.8.1 的 `codeIntel.lspServers` 注册表已移除**——语言服务器配置归宿主 `dsh-lsp-stdio` 行） |
| `defend.mode` | `'off' \| 'monitor' \| 'enforce'`，默认 `'monitor'` | 安全门模式：off 不扫 / monitor 全记录不改决策 / enforce 按 tier 决策（block→deny/block，ask→ask） |
| `defend.tiers` | `dict<string>`，默认 `{}` | 按 code 或前缀覆盖规则分级，如 `{ "inject.": "block", "path.env": "allow" }`。默认：`inject.*`/`secret.*`=ask，`path.*`=block（`path.env` 读=ask 写=block），`destructive.*`=block |

配置示例（写在 **profile 目录的 `cordis.patch.yml`**——如 `C:\Users\<你>\.dsh\profiles\<profile>\cordis.patch.yml`，不是包内自带的同名只读挂载补丁；用 `- id: oh-my-dsh` + `config:` 覆盖形式，改完重载 profile）：

```yaml
# <profile 目录>/cordis.patch.yml（追加一条；文件里已有其他插件条目则并列）
- id: oh-my-dsh
  config:
    language: zh
    tiers:
      low: inherit          # 继承主会话
      high: deepseek-v4-pro   # 以 provider 的模型名录为准（DeepSeek API 现行 id：deepseek-flash / deepseek-v4-pro）
    roleOverrides:
      omd-agent-verifier: deepseek/deepseek-v4-pro
    autopilot:
      maxIterations: 15
    defend:
      mode: enforce          # 谨慎：block 级规则会真正拦截工具调用
      tiers:
        inject.: block       # 工具结果里的注入指令 → 拦截
    codeIntel:
      astGrep: true
```

### 「stale」阈值总表（同一术语三处语义，一处可查）

| 面 | 阈值 | 配置键 | 含义 |
|---|---|---|---|
| team 队员心跳 | 5 分钟 | `team.staleAfterMs` | 队员超阈值无 end → 干预面 `stale-teammate` 信号（检测+呈面，绝不自动杀） |
| 模式状态（ralph/autopilot 等） | 2 小时 | 无（规格 §5.4 定值） | 状态文件超阈值未更新 → HUD/协议判 stale；飞行前扫描 `state.stale` 同口径 |

### 迁移说明 / Migration（2026-12-17，对 dsh 0.3.0-rc.3）

1. **0.3.0 宿主线纳入**：宿主升到 0.3.0-rc.3 后，旧范围 `>=0.2.2-rc.1 <0.3.0-0` 把 omd 挡在外面（`incompatible-version`），升级还把 profile 里 omd 的条目重写掉了。按「先收窄挡住 → 预飞行 → 再纳入」：oracle 真模块判据全绿、真实轮次三脚本（注入落盘 / autopilot 激活与 `/omd-cancel` / `omd_delegate` 派发）ALL PASS、放行门 ALL PASS，范围以并集放宽到 `>=0.2.2-rc.1 <0.3.0-0 || >=0.3.0-rc.3 <0.4.0-0`。**零产品代码改动**；面板读的 10 个官方投影键在位。
2. **真实轮次门不再依赖源 profile 的安装状态**（`scripts/lib/throwaway-profile.mjs`）：一次性 profile 自带 node_modules 并 link 工作树的 omd；默认路由的密钥不在环境里时只在一次性 profile 里切到有凭据的 provider（模型从 patch 读，不写死）；「有模型输出」不再被报错回显蒙混；清理统一为「先摘链接 → 无重解析点 → 才递归删」。
3. **装回 profile**：走宿主的插件安装入口（GUI 的 Plugins › Add plugin，或 agent 侧的 `install_bundle`，目标为包目录）——不手改 profile 的 `package.json`、不在 profile 目录跑 pnpm；装回后 `application: applied` 即生效，无需重启（本次升级把 omd 的依赖与 bundle 条目从 profile 里摘掉了）。
4. **独立评审修复（P2 REQUEST CHANGES → 已修）**：英文环境面板整块空白——`localize` 手拼元素丢了 `$$typeof`，真 React 19 下抛 Minified error #31（假 React 的元素形状恰好与输出同形，测试与镜子都看不见）；现走 `cloneElement`，并有真元素形状的单测。规则不再改写用户内容（目标句 / 待办 / 提问 / 轮次摘要标 `data-raw` 原样放过）。嵌在句中的时长可译（「5 分钟前」「30 分钟」）。面板目录文案随 `?lang=`（宿主 UI 语言）而不是只跟 `Config.language`；MCP 卡不动。devDeps 与 0.3.0-rc.3 对齐（link 安装时宿主包按真实路径解析到仓内副本）。
5. **hud-cockpit P4 收口**：team 模式活跃时新增「编队泳道」卡（五段流水线轨道 + 每个队员一条泳道；hud.json 的 detail 新增 `handoffs`，仅 team 活跃时下发）；脚注「设置」可切预设（服务端默认 / 精简 / 聚焦 / 完整）并收起计数 / 上下文 / 活动 / 记忆四张卡，偏好只存浏览器本地；镜子新增编队 / 设置 / 三并发压测三个场景，尺子 16 场景 × 亮暗 × 中英 × 三档宽 198/198。

### 迁移说明 / Migration（0.9.1 兼容加固，对 dsh 0.2.2-rc.5）

1. **peer/engines 范围如实 + 预飞行纪律**：`engines.dsh` 与全部 `@deepseek-ai/dsh-*` peer 从 `>=0.2.0-rc.1` 改为 `>=0.2.2-rc.1 <0.3.0-0`——下限抬到真实可用线 0.2.2（team 协议/`omd_delegate({name})` 依赖 0.2.2 的 subagent-names）；0.2.3 线**先收窄挡住、预飞行全绿后再纳入**（`scripts/preflight-host.mjs`：临时目录装新宿主线 → oracle 65/65 + 三个真实轮次脚本全绿，omd 零产品代码改动；实测要点与逐条处置见 `docs/host-compat.md` §1.1）；`dsh-subagent` 进 peer 清单；`peerDependenciesMeta` 如实——硬 inject 的 6 包 `optional:false`，只有 `dsh-llm`/`dsh-storage-domain` 保持 optional。
2. **omd 注入消息的 source kind 统一为宿主第三方约定**：`plugin:oh-my-dsh:keyword-hook`（关键词注入）与 `plugin:oh-my-dsh:command-followup`（斜杠命令追问），单一来源 `lib/sources.js`。斜杠命令追问不再伪造 `kind:'user'`（宿主把 `'user'` 视为人类授权——`create_goal`/`update_goal(pause|resume|edit)` 要求本轮有人类 `user/message`）。**历史存档里的 `oh-my-dsh:keyword-hook` 仍被识别**（只读、惰性）。`/omd-cancel` 的 goal 暂停改由命令层直接执行（宿主 `/goal pause` 同款路径），追问文案不再指示模型调 goal 写工具。
3. **`omd_lsp_query` 按能力探测门控注册**：dsh 0.2.2-rc.5 未随宿主分发 `dsh-lsp`，`ctx.lsp` 缝不存在时该工具不注册（38 定义 → 开关全开时注册 37；`tools.trace`/`tools.events` 默认关再 −5、2026-12-17 的 `tools.diagnostics`/`tools.notepadPrune`/`codeIntel.astGrep` 默认关再 −8 → 24），probe `codeIntel.detail` 如实说明。
4. **`omd_delegate` 派发形状修复**：宿主 `startActivation` 的 spec 是扁平对象（`SubagentActivationSpec extends Omit<SubagentStartRequest,…>`：`prompt/parent/agentOptions/maxDepth` 顶层）。0.9.0 把它们嵌进 `request:{}`——宿主首行读 `spec.parent.id` 直接 TypeError，`omd_delegate` 自 0.9.0 起在真宿主上不可用（单测 stub 曾同样写错而绿灯）。已修为扁平 spec，stub 复刻宿主首行检查，`tests/compat/host-seams.test.js` 对已安装宿主钉死契约。
5. **低使用工具族默认关闭**：`omd_trace_*`×4 与 `omd_events_read` 不再默认注册（dogfooding 六个月 trace 零使用；每个工具定义都进每次请求的 schema——这 5 个占状态面 schema 的 1,222 字符 / 23%，实测）。定义清单仍是 38，Config `"tools": { "trace": true, "events": true }` 开启即回；`/omd-doctor` 的 `stateTools` 行如实列出被关的工具与开关，trace/refit 技能给出关闭时的替代面。
6. **`tierEffort`——档位→推理档位**（上游 OMC v5.8.10「five-level effort for model-routing」的 omd 承载）：Config `{ "tierEffort": { "low": "low", "high": "xhigh" } }` 让 `omd_delegate` 按最终档位经 `agentOptions.reasoningEffort` 下发给子代理，只配档位不配模型也可（in-process provider 合并到父选项之上）；路由事件/日志行/返回值带 `effort`，HUD full 预设显示映射与最近下发。
7. **`omd_delegate` 的 legacy `start(provider, request)` 回退退役**：engines 下限 ≥0.2.2-rc.1 已保证 `startActivation(spec)` 在场；现在只认它，缺席即抛形状不兼容错误（可判别于「宿主未挂载 subagent 缝」）。
8. **技能资产对齐 Agent Skills 开放标准**（agentskills.io）：官方参考校验器对 frontmatter 顶层键是严格白名单（`name/description/license/compatibility/metadata/allowed-tools`），omd 自有的 `when-to-use`（48 技能）与 `tier`（13）原在顶层——已迁到规范扩展位 `metadata.omd-when-to-use` / `metadata.omd-tier`（值逐字节不变，旧顶层写法仍可读）。新增合规门 `tests/assets/skills-spec.test.js`（用真加载器解析；name/directory/长度/白名单/metadata 逐条，变异检查会红）。
9. **测试改为宿主真模块 oracle**：`tests/compat/` 用宿主树里的 `dsh-session-format-v3-to-v4`（两道准入门）与 `dsh-llm`（真 `createUserMessage`）判定，不再手抄规则；peer 范围对本机已安装宿主真实版本断言；seam 存在性与客户端 `dsh.client.inject` 契约测试。仓内新增真实轮次验证入口 `scripts/verify-host-turn.mjs`。详见 `docs/host-compat.md`。
10. **2026-12-10 评估轮**：新增 `blast-radius`（变更影响面映射）与 `fix-ci`（GitHub CI 分诊）两个扩展技能；上游 `technical-writing` 以「交付散文标准」overlay 并入 `minimal-prose-discipline`（不新增技能）；IC-14～17 闭环（tdd / refit / architecture-survey 补齐残留，intent 维持 defer）。
11. **2026-12-17 再关 8 个（1-B 瘦身）**：诊断族 5 个 + `omd_notepad_prune` + `omd_ast_grep_*`×2，实测合计 12 次调用（0.0028%），省 2,325 字符常驻 schema（8,410 → 6,085）。**只撤工具面**：defend 三缝与 interventions 订阅照常，`defend.mode` 与 HUD 干预信号零变化。一键恢复：`"tools": { "diagnostics": true, "notepadPrune": true }, "codeIntel": { "astGrep": true }`。`omd_hud_render`/`omd_hud_summary`/`omd_lsp_query` **不在**关闭集合内。
12. **DSH 域说明——外部检索通道的分工**：omd **不自建** web 工具，只在协议段与资产里给指引。实际工具由宿主提供：`web_search` / `web_fetch` 来自宿主 `dsh-tool-web`（恒在），`read_page` / `x_search` 来自 modsearch bundle（**可能缺席**——工具列表里没有 `read_page` 时用 `web_fetch` 取原文）。协议段的「外部检索通道（DSH）」段写明 PTC 形态调用、批量上限 10 query、批量失败降级为逐个、并发检索度 <= 2 与单轮预算；`probeReport.webLane` 与运行时 context 分别公告「未注册」与「已注册但本路由未就绪」两种缺席（后者由 `dsh-tool-web` 的 `addWhenRouteReady` 按路由逐 agent 判定）。

### 迁移说明 / Migration（0.8.1 → 0.9.0）

**破坏性变更**：

1. **dsh 兼容范围收窄**：`engines.dsh` 与 7 个 `@deepseek-ai/dsh-*` peer 从四条线并集改为 `>=0.2.0-rc.1 <0.3.0-0`（放弃 0.1.2/0.1.5/0.1.7 线）。宿主判定用 `includePrerelease:true`，0.2.x 的 rc 线全部覆盖。
2. **LSP 收敛为宿主 seam 适配器**：7 个工具（`omd_lsp_start/stop/status/document_symbols/references/definition/diagnostics`）→ 1 个 `omd_lsp_query`（definition/references/implementation/hover）。删除自研 vscode-jsonrpc 进程管理（~300 行）与 3 个 `vscode-*` 可选依赖；`codeIntel.lspServers` 配置键移除。**symbols/diagnostics 不再提供**（宿主 seam 闭集无此操作）。宿主需挂载 `@deepseek-ai/dsh-lsp`（seam）+ `dsh-lsp-stdio`（stdio 提供方）——当前 dsh 0.2.2-rc.5 **未随宿主分发**该包（npm 上为 0.0.1-rc.x 独立线），未挂载时 `omd_lsp_query` 显式报错、probe 记 `codeIntel.detail` 提示。
3. **`@deepseek-ai/dsh-mcp-client` 退出 peer 清单**：omd 代码零引用（MCP 时代遗留），进程内注册不经 MCP 客户端。
4. **team 技能工具面校正**：原技能文案引用的 `spawn_teammate` 是幻觉名（宿主无此工具）；现为 `subagent`/`subagent_fork`（可命名）+ `send_message({ agent })` 按名寻址（宿主 0.2.2 subagent-names 变更）；`interrupt_agent` 在内置预置默认关闭，取消协议改为 shutdown 消息 + `list_agents` 确认。
5. **`package.json` `files` 清单修正**：移除误入的 `null` 条目；`keywords` 移除已退役的 `graph-dag`/`mcp`。

**新增（全部默认安全）**：四新能力各自独立降级；安全门默认 `monitor` 零行为变化；飞行前扫描纯建议。

**`tiers` 三档默认值 `'inherit'`**（0.4.5 起不变）：未配置部署的档位派发继承主会话模型——成本敏感部署应在 Config 中把 `tiers.<tier>` 显式写回具体模型 id。

---

## 状态目录 / `.omd/` Layout

所有模式状态落在项目目录的 `.omd/`（可用 `stateDir` 改名），取消/崩溃后可恢复：

```
.omd/
├── state/
│   │   （mode-state 已迁宿主 storageDomain 域——此处仅剩 run-state.json 审计面）
│   ├── run-state.json                           # c6 七字段镜像（CAS，队长独占写）
│   ├── boulder.json                             # ralph 进度石
│   └── events.jsonl                             # U8 派发事件总线（route/fallback，append-only，读面尾部窗口 64 KiB；写面 ≥1MiB 轮转单档 events.jsonl.1——.1 归档不进读面/聚合）
├── plans/          # autopilot/team 计划（team 任务板缺席时的任务表也在此）
├── specs/          # 规格文档
├── prd/            # ralph PRD（JSON + reconciliation.jsonl 台账）
├── handoffs/       # team 阶段交接（五段固定格式）
├── trace/          # trace 时间线（<traceId>.jsonl，append-only；读面 8MiB 上限——超限策略性拒绝，引导另开新 trace）
├── checkpoints/    # 恢复快照
├── logs/
├── wiki/           # LLM Wiki 知识库（index.md + log.md + 分类页）
└── notepad.md      # 三区记事本（Priority 永久 / Working 7 天过期 / MANUAL 永不清理）
```

> `.omd/` 是运行时产物，建议加入 `.gitignore`（飞行前扫描会提醒）。

---

## 降级与依赖边界 / Graceful Degradation

- **零第三方 dsh 插件依赖**：不依赖任何非 `@deepseek-ai/*` 官方插件。
- 启动时能力探测与注册结果汇总渲染进系统提示词的能力矩阵（core/storage 两项由 probe.js 实测探测；其余为 apply 注册结果的追加记录——「注册成功」不等于「探测通过」），降级时协议指导模型走文件直读兜底：
  - 核心 inject 服务（tools/skills/systemPrompt/commands）缺失 → 插件启动即报错（唯一硬依赖）；
  - `storage` 缺失 → 记忆工具不注册、state/hud 依赖面降级；
  - 状态工具注册失败 → `omd_state_*`/`omd_notepad_*`/`omd_prd_*`/`omd_handoff_*`/`omd_trace_*`/`omd_hud_*` 不可用，协议降级为直接读写 `.omd/` 文件；
  - `@ast-grep/napi` 缺失 → `ast_grep_*` 显式报错（probe 记 `codeIntel: unavailable`）；
  - 宿主无 `ctx.lsp` 缝（dsh 0.2.2-rc.5 实况：dsh-lsp 未随宿主分发）→ `omd_lsp_query` 不注册（probe `codeIntel.detail` 如实说明；宿主提供缝时自动启用）；ast_grep 不受影响；
  - `ctx.on` 缺席（无事件面宿主）→ 干预面/安全门监听跳过，工具面照常；
  - `webServer` 缺席（CLI 会话）→ HUD 数据路由不注册（probe 记 `hudRoute: skipped`，`omd_hud_render` 同款可用）；
  - 四新能力（contextAudit/lookout/interventions/defend）任一注册失败独立降级，不影响其余与插件本体；
  - 运行 `/omd-doctor` 可随时查看当前降级状态。

---

## 开发 / Development

```bash
npm test            # vitest 全量（62 files / 626 tests）——tests/compat/ 用宿主真模块做 oracle：宿主缺席默认红，OMD_HOST_ORACLE=skip 可跳过
npm run test:watch
```

`lib/client.js`（HUD client half）是**手工维护的懒加载 CJS bundle**（无构建步骤），格式经 `tests/lib/client-bundle.test.js` 沙箱断言；dsh web 宿主需重启以装载/更新 client 插件。

devDependencies 钉死在实装宿主版本（当前 `0.2.2-rc.5`），`npm install` 需 `--legacy-peer-deps`（dsh 包间 peer 精确互钉，npm 严格解析无法去重）。宿主兼容性（适配版本 / seam 清单 / 退役清单 / 升级检查清单）见 `docs/host-compat.md`；对**尚未纳入支持范围**的新宿主线先跑预飞行：`node scripts/preflight-host.mjs --version <v> --e2e`（临时目录装该版本，不碰全局与 profile；oracle + 下面三个脚本，全绿才纳入 engines）。对已安装宿主跑一次真实轮次的验证入口：`node scripts/verify-host-turn.mjs`（headless 启动验证）、`node scripts/verify-cancel-e2e.mjs`（`/omd-cancel` 对真宿主 goals 服务）与 `node scripts/verify-delegate-e2e.mjs`（`omd_delegate` 真派发）——后两者起一次性 web 实例 `--port 0`（不碰在跑的 3080）；三者都建一次性 profile，收尾自动先删 junction 再删目录（共用 `scripts/lib/throwaway-profile.mjs` 的守卫与清理）。

上游快照约定：`reference/`（gitignored 本机快照）升级 OMC/OMX 版本后，必须同轮更新 `docs/upstream-form-*.md` 形态卡与 `docs/feature-parity-audit.md`，并跑 `npm test -- upstream-forms` 守门（两层门：仓内一致性恒跑；reference 缺席环境漂移层 skip 属预期）。

## License

MIT
