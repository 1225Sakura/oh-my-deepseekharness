# ADR-0004：默认面测量与打包策略（Accepted — P1）

- **Status**：Accepted（用户 2026-12-21 选择 `E1 + P1 + M`；接受本 ADR 的规划/策略，仍不授权代码、默认工具面或包结构变更）
- **Date**：2026-12-21
- **Owner**：lead / 用户
- **Deciders**：用户
- **Supersedes / Superseded by**：—（补充 [ADR-0003](ADR-0003-capability-consolidation-and-bundling.md) 的 Option B 可行性）

## Context

用户选定 D1=C（基础优先 + 结构重整起步，先出 ADR 不先改码）。本轮只读核查得到两个决定打包方案的事实：

1. DSH 一个 npm 包只有一个 `dsh.bundle` 声明；`dsh.bundle.patch` 可以列多个 patch 文件，但它们在 profile 中按顺序作为**同一个 bundle layer** 应用（EV-24）。因此“同一个 npm 包拆成多个可独立安装的 bundle”不可行；真拆包=拆成多个 npm 包/发布物。
2. 当前 omd 默认面基线可测量：standard preset 下 rc.3 与 rc.4 均为 **136 个总工具（其中 24 个 omd_*）**；Team 模式开启后 140 个；Plan 模式后 141 个（新增 `exit_plan_mode`）。PTC preset 顶层只暴露 1 个 `run_code`，内层工具不体现在 request/header 顶层列表。最小 mock（无 lsp/subagent 缝）下 23 个工具、schema 4,975 字符；协议段 2,977 字符 / **5,015 字节**；50 个技能目录描述 2,296 字符（EV-05/EV-26）。主仓 `tests/lib/context-budget.test.js`（`c2b1ded0`，`EV-33`）已固化 CI 门禁：`OMD_TOOL_SCHEMA_BUDGET_CHARS=6500`（下限 `3000`；S4 关 8 工具后实测 `6,085` vs 基线 `8,410`）、`PROTOCOL_BUDGET_CHARS`（≤5120B / ≥2000B）、单技能描述 ≤200 字符（扩展摘要 `SUMMARY_MAX_CHARS=96`）、50 技能目录总量 ≤7000 字符、单 `SKILL.md`/`SKILL.zh.md` ≤20KB，且 `9dec4bb7` 已切换 `ctx.tools.getAll()`、`lib/skills.js` 已将 `omd-*` 扩展键迁入 `metadata.omd-*`。2026-12-22 深度审计（`EV-39`）另发现 3 项 **Phase 0 测量与预算急债**：① `lib/protocol.js` 已达 **5,015 / 5,120 B（97.9%，仅余 105 B）**；② `lib/context-audit.js:103` 以 `'x'.repeat(fixedChars)` 调 `estimateTokens()`，将中文按 ASCII 估算低估 3–4 倍；③ `context-audit.js` 的 `execute()` 未传 `exec?.agent` 且丢弃了 `ctx.systemPrompt.assemble({ agent })` 中的宿主段（该接缝可直接观测 PTC 真实常驻开销）。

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
| EV-17 | A/B | `agentskills.io` 三级渐进披露规范（Tier 1 `name`/`description` ~50–100 tokens、Tier 2 `<5,000 tokens`/`<500 行`、Tier 3 按需加载） | 2026-12-22 经 Web Search 与 `lib/skills.js` 核验，未归档全文 HTML |
| EV-33 | B | 主仓 `c2b1ded0` 已固化 `context-budget.test.js` 与 `lib/context-audit.js`（`6500/3000`、`5120B`、`200/96/7000`、`20KB`、`getAll()`） | 仅只读核验源码，本地未重跑 `npm test` |
| EV-35 | A/B | DSH 0.3 PTC（`run_code`）与 Anthropic Programmatic Tool Calling 表明 code mode 可大幅压缩工具 schema 与中间数据 token | 需在真实 DSH PTC preset 下实测系统提示与 TS SDK 绑定体积 |
| EV-36 | A | OpenTelemetry `semantic-conventions-genai` 统一 token 拆账口径（`cache_read.input_tokens` / `cache_write.input_tokens` / `reasoning.output_tokens` / `NO_CONTENT`） | Development 状态，接入需锁版本 |
| EV-39 | B | 主仓 `c2b1ded0` 深度审计：`protocol.js` 5,015/5,120 B（仅余 105 B）；`context-audit.js:103` `'x'.repeat()` 低估中文 3–4 倍；`execute()` 丢弃 `assemble({ agent })` 宿主段（PTC 直接观测缝） | 只读源码核验，待主仓 Phase 0 修复并实测 |
| EV-44 | A/B | 官方 `manifestVersion: 1`/`capabilities[]`/双 patch 分层；`dsh-standards` 仅为非官方辅助静态参考 | 见 [ADR-0007](ADR-0007-plugin-engineering-and-distribution.md)，不作运行时依赖 |
| EV-45 | B | 主仓 50 技能 / 33 角色 / `keywords.js` 8 路由（2026-12-30 复核实际 9 条含 `wiki`）/ `worktree.js` 收缩与 U4 覆盖事实 | 仅静态盘点，未采集 ≥4 周调用频次 |

