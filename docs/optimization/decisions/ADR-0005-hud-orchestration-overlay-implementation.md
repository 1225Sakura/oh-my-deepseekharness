# ADR-0005：HUD 收窄为编排覆盖层与 `omdActivity` 退役（Accepted — P2甲 + P3甲）

- **Status**：**Accepted → Implemented → Verified（2026-12-30；真 Web UI 验收 PASS，EV-57；独立 Critic 两轮复核 PASS，EV-56）**（用户 2026-12-22 拍板 **`P2甲 + P3甲`**）
- **Implementation**：2026-12-23 用户「甲」后按 §3 实施；见 [Phase 1 实施报告](../audits/2026-12-23-phase1-adr0005-implementation.md) / EV-54。2026-12-30 在用户批准的 `web` profile 重挂载后完成真 Web UI 验收，见 [真 Web UI 验收记录](../audits/2026-12-30-adr0005-live-web-acceptance.md) / EV-57。
- **日期**：2026-12-21　**Owner**：lead
- **相关**：[PROPOSAL-0002](../proposals/PROPOSAL-0002-hud-orchestration-overlay-boundary.md)（A 已选）、[PROPOSAL-0002 的 dsh-context 审计](../audits/2026-12-21-dsh-context.md)、[ADR-0002](ADR-0002-host-first-thin-orchestration.md)、[ADR-0004](ADR-0004-default-surface-measurement-and-packaging.md)、`assets/skills/hud/SKILL.zh.md`、`.omd/plans/hud-cockpit.md`

## 1. 背景与已决方向

用户 2026-12-21 选定 **HUD-A（编排覆盖层）**：omd HUD 保留编排专属语义；通用上下文、成本、通用活动/多 Agent 总览交给宿主官方面板（用户自愿安装的第三方工具可并存）。本 ADR **不**改代码，只把方向落成可审核的实施边界。

依据：① `dsh-context` 的 M2 深审与 2026-12-22 复核收紧为 `watch`（除已知外联/缓存写入/余额与凭据路径/worker eval 外，还核实存在**全局 System Prompt Prefix/Suffix 注入配置**，对应 OWASP Agentic Top 10 `ASI01`/`ASI04`/`ASI06`，见 `EV-27`/`EV-30`/`EV-37`），不能作为默认数据源；② 宿主已有 contextPressure/contextBreakdown、tokenUsage、modelSelection、goal、todos、questions、subagent/timing、timeline/stats 等第一方投影；③ 主仓 `c2b1ded0` 深度审计（`EV-39`）证实 **`lib/` 42 文件共约 370 KB，其中 HUD + 投影占 183.3 KB（49.5%）**：`lib/client.js` 128,537 B/1,553 行、`lib/hud-route.js` 16,888 B、`lib/hud.js` 15,850 B、`lib/projection/*` 4 文件共 16,673 B（`activity.js`/`register.js`/`schema.js`/`definition.js`）、`lib/state/tools/hud.mjs` 5,311 B。**移除活动时间线与已加载技能卡后，`omdActivity` 会话投影将零消费者，故按 `P3甲` 一并移除**；另顺手清理 `lib/hud-route.js` 重复的 `isSafeWorkspaceCwd()`，改复用单源 `lib/cwd-guard.js`。

## 2.  Proposed 决定：卡片处置

### 2.1 保留（omd 编排核心，独立于第三方）

| 卡片/区域 | 保留内容 | 数据来源（仅 omd 自有/必要） |
|---|---|---|
| 编排状态行 | 主模式/次要模式、阶段/phase、轮次、stale、健康状态 | `.omd/state` 的 omd 模式状态（`omd_state_get_status` / 路由同源读取） |
| PRD 进度 | story 完成度、当前 story（后续 criterion/evidence 需另 ADR） | omd PRD 状态 |
| 团队/交接 | 团队五阶段泳道、handoff 状态、本会话 omd 队员 | `.omd/plans/team-*.md`、`.omd/state`、团队 registry |
| 需要你（omd） | omd 自己的审批/阻塞/干预请求 | omd interventions 台账 |
| 固定负载/路由预算 | omd 协议与技能目录字符、必要时的派发/fallback 计数 | omd 静态面与 `.omd/state/events.jsonl` 聚合 |
| 记忆计数 | notepad 三区计数（仅计数/入口） | omd notepad |

### 2.2 让位（默认 HUD 不再渲染；官方/用户自装工具负责）

