# ADR-0005 Phase 1 实施报告：HUD 编排覆盖层减法（2026-12-23）

- **Status**：**Implemented（自测通过；等待独立复核与真 Web UI 验收）**。
- **依据**：ADR-0005（Accepted，P2甲 + P3甲）、用户 2026-12-23 「甲」。
- **基线**：分支 `optimization/phase0`（前一提交 `a938e8c`）。仅改仓库内文件；未安装/升级 DSH，未改全局宿主，未重跑真实宿主轮次。

## 1. 结果（对照 ADR-0005 §2–§4）

| 项 | 结果 |
|---|---|
| 保留 6 类编排卡 | 状态行/tier、PRD 进度、编队/交接、需要你（**仅** omd 干预信号）、固定负载/路由预算（`detail.context` + full 的 `toolCalls`）、记忆计数 |
| 移除宿主重复面 | 上下文占用/构成（`contextPressure`/`contextBreakdown`）、cost/model/effort/token（`tokenUsage`/`modelSelection`）、goal/todos、subagent/subagentTiming 名单、活动时间线/最近事件/已加载技能/通用计数、宿主 questions、数据面诊断 |
| 客户端投影读取 | `lib/client.js` 不再调用 `useProjection`（单测断言调用序列为空）；`HOST_FACE_KEYS`、各 host 投影卡与 i18n 相关死文案已移除 |
| `omdActivity` 投影 | 删除 `lib/projection/{activity,definition,register,schema}.js`（4 文件 **16,673 B**）；移除 `lib/index.js` 的 import/注册和 probe 行，删 `scripts/verify-projection-e2e.mjs` 与两个投影测试文件 |
| 数据面瘦身 | `hudSnapshot` 不再注入 `detail.counts` / `detail.effort` / `detail.recent`；`makeHudHandler`/`registerHudRoute`/`index.js` 不再接受 `countsOf`；保留 `toolCalls`（路由预算）与 `detail.context`（固定负载） |
| MCP wire | `omd_hud_render`/`omd_hud_summary` 与五要素 `summary` 不变；`HUD_FIELDS`/`HUD_CONTRACT_VERSION` 未改 |
| `hudRoute:false` | 保留；路由仍 loopback 只读 + no-store；`cwd` 安全校验复用 `lib/cwd-guard.js` |
| preset/设置 | minimal/focused/full 三档与默认 focused 保留；设置卡只剩两个卡片开关（固定负载、记忆）+ 三个 preset + 服务端默认 + 恢复默认 |
| 客户端体积 | `lib/client.js` **128,537 B → 87,289 B**（**−41,248 B，−32.1%**）；行数 1,552 → 1,055 |

## 2. 改动文件

- `lib/client.js`：删 `useLiveContext`/`liveContextModel`/`useHostFaces`、host 投影卡（quest/crew/cost/activity/skills/counts/effort）、live context 与无关 helper/i18n hint；把上下文卡改为只读 `detail.context` 的「固定负载」卡；`needsCard` 只收 interventions；`HIDABLE` 改为 `[context, memory]`。
- `lib/hud-route.js`：删 `counts`/`effort`/`recent` 数据并反复确认不输出；保留 `context`/`teammates`/`handoffs`/`interventions`/`prd`。
- `lib/hud.js`：`renderCard` 删「计数」行；保留固定负载行与记忆。
- `lib/index.js`：删 activity projection import/注册/probe；删 `countsOf` 注入。
- `scripts/audit-dimension-closure.mjs` + `docs/dimension-framework.md`：移除两个被删路径的维度映射行（否则闭包孤儿测试红）。
- `assets/skills/hud/SKILL.md` / `SKILL.zh.md`：重写为 ADR-0005 后的可见范围、preset/降级、保留/移除数据面与诚实边界。
- `README.md`：HUD 行、settings 说明与 tierEffort 说明同步；测试计数 61 files / 614 tests。
- `docs/host-compat.md`：顶部加 ADR-0005 说明（旧预飞行记录保留为历史）。
- 测试：重写/删减 `tests/lib/client-bundle.test.js`（host 投影卡删除、保留 orchestration 卡、新增 Phase 1 叠加回归）；更新 `hud.test.js`/`hud-route.test.js`/`hud-preview-script.test.js`；删除 2 个 projection 测试文件。

## 3. 验证（实跑）

- `npm test`：**61 files / 614 tests passed**（原 63 files / 656；删两个 testing file 与已删冗余断言）。
- `scripts/hud-preview.mjs`：六套预览（zh/en × 320/380/480）各 33 页生成成功。
- `scripts/hud-audit.mjs`：**198/198 pages clean**（0 溢出 / 0 截断 / 0 对比度回归，min contrast 4.5）。
- 专测断言：`useProjection` 零调用；移除卡片 key（quest/crew/cost/activity/skills/counts/meta）全部 absent；固定负载/记忆/编队/PRD/干预仍可渲染；`hudSnapshot` 不再出 `counts/effort`；`hudRoute:false` 与 `cwd` guard 测试保持通过。

## 4. 未完成 / 边界（诚实）

- **未**安装/升级 DSH、未重启宿主；**未**做真实运行中 Web UI 的重载后截图与人工验收（ADR-0005 §4 第 6 项原文要求）。本次只跑了 preview mirror + `hud-audit` 静态量测。
- **未**送独立 Critic 代码复核；因此状态写 **Implemented（自测通过）**，不写 Verified。
- `scripts/hud-preview.mjs` 的旧场景夹具中仍有历史 host-projection 字段（client 已不读）；未逐场景重写，仅验证渲染结果与审计通过。若后续要清死场景，可另开小型清理。
- 未改 SemVer / 未 publish / 未开始 Phase 3/4。

## 5. 下一步建议

1. 独立 Critic 对本次 Phase 1 代码 diff 做只读复核（重点：数据面合同、是否仍有遗漏的宿主投影读取、预设/设置/文档一致性、测试删减是否过度）。
2. 在允许重启/隔离宿主的窗口做真 Web UI 截图与人工验收，之后再标 Verified。