## Options considered

| 选项 | 说明 | 优点 | 代价/风险 | 结论 |
|---|---|---|---|---|
| A 单包 + Config/preset 门控 + 测量 | 保留一个 npm 包/一个 bundle；继续用 `tools.*`/`codeIntel.*` 等门控；先补全真实宿主测量再决定下一个默认面动作 | 风险最低、发布/升级不变、可逆 | 包体仍大；隔离只到配置/提示层 | **建议现在采用** |
| B 多 npm 包（core + integrations 等） | 拆成多个可独立安装的 npm 包（核心编排/证据 vs HUD/记忆/诊断等集成） | 真正可选安装；依赖/默认面隔离最彻底 | profile 组合、版本矩阵、发布/文档/迁移成本最高；需先做打包 spike | 等触发条件满足后再立新 ADR，不在本轮 |
| C 不治理、继续加默认工具 | 保持现状扩张 | 无立即工程成本 | 固定负载/工具选择复杂度继续增长；与 H1 冲突 | 否决 |

## Decision

1. **现在采用 Option A**：保持单包单 bundle，不启动多包拆分；优化默认面优先使用现有 Config 开关/预设门控与证据化测量。单包内 `runtime`/`ui` 双 patch 逻辑分层与 `S6丙` 基线升级（`0.9.2` 放弃 `0.2.2`/`rc.3`）见 [ADR-0007](ADR-0007-plugin-engineering-and-distribution.md)。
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
| 固定文本负载 | omd 工具 schema 字符、协议段字节、技能目录描述字符 | `tests/lib/context-budget.test.js`（已固化 `6500/3000`、`5120B`、`7000`、`20KB`）+ `lib/context-audit.js`（`ctx.tools.getAll()`）。**Phase 0 必做（`EV-39`）**：修复 `context-audit.js:103` `'x'.repeat(fixedChars)` 导致的中文 token 低估 3–4 倍；在不改行为语义前提下精简 `lib/protocol.js`（当前 5,015/5,120 B，仅余 105 B）释放 **≥500 B** 安全余量 | mock/真实 web 宿主均记；口径必须标注 |
| **PTC 内层真实开销（P1 高优）** | **PTC preset 下实际注入模型的系统提示、TS SDK/工具定义绑定体积，以及常驻 `protocol.js` + 50 技能目录占比** | **Phase 0 优先切入点（`EV-39`）**：修复 `context-audit.js` 的 `execute()` 传入 `exec?.agent` 并读取 `ctx.systemPrompt.assemble({ agent })` **全部段**（宿主段 vs `oh-my-dsh:*` 段占比）+ `run_code` schema 体积，结合 `EV-35` 实测（request/header 顶层只有 `run_code`，不得误判默认面很小） | **默认 `web` profile 实跑 PTC**；从盲区升格为高优测量项 |
| **`agentskills.io` 合规门** | `name`（≤64、小写连字符、同名目录）、`description`（≤1024、第三人称、~50–100 tokens/技能）、`SKILL.md`（`<500 行` / `<5,000 tokens`）、`metadata.omd-*` 与 `allowed-tools` | 基于 `lib/skills.js` 与 `tests/lib/context-budget.test.js` **Phase 0 增补**剩余静态断言（`name ≤64` 同名目录、`SKILL.md <500 行`）（`EV-17`） | 仅检查与预算门，不新增运行时常驻文本 |
| **OTel GenAI token 拆账口径** | `gen_ai.usage.input_tokens`、`output_tokens`、`cache_read.input_tokens`、`cache_write.input_tokens`、`reasoning.output_tokens` | 锁定 `semantic-conventions-genai` 版本与 `OTEL_INSTRUMENTATION_GENAI_CAPTURE_CONTENT=NO_CONTENT`（`EV-36`）；明确区分 OpenAI（含缓存）与 Anthropic（不含缓存）输入语义 | 用于跨模型/跨模式同口径对比 |
| 使用证据 | omd 工具调用/会话样本，按族统计 | 只读离线分析 `.dsh` 会话日志（需隐私/脱敏；不导出用户内容） | 观察期至少覆盖真实使用 ≥4 周；零调用不等于可删 |
| 改动前后 | 同一宿主/预设/模型下 before vs after 差值 | 同一命令重复测量；记录日期/版本/环境 | 未达预算/无正向收益不推广 |

