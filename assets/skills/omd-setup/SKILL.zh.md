---
name: omd-setup
description: oh-my-dsh 安装与配置指引——dsh plugin add（npm 或本地路径）、Config 键说明、/omd-doctor 验装、更新与卸载流程
metadata:
  omd-when-to-use: 用户要求安装、配置、更新、修复或卸载 oh-my-dsh（"setup omd"、"安装 omd"、"配置 omd"、"omd 更新"）时使用；omd 刚装进 profile、用户问下一步做什么时也落到此技能。
---

# omd-setup —— 安装与配置指引

omd 是 **dsh 插件**，不是 CLI。没有 `omd setup` 命令，也不需要往 CLAUDE.md 写任何东西——安装就是一条 `dsh plugin add`，配置住在插件 Config（cordis profile 层）里，验装用 `/omd-doctor`。本技能走完 安装 → 配置 → 验装 → 更新 四步。

## 第一步 —— 安装

二选一（`<profile>` = dsh 的隔离配置/插件组合单元，本机如 `web`；全文统一用 `<profile>` 占位）：

```bash
# 从 npm（已发布包；包名是作用域全名，不是裸 oh-my-dsh——那是 npm 上另一个已停更的包）
dsh plugin --profile <profile> add @sakura12/oh-my-deepseekharness

# 从本地检出（开发 / 预发布）
dsh plugin --profile <profile> add /path/to/oh-my-deepseekharness        # 换成你机器上的检出路径
```

安装时发生了什么：

- 包内自带的 `cordis.patch.yml` 把 **`oh-my-dsh` 插件插入** profile 组合——协议段、双语 skill/角色卡、`/omd-doctor` `/omd` `/omd-cancel` 命令、`omd_memory_*` 工具都由 `lib/index.js` 注册。
- 34 个状态/记忆/追踪/HUD/代码智能工具（`omd_state_*`、`omd_notepad_*`、`omd_prd_*`、`omd_handoff_*`、`omd_trace_*`、`omd_hud_*`、`omd_ast_grep_*`、`omd_lsp_*`）在 `apply()` 里经 `ctx.tools.register` **进程内直注册**——无子进程、无 MCP 传输；`cwd`/`sessionId` 从会话锚自动派生。编排运行时（team 协作、声明式 DAG）由宿主原生 `agentTeams` / `workflowEngine` 承载。

装完后**重启或重载 profile**（`dsh web` / 目标 profile）让插件树重载，再开新会话。

## 第二步 —— 配置（可选；默认值即可用）

Config 写在 **profile 目录的 `cordis.patch.yml`**（Windows 如 `C:\Users\<你>\.dsh\profiles\<profile>\cordis.patch.yml`）——**不是**包内自带的同名文件（那是只读挂载补丁）。用 `- id: oh-my-dsh` + `config:` 的覆盖形式追加一条：

```yaml
- id: oh-my-dsh
  config:
    hudPreset: full          # 例子：HUD 面板 full 档
    team:
      staleAfterMs: 600000   # 例子：队员 stale 阈值 10 分钟
```

改完重载 profile 生效。全部键与默认值：

| 键 | 默认 | 含义 |
|---|---|---|
| `language` | `zh` | 资产语言：`zh` 中文 / `en` 英文 / `both` 中文正文+英文术语 |
| `tiers.low` | `inherit` | 低档角色模型标识；`inherit` = 继承主会话模型路由 |
| `tiers.medium` | `inherit` | 中档，同上 |
| `tiers.high` | `inherit` | 高档，同上 |
| `tierEffort` | `{}` | 档位→推理档位映射，如 `{ "low": "low", "high": "xhigh" }`（宿主 reasoningEffort id，以 provider 的模型档位表为准）；省略的档位继承主会话档位。`omd_delegate` 按最终档位经 `agentOptions.reasoningEffort` 下发；显式 model 派发不套用 |
| `roleOverrides` | `{}` | 角色级覆盖（优先于 tiers），如 `{ "omd-agent-code-reviewer": "provider/model" }` |
| `tools.trace` | `false` | `omd_trace_begin/event/summary/list` 开关（默认关，省每请求 schema 预算；trace 技能未开启时改走 notepad/文档） |
| `tools.events` | `false` | `omd_events_read` 开关（默认关；关闭时直接读 `.omd/state/events.jsonl`） |
| `routing.defaultTier` | `medium` | 表外角色 fallback 落档（run-state.json 记 fallback 审计） |
| `stateDir` | `.omd` | 项目状态目录名（改名注意：协议/技能文档多处按 `.omd/` 举例，改名后文档示例同步失效，非必要不建议改） |
| `team.staleAfterMs` | `300000` | 队员无心跳 stale 阈值 |
| `hudRoute` | `true` | HUD 数据路由开关（false=不注册 loopback 只读路由） |
| `hudPreset` | `focused` | HUD 面板预设：`minimal` / `focused` / `full` |
| `codeIntel.astGrep` | `true` | ast_grep_* 开关（@ast-grep/napi 缺席时工具显式报错） |
| `codeIntel.lsp` | `true` | `omd_lsp_query` 开关——走宿主 `ctx.lsp` 能力缝（宿主需挂载 `@deepseek-ai/dsh-lsp` + `dsh-lsp-stdio`；语言服务器在宿主 `lsp-stdio` 行 config 配置。0.9.0 起 `codeIntel.lspServers` 已移除） |
| `defend.mode` | `monitor` | 安全门：`off` 不扫 / `monitor` 全记录不改决策 / `enforce` 按 tier 决策（block→deny，ask→ask） |
| `defend.tiers` | `{}` | 按 code 或前缀覆盖规则分级，如 `{ "inject.": "block", "path.env": "allow" }` |
| `autopilot.maxIterations` | `10` | autopilot goal 轮数上限（即 `create_goal` 的 `max_goal_rounds`） |
| `autopilot.maxQaCycles` | `5` | autopilot QA 循环界限 |
| `autopilot.maxValidationRounds` | `3` | autopilot 复验轮数界限 |
| `deepInterview.ambiguityThreshold` | `0.2` | deep-interview 歧义度门禁 |
| `deepInterview.maxRounds` | `20` | deep-interview 硬上限轮数 |
| `deepInterview.softWarningRounds` | `10` | deep-interview 软提醒轮数 |

