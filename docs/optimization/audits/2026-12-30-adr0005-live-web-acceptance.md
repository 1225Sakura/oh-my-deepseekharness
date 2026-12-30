# ADR-0005 Phase 1 真 Web UI 验收记录（2026-12-30）

- **结论**：**PASS**。ADR-0005 §4.6 的真 Web UI 验收门已在本机运行中的 DSH Web 宿主上通过；Phase 1 / HUD-001 可升为 **Verified**（代码复核见 EV-56，本次真 Web 证据为 EV-57）。
- **授权**：用户选择 **甲**——允许把本地工作树重新 link 回 `web` profile，并在真实 Web UI 截图验收（2026-12-27 与 2026-12-30 两次确认）。由 lead 通过 CUA 在已登录的 Microsoft Edge 中执行与取证。
- **宿主**：`http://127.0.0.1:3080`，Windows 本机 `web` profile；进程 PID **18868**（`node ...\dsh\lib\bin.js web --no-open --port 3080`，创建于 **2026-12-30 11:07:24**）；已装 DSH 为 `0.3.0-rc.3` 线。
- **收尾状态**：HUD 本地偏好已用面板「恢复默认」清除，浏览器回到服务端默认 **聚焦（focused）**；`web` profile 保留 `"@sakura12/oh-my-deepseekharness": "link:D:/omd"`。

## 1. 重挂载与真实加载

1. 验收前 `dsh plugin --profile web list` 只有 11 个包，**没有** omd；`web` profile 的 dependencies 也无 omd；已登录 Edge 访问 `/oh-my-dsh/hud.json?cwd=D%3A%5Comd` 返回 404。因此先重挂载本地工作树（用户批准的「甲」）。
2. 执行 `dsh plugin --profile web add D:\omd`：退出码 0，pnpm 输出 `dependencies: + @sakura12/oh-my-deepseekharness link:D:/omd`。之后 `dsh plugin --profile web list` 为 12 个包，含 `@sakura12/oh-my-deepseekharness@link:D:/omd`；profile 的 `node_modules/@sakura12/oh-my-deepseekharness` 指向 `D:\omd`。
3. DSH 运行中进程**热加载**了新 link 的 omd（工具/技能目录立即出现 omd，`omd_hud_summary` 可用）；宿主 PID 仍为 18868、启动时间未变，因此本次没有强杀或冷重启宿主。随后在新开的已登录 Edge 标签加载 `http://127.0.0.1:3080/`，右侧视图选择器出现 **omd HUD**，打开并验证真实 client bundle 面板。

## 2. 真实 Web UI 实测

| 验收面 | 实测 | 结论 |
|---|---|---|
| 数据路由 | 已登录 Edge 打开 `GET /oh-my-dsh/hud.json?cwd=D%3A%5Comd`，返回 `ok:true`、`cwd:"D:\\omd"`、`preset:"focused"`、`summary.mode:"idle"`；`detail` 为 `primary:null / modes:[] / tier:"ok" / lastActivity:null / context:{protocolChars:2759,skills:50,core:13,extension:37,catalogChars:2296}`；顶层 `toolCalls={total:16,byTier:{low:4,medium:7,high:3,explicit:2},fallbackCount:0}`。**未出现** `detail.counts` / `detail.effort` / `detail.recent`。 | PASS |
| 默认聚焦 · 空态 | 面板显示「待命 · 当前没有运行中的 omd 模式」、五模式启动提示、**固定负载**（协议段 2759 字符已注入；技能目录 2296 字符 · core 13 / ext 37 共 50）、**记忆**三区计数、脚注「正在监测目录：D:\omd」与「设置」。无工具调用/数据源卡，也无任何宿主投影仪表（上下文计量、成本/模型/effort/token、goal/todos、宿主子代理名单、活动时间线、最近事件、已加载技能、通用计数）。 | PASS |
| 设置卡 | 展开「设置」后仅见：预设 `服务端默认（聚焦）` / `精简` / `聚焦` / `完整`；`显示这些卡片` 下仅 **固定负载** 与 **记忆** 两个复选框；以及 `恢复默认`。提示明示偏好只存在本浏览器、不改服务端配置。 | PASS |
| 精简 minimal | 在设置中选 `精简`：右侧只留下单行状态（`omd 编排状态` · `状态正常`）、`[omd] 编排状态` 纯文本卡（含当前无模式、启动提示、记忆/上下文摘要）与「正在监测 D:\omd · 最近取数 11:22:17」脚注。**没有**固定负载/记忆卡片、工具调用、数据源，也没有宿主投影空卡。 | PASS |
| 完整 full | 在设置中选 `完整`：除编排/固定负载/记忆外，新增 **工具调用** 卡（16 次路由判定、fallback 异常 0 次；low 4 / medium 7 / high 3 / explicit 2 的构成条与图例）与 **数据源（维护诊断）** 卡（`cwd D:\omd`、最近取数、来源 `state · notepad · events.jsonl (64 KiB tail)`）。focused 专属脚注不再出现。 | PASS |
| 恢复默认 | 点击「恢复默认」：预设回到 `服务端默认（聚焦）`，工具调用/数据源卡消失，设置关闭；最终页面为默认聚焦空态。 | PASS |
| MCP wire 同源 | 运行宿主中 `omd_hud_render({})` 返回 `summary={mode:"idle",round:null,story:null,agents:0,todo:{working:0,priority:10,manual:0}}` 与 `[omd] 编排状态` 卡；`omd_hud_summary({})` 返回同一五要素 JSON。 | PASS |

