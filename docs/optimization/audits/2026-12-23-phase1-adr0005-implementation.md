# ADR-0005 Phase 1 实施报告：HUD 编排覆盖层减法（2026-12-23）

- **Status**：**Implemented（自测通过；Critic 两轮复核 PASS，EV-56；真 Web UI 验收待做）**。
- **依据**：ADR-0005（Accepted，P2甲 + P3甲）、用户 2026-12-23 「甲」。
- **基线**：分支 `optimization/phase0`（前一提交 `a938e8c`）。仅改仓库内文件；未安装/升级 DSH，未改全局宿主，未重跑真实宿主轮次。

## 1. 结果（对照 ADR-0005 §2–§4）

| 项 | 结果 |
|---|---|
| 保留 6 类编排卡 | 状态行/tier、PRD 进度、编队/交接、需要你（**仅** omd 干预信号）、固定负载/路由预算（`detail.context` + full 的 `toolCalls`）、记忆计数 |
| 移除宿主重复面 | 上下文占用/构成（`contextPressure`/`contextBreakdown`）、cost/model/effort/token（`tokenUsage`/`modelSelection`）、goal/todos、subagent/subagentTiming 名单、活动时间线/最近事件/已加载技能/通用计数、宿主 questions；数据面诊断从默认面板移除（ADR 保留在 full 维护诊断） |
| 客户端投影读取 | `lib/client.js` 不再调用 `useProjection`（单测断言调用序列为空）；`HOST_FACE_KEYS`、各 host 投影卡与 i18n 相关死文案已移除 |
| `omdActivity` 投影 | 删除 `lib/projection/{activity,definition,register,schema}.js`（4 文件 **16,673 B**）；移除 `lib/index.js` 的 import/注册和 probe 行，删 `scripts/verify-projection-e2e.mjs` 与两个投影测试文件 |
| 数据面瘦身 | `hudSnapshot` 不再注入 `detail.counts` / `detail.effort` / `detail.recent`；`makeHudHandler`/`registerHudRoute`/`index.js` 不再接受 `countsOf`；保留 `toolCalls`（路由预算）与 `detail.context`（固定负载） |
| MCP wire | `omd_hud_render`/`omd_hud_summary` 与五要素 `summary` 不变；`HUD_FIELDS`/`HUD_CONTRACT_VERSION` 未改 |
| `hudRoute:false` | 保留；路由仍 loopback 只读 + no-store；`cwd` 安全校验复用 `lib/cwd-guard.js` |
| preset/设置 | minimal/focused/full 三档与默认 focused 保留；设置卡只剩两个卡片开关（固定负载、记忆）+ 三个 preset + 服务端默认 + 恢复默认；full 专属「数据源（维护诊断）」卡（cwd / 最近取数 / 数据来源）按 §2.2 保留 |
| 客户端体积 | `lib/client.js` **128,537 B → 82,196 B**（**−46,341 B，−36.1%**）；行数 1,552 → 1,099 |

## 2. 改动文件

- `lib/client.js`：删 `useLiveContext`/`liveContextModel`/`useHostFaces`、host 投影卡（quest/crew/cost/activity/skills/counts/effort）、live context 与无关 helper/i18n hint；把上下文卡改为只读 `detail.context` 的「固定负载」卡；`needsCard` 只收 interventions；`HIDABLE` 改为 `[context, memory]`；full 恢复轻量「数据源（维护诊断）」卡（只读 snap.cwd/at/数据来源，不恢复宿主投影）；`CAL.attention` 改成「仅 omd 干预台账」并清理旧投影词典/规则。
- `lib/hud-route.js`：删 `counts`/`effort`/`recent` 数据并反复确认不输出；保留 `context`/`teammates`/`handoffs`/`interventions`/`prd`。
- `lib/hud.js`：`renderCard` 删「计数」行；保留固定负载行与记忆。
- `lib/index.js`：删 activity projection import/注册/probe；删 `countsOf` 注入。
- `scripts/audit-dimension-closure.mjs` + `docs/dimension-framework.md`：移除两个被删路径的维度映射行（否则闭包孤儿测试红）。
- `assets/skills/hud/SKILL.md` / `SKILL.zh.md`：重写为 ADR-0005 后的可见范围、preset/降级、保留/移除数据面与诚实边界。
- `README.md`：HUD 行、settings 说明与 tierEffort 说明同步；测试计数 61 files / 616 tests。
- `docs/host-compat.md`：顶部加 ADR-0005 说明（旧预飞行记录保留为历史）。
- 测试：重写/删减 `tests/lib/client-bundle.test.js`（host 投影卡删除、保留 orchestration 卡、新增 Phase 1 叠加回归）；更新 `hud.test.js`/`hud-route.test.js`/`hud-preview-script.test.js`；删除 2 个 projection 测试文件。