**在 profile patch 里覆盖 omd Config**：条目 `id` 是 **`oh-my-dsh`**（omd 自身 bundle patch 的 insert id），不是包名——写包名会被宿主静默跳过（启动告警 `patch: entry … not found`）：

```yaml
- id: oh-my-dsh
  name: '@sakura12/oh-my-deepseekharness'
  config:
    tierEffort:
      low: high   # 以 provider 的模型档位表为准（非法 id 子代理首请求前即报 UNSUPPORTED_REASONING_EFFORT）
```

**队员走备用 provider**（上游 OMC「team workers on an alternative provider」的等价配方）：把执行类角色整体切到更便宜的模型或另一家 provider——`"tiers": { "low": "other-provider/cheap-model" }`；只给评审员切——`"roleOverrides": { "omd-agent-code-reviewer": "provider/model" }`。`omd_delegate` 的显式 `model`/`provider` 参数优先于两者，主会话路由不受影响。

注意：

- 模型路由在 **`workflow` 与 `omd_delegate` 路径硬生效**（tier/model 经 spawn 路径强制，不可用 id 派发前显式报错）；`subagent` 继承主会话模型（软路由）。标识符写错在软路径是降级而非崩溃。`inherit` 表示跟随主会话模型。
- 模型运行时读不到插件 Config——生效值渲染在系统提示词 **omd 协议段的模型路由表**里。想确认当前生效值，看那里。
- omd **绝不擅自改用户文件**（规格 §5.5）：它会建议把 `.omd/` 加进 `.gitignore`，但不会替你动手。

## 第三步 —— 验装

在配好的 profile 里开个新会话，跑：

```
/omd-doctor
```

预期全绿：宿主版本落在 peerDep 范围；注册计数（41 个 skill / 33 个 `omd-agent-*` 角色卡 / 3 个命令 / 5 个插件内工具＝`omd_memory_*`×4 + `omd_delegate` / 34 个 `omd_state_*` 族内置工具）；Config 标识符可解析；工具内冒烟（`omd_state_get_status` 有响应）；`.omd/` 可写。任何 ❌/⚠️ 行都由 doctor 自带修复建议。

记住：doctor 只证明安装与接线健康——**端到端可用性是独立的 E2E 门禁**（autopilot / ralph / team 各真实跑通一次，规格 §6.4）。

## 第四步 —— 更新

```bash
dsh plugin --profile <profile> add @sakura12/oh-my-deepseekharness@latest   # 或重新 add 更新后的本地路径
```

然后重载 profile。没有独立的迁移向导：Config 键保留默认值，`.omd/` 状态原样延续，`/omd-doctor` 重新验装即可。若未来版本改了 Config 键，release notes 会写明。

## 卸载 / 修复

- 卸载：`dsh plugin --profile <profile> remove @sakura12/oh-my-deepseekharness`（cordis 组合里的插件名仍叫 `oh-my-dsh`，remove 用包名），然后重载 profile。`.omd/` 项目状态留在磁盘上（不要就手动删）。
- 修复：注册计数缺口或 MCP 冒烟失败时，重新 add 插件（强制刷新 bundle）、重载、再跑 `/omd-doctor`。MCP 持续失败 → 看协议段的降级公告和 `omd-state` server 入口（`mcp-server/index.mjs`）。

## 状态契约

omd-setup 是安装/配置指引，**不持模式状态**：无 `omd_state_write`/`omd_state_clear`。它不改工作区任何东西；仅有的写入发生在 `dsh plugin` CLI 与 profile 的 cordis Config 层，由用户执行（或先经用户确认）。