### 2.1 截图证据

| 状态 | 整窗原始截图（2560×1392） | HUD 侧栏裁切（590×1010） |
|---|---|---|
| 默认聚焦（恢复默认后的最终态；空态） | [focused-idle-2560x1392.png](assets/2026-12-30-adr0005-live-web/focused-idle-2560x1392.png) | [focused-hud-590x1010.png](assets/2026-12-30-adr0005-live-web/focused-hud-590x1010.png) |
| 完整（工具调用 + 数据源维护诊断） | [full-idle-2560x1392.png](assets/2026-12-30-adr0005-live-web/full-idle-2560x1392.png) | [full-hud-590x1010.png](assets/2026-12-30-adr0005-live-web/full-hud-590x1010.png) |
| 精简（设置卡展开；只显示纯文本卡） | [minimal-idle-2560x1392.png](assets/2026-12-30-adr0005-live-web/minimal-idle-2560x1392.png) | [minimal-hud-590x1010.png](assets/2026-12-30-adr0005-live-web/minimal-hud-590x1010.png) |

- 三张整窗截图均为 CUA `getScreenshot()` 从已登录 Edge 窗口直接取得，原始 2560×1392；裁切只是取右侧 `x=1970,y=100,590×1010`，未改字、未合成。完整画面同时包含本机 URL、DSH 会话与右侧 `omd HUD` 标签，证明不是 preview mirror。
- 原始截图 SHA-256：focused `662187ecff16fbb3a4c71220a8e770245d5b115ef0012761283c9b3be5281ef9`；full `ff00a1272c503d1e17b57e1ba6277a636efbd0b89498bf905b035d18d40556c0`；minimal `cfb03fc20d647dde4a87a8f2bbc9a31af66fe630a78761507d2c80763f6bc040`。
- 裁切 SHA-256：focused `f5d7d9473005071ca08d9709fe96dd82e735bc7eb1d6688bef928029b2fbc592`；full `29903d90ae8bfb6928be8919dee8d9bd51b33926931f4b9992772f136206c5bc`；minimal `16eec7069ec243344484803ec57b570a3811d47916f0b2f45f43169e8cd4e9d1`。

![默认聚焦 HUD（真实 Web UI）](assets/2026-12-30-adr0005-live-web/focused-hud-590x1010.png)

![完整 HUD（真实 Web UI，工具调用与维护诊断）](assets/2026-12-30-adr0005-live-web/full-hud-590x1010.png)

![精简 HUD（真实 Web UI，设置卡展开）](assets/2026-12-30-adr0005-live-web/minimal-hud-590x1010.png)

## 3. 对照 ADR-0005 §4

- **§4.1 / §4.2**：默认 focused 空态与三档面板的实拍均符合；七类通用宿主仪表没有在真实 HUD 出现。
- **§4.3**：运行宿主 MCP 实调的五要素与既有契约一致；Phase 1 的 61 files / 616 tests 继续覆盖 wire 不变。
- **§4.4**：真实私有路由返回 200 并可读，`hudRoute:false` 开关、loopback/no-store 守卫未改动；其行为由 `lib/hud-route.js` 与现有路由测试钉住（本轮没有为 UI 验收去关停开关）。
- **§4.5**：minimal / focused / full 三档均在真实 UI 实测；中文文案实拍。英文文案、浅/深色与 320/380/480 宽度仍由六套 preview mirror + `hud-audit` 198/198 与单测覆盖，未在本轮真宿主逐语言/宽度切换。
- **§4.6**：`npm test`（文档更新后复跑）与语法门、独立 Critic 两轮代码复核（EV-56）、真实 Web UI 截图（本记录）均已具备。
- **§4.7**：`lib/projection/*`、`omdActivity` 的退场与 client 减少 36.1% 已由实施报告/测试/复核确认。本轮真实 HUD 正常加载，无错误态；因未冷重启，没有新增启动日志审计样本。

## 4. 边界与未覆盖

- **空态实机**：本次真实宿主处于 idle，没有为验收启动 autopilot/team 等模式，也不写入状态/干预；活动态的主模式、PRD 进度、编队交接、omd 干预「需要你」（含 F2 的新口径 tooltip）由 preview mirror、源码断言与 Critic 复核覆盖，未在本次真宿主中触发。
- **语言/主题/宽度**：本轮真宿主为中文深色，单机 Windows/Edge；不由本记录单独证明英文、浅色或极窄宽度——这些保持在 preview/audit/测试证据层。
- **热加载而非冷重启**：用户批准的「甲」包含重启权限；实际在 `dsh plugin add` 后 DSH 即热加载了 omd，为避免打断当前会话且已达到真实 UI 验收目的，未再强杀 PID 18868。link 已写入 profile 依赖与 `node_modules`，下次正常启动仍会加载。
- 没有改 DSH 版本、没有 npm publish、没有把任何无关的第三方插件作为本功能依赖。
