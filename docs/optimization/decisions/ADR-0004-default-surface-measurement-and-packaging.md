# ADR-0004：默认面测量与打包策略（Proposed）

- **Status**：Accepted（用户 2026-12-21 选择 `E1 + P1 + M`；接受本 ADR 的规划/策略，仍不授权代码、默认工具面或包结构变更）
- **Date**：2026-12-21
- **Owner**：lead / 用户（待批准）
- **Deciders**：用户
- **Supersedes / Superseded by**：—（补充 [ADR-0003](ADR-0003-capability-consolidation-and-bundling.md) 的 Option B 可行性）

## Context

用户选定 D1=C（基础优先 + 结构重整起步，先出 ADR 不先改码）。本轮只读核查得到两个决定打包方案的事实：

1. DSH 一个 npm 包只有一个 `dsh.bundle` 声明；`dsh.bundle.patch` 可以列多个 patch 文件，但它们在 profile 中按顺序作为**同一个 bundle layer** 应用（EV-24）。因此“同一个 npm 包拆成多个可独立安装的 bundle”不可行；真拆包=拆成多个 npm 包/发布物。
2. 当前 omd 默认面基线可测量：standard preset 下 rc.3 与 rc.4 均为 **136 个总工具（其中 24 个 omd_*）**；Team 模式开启后 140 个；Plan 模式后 141 个（新增 `exit_plan_mode`）。PTC preset 顶层只暴露 1 个 `run_code`，内层工具不体现在 request/header 顶层列表。最小 mock（无 lsp/subagent 缝）下 23 个工具、schema 4,975 字符；协议段 2,977 字符 / **5,015 字节**；50 个技能目录描述 2,296 字符（EV-05/EV-26）。

## Drivers

- 不重复宿主；默认面应尽量小但不得破坏核心模式。
- 任何默认工具面变化必须先有真实使用证据、替代验证和预算前后对比。
- 不在未证明收益前引入多包发布/版本矩阵复杂度。

## Evidence

| 证据 ID | 等级 | 支撑 | 局限 |
|---|---|---|---|
| EV-24 | A/B | 每包一个 `dsh.bundle`；`patch` 列表是一个 layer；各宿主线 Node engines | 官方开发文档+包元数据；未做多包原型 |
| EV-25 | B | rc.4 修复后预飞退出 0；oracle 79/79、三真实轮次全 PASS | Windows/本机凭据/模型；非全平台 |
| EV-26 | B | rc.3/rc.4 的 standard preset 工具可见性矩阵（136/140/141；omd 24） | 仅 standard preset 与工具名，不含每个 schema 大小；PTC 未测内层 |
| EV-05 | B | mock 的 23 工具/4,975 schema 字符、协议 5,015 字节、50 技能 2,296 字符、默认关闭 13 工具 | mock 不是真实 web 宿主；真实 schema 字符需另测 |

## Options considered

| 选项 | 说明 | 优点 | 代价/风险 | 结论 |
|---|---|---|---|---|
| A 单包 + Config/preset 门控 + 测量 | 保留一个 npm 包/一个 bundle；继续用 `tools.*`/`codeIntel.*` 等门控；先补全真实宿主测量再决定下一个默认面动作 | 风险最低、发布/升级不变、可逆 | 包体仍大；隔离只到配置/提示层 | **建议现在采用** |
| B 多 npm 包（core + integrations 等） | 拆成多个可独立安装的 npm 包（核心编排/证据 vs HUD/记忆/诊断等集成） | 真正可选安装；依赖/默认面隔离最彻底 | profile 组合、版本矩阵、发布/文档/迁移成本最高；需先做打包 spike | 等触发条件满足后再立新 ADR，不在本轮 |
| C 不治理、继续加默认工具 | 保持现状扩张 | 无立即工程成本 | 固定负载/工具选择复杂度继续增长；与 H1 冲突 | 否决 |

## Decision（拟议）