## 3. 验证（实跑）

- `npm test`：**61 files / 616 tests passed**（原 63 files / 656；删两个 testing file 与已删冗余断言）。
- `scripts/hud-preview.mjs`：六套预览（zh/en × 320/380/480）各 33 页生成成功。
- `scripts/hud-audit.mjs`：**198/198 pages clean**（0 溢出 / 0 截断 / 0 对比度回归，min contrast 4.5）。
- 专测断言：`useProjection` 零调用；移除卡片 key（quest/crew/cost/activity/skills/counts）absent；full 有 `meta`、focused 无 `meta`（F1）；「需要你」tooltip 不再含「待回答的提问/宿主投影」且源码不含旧投影词条（F2）；固定负载/记忆/编队/PRD/干预仍可渲染；`hudSnapshot` 不再出 `counts/effort`；`hudRoute:false` 与 `cwd` guard 测试保持通过。

## 4. 未完成 / 边界（诚实）

- **未**安装/升级 DSH、未重启宿主；**未**做真实运行中 Web UI 的重载后截图与人工验收（ADR-0005 §4 第 6 项原文要求）。本次只跑了 preview mirror + `hud-audit` 静态量测。
- 已送独立 Critic 两轮只读复核：首轮 `94c6101` **REVISE F1–F2** → 修复 `08a75c6` → 第二轮 **PASS（EV-56）**（见 §6）；仍待真 Web 验收，不写 Verified。
- `scripts/hud-preview.mjs` 的旧场景夹具中仍有历史 host-projection 字段（client 已不读）；未逐场景重写，仅验证渲染结果与审计通过。若后续要清死场景，可另开小型清理。
- 未改 SemVer / 未 publish / 未开始 Phase 3/4。

## 5. 下一步建议

1. 第二轮 Critic 复核 F1–F2 修复；PASS 后补真 Web UI 截图/人工验收，再考虑 Verified。

## 6. 独立 Critic 复核（EV-55 首轮 REVISE F1–F2 → 修复 → EV-56 第二轮 PASS）

Critic（只读 `94c6101`）实跑 `npm test` 61 files / 614 tests passed（本轮新回归加入前）与 `hud-audit` 198/198 clean，确认六类保留/七类移除/数据合同主体成立；裁决 **REVISE**，两处阻断：

- **F1**：full 预设没有按 ADR-0005 §2.2/§2.3 保留「数据源/维护诊断」；当时 meta 卡全部被删。
- **F2**：可见的「需要你」口径仍称含宿主 questions（CAL.attention 中英旧文），且旧 host 投影 i18n 词条/规则（contextPressure/contextBreakdown/tokenUsage/omdActivity/modelSelection 等）残留；报告「i18n 死文案已移除」不实。

修复：
- **F1**：`lib/client.js` 的 full 分支新增轻量「数据源（维护诊断）」卡，仅显示 `cwd` / `最近取数` / `数据来源`（omd state · notepad · events.jsonl 64 KiB），cwd/at 来自 hudSnapshot；focused/minimal 仍无 meta。新增 F1 测试（full 有 / focused 无）。
- **F2**：`CAL.attention` 中英改成仅 omd 干预台账；删除旧 host 投影 exact 词条及 modelSelection 规则；进一步清理 34 条已无引用的旧 label exact key；新增 F2 源码/渲染断言（旧词不在源码与 data-tip）。

修复后实测：`npm test` **61 files / 616 tests passed**；`hud-audit` **198/198 clean**（重新生成六套 preview）；client **82,196 B**。修复提交在 94c6101 之后（见 git log）。


### 第二轮复核：PASS（EV-56）

Critic 只读 `08a75c6`，实跑 `npm test` **61 files / 616 tests passed**、`hud-audit` **198/198 clean**，确认 F1/F2 均已实质关闭、未引入新阻断，结论 **PASS（仅代码复核）**。真 Web UI 截图/人工验收仍未做，状态维持 Implemented，不写 Verified。
