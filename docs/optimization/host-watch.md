# 宿主观察（Host Watch）

最后核验：2026-12-21。宿主兼容的规范事实以 [docs/host-compat.md](../host-compat.md) 与测试为准；本页只记录版本线、影响判断与预飞行状态，不复制完整兼容表。

## 版本线

| 宿主版本 | 状态 | 发布时间/来源 | omd 声明与实测 | 备注 |
|---|---|---|---|---|
| `0.2.2-rc.5` | 历史已验证 | 2026-11-18 npm | 在 `engines` 范围；历史真模块/轮次验证 | 见 host-compat §1 |
| `0.3.0-rc.3` | **当前本机安装；已验证基线** | 2026-12-16 GitHub；2026-12-17 纳入 | 在 `engines` 范围；2026-12-17 预飞行与三个真实轮次全绿（见 host-compat §1.2） | 本机全局包与 devDeps 钉此版本 |
| `0.3.0-rc.4` | **最新 npm/GitHub；范围内，clean 预飞行通过（2026-12-21 W0）** | 2026-12-17；EV-01/EV-03/EV-25 | 在 `engines` 范围（`>=0.3.0-rc.3 <0.4.0-0` 语义包含 rc.4）；W0 修复后预飞退出 0，oracle 79/79，三个真实轮次全 PASS | 未改 package.json/engines；临时预飞安装位于 `%TEMP%\dsh-0.3.0-rc.4`，不修改全局/profile |

## 0.3.0-rc.3 → rc.4 变化与影响

| 变更（EV-03） | 对 omd 的预期影响 | 处置 |
|---|---|---|
| Bash 工具执行时允许省略 `description` 参数 | 无已知直接依赖；omd 不解析 Bash 参数 schema | 仍按流程预飞行；本轮真实轮次通过 |

## DSH 0.3 主要内容与 omd 分工（基于 EV-02/EV-04）

| 宿主能力 | 已确认的行为边界 | omd 的应对（ADR-0002） |
|---|---|---|
| Agent Teams 共享任务板 | `team_task_create/get/list/update` 在根会话开启 Team 模式时提供；持久化、依赖、CAS 修订、writeScopes 仅提示；不自动释放 owner；默认新会话关闭。W1 实测 rc.3/rc.4：standard preset 默认关时 136 个工具里无 `team_task_*`；`defaultEnabled=true` 后 140 个工具中含四个 `team_task_*` | team 流程优先用原生板；team 技能已改“挂载包且会话已开启 Team 模式”前置与显式降级；omd 不自动切换宿主 Team 模式 |
| Plan 模式 | `plan:policy` 软指引 + `exit_plan_mode` 用户交互批准；计划状态入日志可恢复；非沙箱强制。W1 实测 rc.3/rc.4：`/plan` 后 request/header 工具增至 141 个并出现 `exit_plan_mode` | plan/ralplan 技能已加条件式指引：仅宿主已处于 Plan 模式且工具可见时用 `exit_plan_mode` 呈交计划，不自动切模式、不双问同一批准；保留共识评审与计划产物 |
| 原生 Ralph / workflow | 原生 Ralph 每轮 fresh child，完成由 worker 报告、无独立验证；workflow 引擎可跑脚本子代理 | 不复制循环引擎；omd 若保留 verifier/Evidence Contract，需对照验证差异（I-1） |
| 插件市场 | `plugin_market` 只读查询，`plugin_manager` 安装仍要批准；0.3 支持 Git 仓库来源；社区另有 dshmarket | 不自研市场/安装器；通过既有渠道分发；上架说明与许可证/权限一致 |
| 会话投影/状态面板 | 0.3 官方状态面板/时间线/续跑/侧栏等进入默认依赖；omd HUD 已读部分官方投影 | HUD 只做编排覆盖层；通用上下文/会话洞察交给官方/dsh-context |
| Native/PTC 工具与 PTC REPL | 0.3 更改工具注册表/持久 scoped PTC；`apply_patch` 加入文件面，`edit` 仍随组合提供。W1 实测 standard preset 下 rc.3/rc.4 均可见 `apply_patch`+`edit`+`write`；PTC preset 的 request/header 顶层只有 `run_code`，内层不可由此直接观察 | 既有 `ctx.tools.register` 通过 rc.4 oracle；4 组技能的文件编辑指引已改“优先 apply_patch，否则 edit/write”；PTC 内层作为默认面测量盲区（ADR-0004） |
| Skills 注册表 | scope 分层、文件发现、`modelInvocable/userInvocable`、按需加载 | 保持 omd 技能目录短描述与预算；不与宿主技能抢名 |