## PTC（`run_code`）一等公民全链路验证矩阵（`S5甲` · `HOST-004`）

DSH 0.3 默认 `web` profile 运行 PTC preset，顶层仅暴露 `run_code`（`EV-26`/`EV-35`）。自 2026-12-22（`S5甲`）起，不再将 PTC 视为被动盲区，而是列为一等公民的 **5 项全链路验证矩阵**（见 [host-watch.md](../host-watch.md) `HOST-004` 与 [roadmap.md](../roadmap.md) Phase 0）：

| # | 验证链路 | 要验证什么 | 预期结果 / 失败处置 | 关联模块 |
|---|---|---|---|---|
| 1 | `leaf-guard` 委派护栏 | 在 `run_code` 内尝试嵌套或越界调 `omd_delegate` | 护栏仍生效并正确拦截越级派发；若绕过则立即阻塞 Phase 4 发版 | `omd_delegate` / `leaf-guard` |
| 2 | `defend` pre/post-execute | 经 `run_code` 间接触发文件/命令调用时，3 缝扫描与 **S10 erasable-syntax 预检** 是否触发 | 保持拦截/预检一致，不得因内层调用绕过 `stripTypeScriptTypes` 与安全缝 | `lib/defend.js`（Phase 3 拆 S10） |
| 3 | `intervene` 批量错误干预 | `run_code` 单脚本内批量调用工具出现连续失败时的错误聚合与熔断 | 准确识别内层失败并触发熔断/干预，不静默吞错或无限重试 | `interventions` |
| 4 | `context-audit` 真实负载 | 传入 `exec?.agent` 读取 `ctx.systemPrompt.assemble({ agent })` **全段** + `run_code` schema 体积（修复中文 `'x'.repeat()` 低估） | 输出 PTC vs Standard 对照占比与修正后 token 估值（宿主段 vs `oh-my-dsh:*` 段） | `lib/context-audit.js` |
| 5 | `state / prd / delegate` 编排闭环 | 通过 `run_code` 脚本调用 `omd_state_*`、`omd_prd_*`、`omd_delegate` 完成最小闭环 | 状态锁、PRD 台账写入、返回值结构与 Standard preset 完全等价 | `lib/state/*` / `prd.mjs` / `omd_delegate` |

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

- 本轮只新增/更新文档与 ADR（ADR-0004 已 `Accepted`，但仍不授权代码/默认工具面/包结构改动）；
- 不改变 `package.json`、`lib/`、bundle、工具默认集合或发布；
- 后续若提出默认面变更，必须附上本表同口径 before/after 测量、使用证据、替代验证与回滚。

## Rollback

本 ADR 仅规划：无运行态可回滚；文档修订可直接 revert。

## Review trigger

DSH 0.3 stable/0.4 预发布、任一集成纳入/退出时、或准备提出默认面/拆包改动前；若触发项满足，转为新 ADR 讨论 Option B。单包双 patch 分层、`0.9.2` 基线硬切换（`S6丙`）与发布链见 [ADR-0007](ADR-0007-plugin-engineering-and-distribution.md)。

## Approval

- 状态：**Approved（P1）**。用户 2026-12-21 回复 `E1 + P1 + M`，接受本 ADR：采用单包 + 配置/preset 门控、当前基线与测量规格、拆包触发条件。任何代码/默认面/包结构变更仍需另行 ADR 批准。