1. **现在采用 Option A**：保持单包单 bundle，不启动多包拆分；优化默认面优先使用现有 Config 开关/预设门控与证据化测量。
2. **建立默认面基线并作为后续每次改动的对照**（测量条目见下）。首次基线已记录在 Context；后续将真实 schema 字符与 PTC 内层加入专门测量，不在本 ADR 授权写产品代码。
3. **以下任一情况出现两项或以上**，才另立 ADR 评估 Option B：
   - 某个可选集成（如 HUD/社区记忆/诊断）在支持宿主上造成核心加载失败、依赖冲突或权限无法隔离；
   - 在获得批准的 Config/preset 门控后，默认固定负载仍无法达到届时商定的预算上限（需新 ADR 明确数值）；
   - 集成面需要独立于核心的发布节奏或维护 ownership。
4. **任何默认面变更**（关闭/删除/改名工具、改变默认模式行为）须独立 ADR/提案，并满足 charter §6 的弃用纪律。

## 默认面测量规格（后续执行时遵循）

| 维度 | 测什么 | 方法/入口 | 备注 |
|---|---|---|---|
| 工具可见性 | 默认/Team 开/Plan 模式下总工具名与 omd_* 子集 | 复用 `scripts/probe-native-integration.mjs` 的 standard preset 矩阵（当前仅记录名字；扩展 schema 统计需另批） | 需在每次 DSH 新版本/工具注册变更后重跑 |
| 固定文本负载 | omd 工具 schema 字符、协议段字节、技能目录描述字符 | `schema-measure.mjs` 类只读测量；协议测试 `tests/lib/protocol.test.js` 预算门 | mock/真实 web 宿主均记；口径必须标注 |
| PTC 内层 | PTC preset 下内层可用工具数与 schema | 需研究宿主 PTC 的 SDK/工具暴露入口（request/header 顶层只有 run_code，不能由此断言内层缺失） | 本项是**已知测量盲区**，不得用顶层 1 个工具误导结论 |
| 使用证据 | omd 工具调用/会话样本，按族统计 | 只读离线分析 `.dsh` 会话日志（需隐私/脱敏；不导出用戶内容） | 观察期至少覆盖真实使用 ≥4 周；零调用不等于可删 |
| 改动前后 | 同一宿主/预设/模型下 before vs after 差值 | 同一命令重复测量；记录日期/版本/环境 | 未达预算/无正向收益不推广 |

**当前基线快照（2026-12-21，只读）**：

| 项 | rc.3 | rc.4 | 口径 |
|---|---|---|---|
| standard 默认总工具数（omd 子集） | 136（24） | 136（24） | 临时 web profile（含 omd）+ standard preset |
| Team 模式开启（defaultEnabled=true） | 140（24） | 140（24） | 同上；新增 4 个 team_task_* |
| Plan 模式（Team 开启下再 /plan） | 141（24） | 141（24） | 同上；新增 exit_plan_mode |
| PTC preset 顶层工具 | 1（run_code） | 1（run_code） | 顶层不可见内层；盲区 |
| mock 下 omd 工具数 / schema 字符 | 23 / 4,975 | — | 无 lsp/subagent 缝的最小 mock |
| 协议段 / 技能目录描述 | 2,977 字符 / 5,015 字节；50 条 / 2,296 字符 | — | mock 统计（EV-05） |

## Consequences / Risks

- 单包继续携带所有代码/依赖；配置门控不能减少安装体积或全部常驻体感——这是已知取舍，达到触发条件再用数据决定拆包。
- 若不做测量就按“零调用”删工具，可能误伤低频重要功能；因此默认面变更必须独立 ADR。
- 若 PTC 内层无法直接测量，需记录为盲区，不能以顶层 1 个工具误判整体默认面很小。

## Acceptance & Verification

- 本轮只新增/更新文档与 ADR；ADR-0004 维持 Proposed 直至用户批准；
- 不改变 `package.json`、`lib/`、bundle、工具默认集合或发布；
- 后续若提出默认面变更，必须附上本表同口径 before/after 测量、使用证据、替代验证与回滚。

## Rollback

本 ADR 仅规划：无运行态可回滚；文档修订可直接 revert。

## Review trigger

DSH 0.3 stable/0.4 预发布、任一集成纳入/退出时、或准备提出默认面/拆包改动前；若触发项满足，转为新 ADR 讨论 Option B。

## Approval

- 状态：**Approved（P1）**。用户 2026-12-21 回复 `E1 + P1 + M`，接受本 ADR：采用单包 + 配置/preset 门控、当前基线与测量规格、拆包触发条件。任何代码/默认面/包结构变更仍需另行 ADR 批准。