## rc.4 预飞行记录（2026-12-21，本地）

- **W0 前基线（已解决）**：oracle 75/75 与三个真实轮次功能项 PASS，但脚本退出 1——stderr 预期警告被正则误计 5 红；三个脚本假设 `web` 必有 `dsh-file-mount`；npm `--prefix` 经命令串带入字面引号（EV-20 保留历史）。
- **W0 修复**：`scripts/preflight-host.mjs` 改为 argv 级 npm 调用 + Vitest JSON reporter 结构化判定（`scripts/lib/preflight-checks.mjs`）；三个真实轮次脚本改为记录源 profile 指定路径的 before/after 快照，不再假设可选插件存在；新增 `tests/compat/preflight-checks.test.js`。
- **重跑结果**：`node scripts/preflight-host.mjs --version 0.3.0-rc.4 --e2e` → **退出码 0**；oracle **79/79 测试通过**；`verify-host-turn`（注入、v4 准入、模型输出、插件树等）、`verify-cancel-e2e`（`/goal` active → `/omd-cancel` 暂停 → 追问轮 `state_clear`）、`verify-delegate-e2e`（`omd_delegate` 真派发、`DELEGATE-OK`）全部 PASS；`engines.dsh` 已还原，`package.json` 与预飞开始前逐字节一致。日志：`.omd/tmp/preflight-rc4-w0.log`（EV-25）。
- **结论**：**rc.4 clean verified**；未改 package.json/engines，未改全局已装宿主。

## 原生能力探测（W1，2026-12-21，EV-26）

命令：`node scripts/probe-native-integration.mjs --label <label> [--host-root <dir>] --out <json>`（仅在临时 profile 操作；使用 standard preset，使工具逐个进入 request/header；不自动改宿主设置）。

| 条件 | rc.3 | rc.4 | 观察 |
|---|---|---|---|
| standard 默认（Team 关） | 136 工具（24 个 omd_*）；无 `team_task_*` | 136（24）；无 `team_task_*` | 默认 Team 关闭得到确认 |
| 临时 `agent-team.defaultEnabled=true` | 140（24）；含 `team_task_create/get/list/update` | 140（24）；同左 | 必须开启 Team 模式才暴露任务工具 |
| Team 开启 + `/plan` | 141（24）；新增 `exit_plan_mode` | 141（24）；同左 | Plan 模式工具可见性得到确认 |
| 文件编辑工具 | `apply_patch`、`edit`、`write` 可见 | 同左 | 三者并存，不能说 edit 已移除 |

说明：临时探测的 standard preset 与用户 `web` profile 默认的 PTC preset 不同；PTC 的 request/header 顶层只有 `run_code`，不能据此断言内层工具缺失或不匹配（内层测量列为 ADR-0004 盲区）。源 profile 在探测前后快照一致；临时 profile/工作目录已清理。

## 已收口与已知边界

- Node 引擎：按 N1 默认政策保留 omd `engines.node >=22.19.0`（包自身下限），实际运行由宿主 0.2.2（`>=24.9.0`）与 0.3（`^24.22.3 || >=26.13.1`）中较严者决定；docs 已写明，`HOST-003` 以“保留，不改 metadata”关闭（若日后放弃 0.2.2 线再重议）。
- `host-compat.md` 已把默认工具数从 33/32 修正为 25/24；本轮 standard 实测为 24 个 omd_*（无 lsp 缝），与“无缝宿主 24”口径一致。
- 资产对齐已完成：team 技能写明 Team 模式前置；plan/ralplan 写明条件式 `exit_plan_mode`；4 组编辑技能改为优先 `apply_patch`、回退 `edit`/`write`。`plugin_market` 继续只作为分发/发现渠道，不写入运行时。
- **PTC 内层工具测量** 为已知盲区，列入 ADR-0004 测量规格；不得用顶层只有 `run_code` 做结论。

## 复核触发

1. DSH npm/GitHub 出现新版本（尤其 0.3.0 stable 或 0.4.0 预发布）→ 更新本页并跑预飞行。
2. `engines.dsh`/peer 范围变化、宿主服务/事件签名变化、oracle/真实轮次失败。
3. 任一社区候选/原生能力成为弃用现有 omd 功能的替代时，先在此记录验证证据。
