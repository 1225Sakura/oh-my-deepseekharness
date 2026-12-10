---
name: omd-doctor
description: 诊断 oh-my-dsh 安装——宿主版本、注册计数、Config 模型可解析性、MCP 冒烟、.omd/ 可写性、probe 四态矩阵——以检查表输出并附修复建议
metadata:
  omd-when-to-use: 由 `/omd-doctor` 命令触发（命令是薄壳，加载本技能），或用户要求验证/诊断 omd 安装（"doctor"、"检查 omd"、"omd 不工作了"）。不能替代 E2E 发布门禁。
  omd-tier: core
---

# omd-doctor（诊断）

omd 原创技能——`/omd-doctor` 命令背后的诊断大脑（命令只是薄转发壳，本技能是单一事实源，规格 §6.3）。跑固定检查清单，输出一张结果表，每个不通过项附修复建议。

## 怎么跑检查

按顺序逐项检查。每项在最终表格中落定一个状态：✅ 通过 / ⚠️ 警告 / ❌ 失败。❌ 或 ⚠️ 行**必须**带具体修复建议。

### 1. 宿主版本 vs peerDependencies

- 确定运行中的 dsh 宿主版本（会话运行时上下文，或已安装 `@deepseek-ai/dsh-*` 包版本）。
- 对照插件 peerDep 范围（**权威=omd `package.json` 的 peerDependencies**，0.4.3 起覆盖 0.1.2/0.1.5/0.1.7 三条 0.1.x 线与 0.2.x 线（0.2.1-rc.5 实测全绿，0.7.1 起 omd_delegate 双形态适配 startActivation）：`>=0.1.2-rc.1 <0.1.3 || >=0.1.5-rc.1 <0.1.6 || >=0.1.7-rc.1 <0.2.0 || >=0.2.0-rc.1 <0.3.0`）。
- **实测 satisfies 判定（防 rc 线静默越界复发，U9 S-4）**：把宿主实际版本代入本包 peerDependencies 每条 range 做 satisfies 判定（可用 `node -e` 经 semver 或手工对照版本样本）；宿主版本不满足任何一条 → ⚠️ "宿主版本越出已声明兼容范围"（npm test 的样本矩阵不覆盖未枚举的新 rc 线，本检查是运行时兜底）。
- 低于范围 → ❌（修复：升级 dsh；或接受尽力而为的降级运行——omd 警告但不拒绝加载，规格 §6.1）。落在声明范围之外（更高版本）→ ⚠️ "比已声明兼容范围新"。

### 2. 注册计数核对

数本会话实际可见的注册项，与预期对比：

| 项 | 预期 | 怎么数 |
|---|---|---|
| skill | **50**（完整名册见 `tests/assets/skills.test.js` 的 EXPECTED） | 会话技能目录 |
| 角色卡 | **33** 个 `omd-agent-*`（名册见 `tests/assets/agents.test.js` 的 TIERS） | 技能目录中 `omd-agent-` 前缀条目 |
| 命令 | **3**（`/omd-doctor`、`/omd`、`/omd-cancel`） | 命令列表 |
| 插件内工具 | **10**（`omd_memory_set/get/list/delete`、`omd_delegate`、`omd_context_audit`、`omd_lookout`、`omd_interventions`、`omd_defend_report/scan`） | 工具列表 |
| 内置工具 | **28** 个 `omd_` 前缀进程内状态面工具（state×5、notepad×6、prd×4、handoff×3、events×1、trace×4、hud×2、codeintel×3、codeintel-astgrep×0）——codeintel×3 = ast_grep_search/replace + lsp_query（0.9.0：LSP 收敛为单工具宿主 seam 适配器；0.9.1：lsp_query 仅宿主提供 ctx.lsp 缝时注册——dsh 0.2.2-rc.5 未分发 dsh-lsp；**默认注册 22 个**：`omd_trace_*`×4 与 `omd_events_read` 默认关闭（Config `tools.trace` / `tools.events` 开启后 27 个；宿主有 lsp 缝再 +1），probe stateTools.detail 如实列出被关的工具与开关）；codeintel-astgrep.mjs 是拆出的 ast-grep 实现模块，工具注册仍在 codeintel.mjs | 工具列表前缀计数 |

任何缺口 → ❌ 并列出缺失名字（修复：检查 `assets/skills` / `assets/agents` 是否完整随包发布、加载器注册是否带 `source: 'oh-my-dsh'`；检查 cordis.patch.yml 挂载）。**记忆工具（omd_memory_*）缺失时**：检查 omd 的 `inject` 声明是否含 `storage`、当前 profile 是否 base-backed（dsh-base 挂载了 dsh-storage 三件套——非 base profile 缺 storage 属预期降级）——这是 omd 声明/profile 层问题，不是宿主缺陷。