| 现有区域 | 处置 | 原因 |
|---|---|---|
| 上下文占用/构成（ContextMeter 复刻） | 从 HUD 移除；使用宿主官方上下文面板/ContextMeter | 第一方已有同源投影，避免复刻 |
| 代价/模型/effort/token 汇总 | 移除；使用宿主官方 token/model 显示 | 非编排语义 |
| 目标与任务（host goal/todos） | 移除；使用宿主官方目标/任务面板 | 宿主投影的重复呈现 |
| 谁在干活（host subagent/timing 名单） | 移除；本会话 omd 队员仅保留在团队泳道；通用子代理用宿主面板 | 与宿主重复 |
| 活动时间线/最近事件/已加载技能/通用工具计数 | 移除；通用活动/上下文由宿主/dsh-context | 数据面已有更合适归属 |
| **`omdActivity` 会话投影（`lib/projection/*`，4 文件 16.7 KB）** | **随活动时间线卡一并移除（`P3甲`）** | 活动时间线/已加载技能移除后零消费者，继续后台折叠宿主事件纯属无益开销（`EV-39`） |
| 数据源诊断/数据面说明 | 从默认面板移除，保留在文档/维护者 full 视图（若后续保留 full） | 非常驻用户价值 |
| 宿主 questions 区域 | 使用宿主原生提问 UI；omd 仅保留自己的干预提醒 | 避免与原生审批/提问重复 |

### 2.3 接口与兼容边界

- **MCP wire 面不变**：`omd_hud_render` / `omd_hud_summary` 的五要素语义与签名保持；本 ADR 不扩展 MCP 工具。
- **`/oh-my-dsh/hud.json`**：保留 loopback 只读路由与现有 **`hudRoute: false` 安全阀开关**（主仓 `README.md` 已注明该路由无鉴权、`?cwd=` 可读任意已存在目录的 `.omd` 摘要，多用户/非可信本机环境须保持可关闭，`EV-33`）；只为保留卡片提供数据。旧私有键（`context*`、`tokenUsage`、`goal`、`todos` 等）在下一次客户端/服务端同版本发布中移除；若存在外部读取，先以版本说明/过渡期处理（该路由文档声明为私有面，不保证跨版本键集）。
- **preset**：`minimal` = 状态行+stale；`focused`（默认）= 2.1 的编排卡；`full`（若保留）= 编排卡+固定负载/维护诊断（仍不含通用上下文/成本仪表盘）。
- **无新依赖**：不依赖 dsh-context/任何第三方 UI 包；不新增网络请求/权限/工具；仅减少数据读取与渲染。

## 3. 实施与迁移清单（未来执行时才做）

| 阶段 | 内容 | 验证 |
|---|---|---|
| M0 基线/冻结 | 记录当前 HUD 截图、preset、语言文案与测试基线；确认需保留的 MCP/route 契约 | 现有 `npm test` 绿；截图存档 |
| M1 数据面 | 按 2.1 裁剪 `lib/hud-route.js`/`lib/hud.js` 的私有输出；删除不再使用的主机投影读取与文案；`lib/hud-route.js` 删除本地重复 `isSafeWorkspaceCwd()` 并改从 `lib/cwd-guard.js` 单源导入（`EV-39`）；移除 `lib/projection/*` 并在 `lib/index.js` 摘除 `registerActivityProjection`（`P3甲`）；同步清理 `scripts/verify-projection-e2e.mjs` 中 `omdActivity` 断言；保持 MCP wire | `tests/lib/hud-route.test.js`、`hud.test.js` 更新；route 响应断言；无新读面；启动日志零残留报错 |
| M2 客户端 | 精简 `lib/client.js` 渲染：删除 2.2 卡片/标签/口径字符串；保留本次无动效的 `--dsw-*` token 风格 | `tests/lib/client-bundle.test.js`、`tests/lib/hud-preview-script.test.js` 更新；bundle 构建；离线 UI 预览 |
| M3 文档/技能 | 更新 `assets/skills/hud/SKILL.md` / `SKILL.zh.md` 的可见范围、preset 与降级说明；更新 host-compat/README 只述编排覆盖层 | 测试/文档校验；双语同步 |
| M4 验收/发布 | 按验收清单人工验收 default/focused 与空态；运行全量测试与语法门；变更记录/回滚说明 | 见 §4；未达不发布 |