### 3. Config 各档模型标识符可解析性

- 读生效的 omd Config：`tiers.low/medium/high` 与 `roleOverrides`——生效值从系统提示词 omd 协议段的模型路由表读取（模型无法直接读插件 Config）。
- 逐个校验：`inherit` 永远合法；其他值必须能被宿主 LLM 服务解析为模型标识符。
- **实测校验（U9 2g-C，勿只做静态判断）**：用 `list_subagent_models` 实测——先列 provider，再逐 provider 列模型名录，最后对每个非 `inherit` 的 tiers/roleOverrides 值做精确 model 探测；报 "not allowed" / 不在名录 → 按不可解析处理。实证教训（2026-10-12，dsh 0.2.0-rc.2，**0.4.5 之前**——当时 tiers 默认写死；现行默认已是 `inherit`）：当时的默认 `glm-5.3-flash` 不在本部署 sakura provider 允许名录（仅 k3/MiniMax-M3），`omd_delegate` 硬路由两次以 `stopReason=error` 终止；绕过路径=subagent 继承主会话或显式传部署允许的 provider/model。
- 不可解析 → ❌（修复：改正插件配置中的标识符，或设为 `inherit` 跟随主会话模型）。附 MVP 注意：模型路由只在 `workflow`/`omd_delegate` 路径硬生效；`subagent` 继承主会话（软路由），所以标识符错误在该路径是降级而非崩溃。

### 4. MCP server 冒烟

- 调一次 `omd_state_get_status`。拿到结构化响应（哪怕是"无活跃模式"）→ ✅。
- 工具缺失或调用失败 → ❌（修复：检查 cordis.patch.yml 的 MCP 挂载 / `apply()` 里的动态挂载；`failOnStartupError: false` 意味着死 server 静默失败——看协议层有没有降级公告；重连是宿主 mcp-client 的职责）。

### 5. `.omd/` 可写性 + .gitignore 状态

- 在 `.omd/` 下写入再删除一个探针文件（如 `.omd/.doctor-probe`）证明可写。不可写 → ❌（修复：目录权限；只读工作区预期整体降级为纯会话操作）。
- 检查 `.gitignore` 是否覆盖 `.omd/`。未覆盖 → ⚠️（修复：把 `.omd/` 加进 `.gitignore`——omd 只提示，绝不擅自改用户文件，规格 §5.5）。

### 6. probe 四态一览

把能力探测结果（协议层 probe.js + apply 追加项）渲染成表——每项一行、标四态：

| 探测项 | ok / unavailable / failure / timeout | 细节 |
|---|---|---|
| core（inject 四服务） | … | … |
| `ctx.storage` 后端（domain API 形态校验） | … | … |
| skills（assets 资产加载：目录不可读/零加载 → failure，不再静默） | … | … |
| mcpServer（apply 动态挂载结果：mounted/failure） | … | … |
| memoryTools / commands（注册结果） | … | 见下方"memoryTools render 闸"——**注册成功不等于可调用** |
| delegate（omd_delegate 注册结果） | … | 见下方"delegate 判读指引"——**failure 与 unavailable 是两种不同的病** |

#### delegate 判读指引（0.7.1 起，失败枚举四支 (a)/(b′)/(c)/(d)）

- detail 含「宿主未挂载 subagent 缝（ctx.subagents 缺席）」→ **(a) 服务不可见**：当前 profile 未挂载 dsh-subagent（非 base profile 属预期降级；base-backed profile 出现则查 cordis.patch.yml 分层）。
- detail 含「无兼容派发 API（startActivation/start 均缺席）」→ **(c) 宿主 dsh-subagent 服务形状不兼容**：宿主升级越过了 omd 支持的派发 API 面（先例：dsh 0.2.0→0.2.1 无 deprecation 删除服务级 start）——升级 omd 到含对应适配的版本。
- 实调 omd_delegate 报错原文含「子代理启动失败（startActivation）」→ 启动期拒绝：NO_PROVIDER=provider 未注册；UNSUPPORTED_CAPABILITY=provider 能力面不足；UNAUTHORIZED=parent 恒等校验失败（全车次复现=(b′) 支，转上游 issue）；SubagentDepthError=深度上限（宿主默认 maxDepth=1，depth-1 队员再派发被宿主拒——与 leaf-guard 对齐的设计内行为）。
- 报错原文含「子代理执行失败」→ 子代理启动后运行期失败（(d) 支），按原文对症。
- 实调验证（注册 ok 后）：最小探针 omd_delegate（role=omd-agent-explore tier=low 一句话任务）→ 返回 logLine + 子代理文本，且 .omd/state/events.jsonl 恰新增一条 route 行。

#### memoryTools render 闸（注册 ≠ 可调用）

`memoryTools:ok` 只说明 `defineTool({...})` 返回的工具其 `output` 通过了注册中心 `typeof output.render === 'function'` 的闸。但宿主 `defineTool`（lib/types/schema.js 的 userRender 闭包附近）实际把 `options.output.render` 捕获进名为 `userRender` 的闭包；注册时看见的是外层包装函数（typeof 通过），运行时 `tool.output.render(args, value)` 调的是 `userRender(args, value)`。当 `options.output.render` 是 undefined 时，捕获到的 `userRender` 就是 undefined → 第一次调用抛 `output.render failed: userRender is not a function`。要确认闸真的通过，`omd_memory_set`、`omd_memory_get`、`omd_memory_delete` 三个工具**每个**都得额外做一次"render present & callable"校验（如 `tool.output.render(sampleArgs, sampleValue)` 返回非空 ContentBlock 且不抛错）。这一步失败 → ❌ 并点出具体哪个工具名；修法见下方"宿主 render 契约"。

#### 宿主 render 契约（≤120 词）

宿主 `defineTool(options)` 注册时读一次 `options.output.render`、把它捕获进闭包 `userRender`，再把 `tool.output.render(args, value)` 替换成调 `userRender(args, value)` 的包装函数。捕获动作发生在注册中心 `typeof output.render === 'function'` 闸**之前**，于是 undefined 的 render 反而躲过注册（包装本身是个函数）。插件作者契约：每个工具的 `output` 必须带 `render: (args, value) => ContentBlock[]`，至少返回一个 `{ type: 'text', text: <string> }` 块；多个 `defineTool` 之间**不要**共享同一个 `output` 对象（用工厂），否则三工具都会捕获同一份坏闭包。修法：`output: { schema: <json-schema>, render: (args, value) => [{ type: 'text', text: '...' }] }`。

说明：goal/ralph/subagent/workflow/ask_user_question 等宿主工具**不做静态探测**（规格 §7-6），以实际调用结果为准；如需验证请直接试调。核心服务（`tools`/`skills`/`systemPrompt`/`commands`）缺失本应在启动就报错——若在 doctor 才发现，标 ❌"这本该是启动错误"。任何触发降级的非 `ok` → ⚠️ 并注明降级路径（规格 §6.1 矩阵）。

### 7. profile patch 分层正确性（尽力而为）

- 能跑 `dsh --profile <name> --dump-config` 就验证 omd bundle patch 展开正确（插件实例存在、config 值落地；MCP server 是 apply() 运行时动态挂载，patch 里看不到属正常——以检查项 4 的冒烟为准）。注意：裸 `dsh --dump-config` 不带 profile 会报错（退出码 1，实测）。
- 会话内跑不了 → 标"未检查（手动步骤）"，不猜。

## 输出格式

一张汇总表加细节：

```
omd doctor — <日期>

| # | 检查项 | 状态 | 细节 |
|---|-------|------|------|
| 1 | 宿主版本 vs peerDep（以 package.json 为准） | ✅/⚠️/❌ | host=<v> |
| 2 | 注册计数（50/33/3/10/28）（技能 50 = core 13 + extension 37） | … | 缺失：… |
| 3 | Config 模型标识符 | … | … |
| 4 | MCP 冒烟（omd_state_get_status） | … | … |
| 5 | .omd/ 可写 + .gitignore | … | … |
| 6 | probe 四态矩阵 | … | N 项非 ok |
| 7 | patch 分层（--dump-config） | … | … |

修复建议：
- ❌ <检查项>：<具体修法>
- ⚠️ <检查项>：<具体建议>
```

## 结尾声明（必须打印）

> doctor 只检查安装与接线健康。**它不证明端到端可用**——E2E 门禁（autopilot / ralph / team 各真实跑通一次）是独立的人工发布门禁（规格 §6.4）。

## 状态契约

omd-doctor 是只读诊断，**不持模式状态**：无 `omd_state_write`/`omd_state_clear`，唯一的文件系统触碰是 `.omd/.doctor-probe` 的创建即删可写性探针。它绝不修改 Config、patch 或插件文件。