**预计触及文件（仅未来在主仓分支实施，路径已核验于主仓 `c2b1ded0`，`EV-33`/`EV-39`）**：`lib/hud.js`、`lib/hud-route.js`、`lib/cwd-guard.js`（供 `hud-route.js` 单源复用）、`lib/client.js`（HUD 相关片段）、`lib/projection/{activity,definition,register,schema}.js`（**移除**）、`lib/index.js`（摘除 `registerActivityProjection`）、`scripts/verify-projection-e2e.mjs`（同步清理 `omdActivity` 断言）、`assets/skills/hud/SKILL.md`、`assets/skills/hud/SKILL.zh.md`、`tests/lib/hud.test.js`、`tests/lib/hud-route.test.js`、`tests/lib/client-bundle.test.js`、`tests/lib/hud-preview-script.test.js`、相关 docs/registry。**不改** `omd_state_*`/`omd_notepad_*`/事件 schema；不删除 `.omd/state` 数据；保留 `hudRoute: false` 安全阀开关。

## 4. 验收标准（未来实施）

1. 默认 `focused` 面板只含 §2.1 保留的编排卡；没有上下文计量、成本/模型仪表、通用时间线/最近事件/技能清单、宿主 goal/todos/subagent 名单。
2. 空态只显示待命、上次活动与启动 omd 的提示；不渲染通用仪表盘空卡片。
3. `omd_hud_render` / `omd_hud_summary` 的五要素输出与当前契约一致（现有测试保持通过，或仅按经批准的新契约更新）。
4. `/oh-my-dsh/hud.json` 仍 loopback 只读、no-store，且保留 `hudRoute: false` 安全阀开关；不出现被移除卡片的数据抓取或新网络访问。
5. `minimal`/`focused`/`full` 档位与中英文文案一致；没有遗留死代码/死文案/悬空口径。
6. `npm test` 全绿（计数如有变化同步 README），语法门通过；真实 Web UI 截图/人工验收记录。
7. **`lib/projection/*`（`omdActivity`）移除验证（`P3甲`）**：宿主启动日志零残留报错，`lib/hud-route.js` 零重复 `isSafeWorkspaceCwd()`，`scripts/hud-audit.mjs` 0 溢出/0 对比度回归，`lib/client.js` 体积显著下降。

### 4.1 真 Web UI 验收（2026-12-30，EV-57）

- 用户批准「甲」：执行 `dsh plugin --profile web add D:\omd` 恢复 `link:D:/omd`。运行中 DSH 热加载 omd，宿主 PID 18868 未重启（11:07:24 启动）；新开已认证 Edge 标签加载真实 Web UI。
- 实测通过：已登录 Edge 的 `omd HUD` 右侧视图可见；默认聚焦空态只有待命/启动提示/固定负载/记忆，无宿主投影仪表；设置卡仅「固定负载/记忆」两个开关 + 三档预设/服务端默认/恢复默认；`精简` 仅状态行+纯文本卡；`完整` 出现工具调用（16 次，fallback 0）与「数据源（维护诊断）」（cwd、最近取数、数据源）；最后已恢复默认聚焦。
- 同机证据：真实路由返回 `ok:true`，`detail` 含 `context`、顶层含 `toolCalls`，无已删 `counts/effort/recent`；`omd_hud_render`/`omd_hud_summary` 输出一致；截图与哈希见验收记录。
- 边界：空态实机；中文/深色；英文/浅色/窄宽仍由 preview/audit/测试覆盖。未冷重启宿主，故本轮不新增启动日志样本；活动态与 F2 tooltip 仍以源码/preview/Critic 为证。

## 5. 回滚与弃用

- 若收窄引发回归，可回滚客户端/路由改动；`lib/projection/*`（`omdActivity`）为针对宿主会话日志的无状态派生折叠，无持久化数据迁移，`git revert` 即可完整恢复。
- 旧私有键如被外部脚本依赖，在变更说明中列弃用；不把私有 loopback 面承诺为稳定 API。
- 不删除用户安装的 dsh-context 或其它插件；omd 只是不再重复其通用视图。

## 6. 不做什么（本轮）

- 不修改 `lib/`、测试、HUD 技能/文案、`hud.json` 输出或 UI。
- 不安装/升级 dsh-context；不新增依赖；不把其网络/余额/缓存能力引入 omd。
- 不修改默认工具面/打包（ADR-0004 已接受的原策略不变）。

## 7. Approval（已签批规划定盘）

- **Human approval**：用户 2026-12-22 拍板 **`P2甲 + P3甲`**，正式接受本 ADR 的卡片处置、接口边界、`lib/projection/*`（`omdActivity`）一并移除、`hud-route.js` `isSafeWorkspaceCwd` 去重与迁移清单。
- **执行边界**：本轮仅完成规划文档定盘（**零仓库拉取、零代码改动**）；实际代码实施须在主仓 `1225Sakura/oh-my-deepseekharness` 的独立分支按 §3 实施并过 §4 验收门。
