# omd 宿主兼容性说明（dsh 0.2.2 / 0.3.0 线）

> **2026-12-23 ADR-0005**：HUD 已收窄为 omd 编排覆盖层；不再读宿主会话投影 `useProjection`，`lib/projection/*`（`omdActivity`）已移除。下文提及投影放行门/`omdActivity` 的段落是 2026-12-17 历史预飞记录。

> 2026-12 兼容加固（对 DSH 0.2.2-rc.5；0.3.0-rc.3 于 2026-12-17 按同一纪律纳入，见 §1.2）。本文是「omd 对宿主承诺了什么、靠什么证明、宿主升级后怎么验」的权威页。
> 相关：`tests/compat/`（宿主真模块 oracle 测试）、`scripts/verify-host-turn.mjs`（真实轮次验证）、`tests/helpers/host-oracle.mjs`（宿主定位器）。
> 退役映射总表见 `docs/compat-retirement.md`。

## 1. 适配的宿主版本

| 项 | 值 | 依据 |
|---|---|---|
| `engines.dsh` | `>=0.2.2-rc.1 <0.3.0-0 \|\| >=0.3.0-rc.3 <0.4.0-0` | 宿主 `dsh-app-boot` 以 `semver.satisfies(v, range, { includePrerelease: true })` 判定；有 `engines.dsh` 时它独自决定，peer 范围被忽略。0.2.3 线于 2026-12-09 **先收窄到 `<0.2.3-0`、预飞行全绿后再放宽**（见 §1.1）；0.3.0 线于 2026-12-17 **预飞行全绿后以并集纳入**，下界逐字等于验证过的运行版本 `0.3.0-rc.3`（rc.1 / rc.2 / alpha 未验证，不纳入；见 §1.2） |
| 实测版本 | **0.2.2-rc.5**（历史）与 **0.3.0-rc.3**（2026-12-17，全局 npm；devDeps 同日精确钉死到同一版本——link 安装时 omd 的宿主包按真实路径解析到仓内副本，钉旧版就会与 0.3.0 宿主混用，独立评审发现） | `tests/package-peer-range.test.js` 对本机已安装宿主真实版本断言（宿主升级越界即红——2026-12-17 正是它先报的红） |
| Node | 宿主 0.3.0 线要求 `^24.22.3 \|\| >=26.13.1`；omd 包内 `engines.node` 仍声明 `>=22.19.0`，**实际组合以较严者为准** | 已装宿主 `package.json`；[0.3.0-rc.1 release notes](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.1) 写明最低要求调整；包 metadata 与宿主对齐待单独批准（见 docs/optimization/registry.md HOST-003） |
| 宿主 bundled | 0.2.2-rc.5：cosmokit 1.9.0 / schemastery 3.19.0 / cordis 4.1.0；0.3.0-rc.3：schemastery 3.20.1 / cordis 4.2.1 | peer `@deepseek-ai/schemastery ^3.18.2`；仓内 devDeps 与 0.3.0-rc.3 对齐：`@deepseek-ai/cordis 4.2.1`、`@deepseek-ai/schemastery ^3.20.1`、`@deepseek-ai/dsh-* 0.3.0-rc.3` |

**下限为什么是 0.2.2-rc.1**（0.9.1 从 `0.2.0-rc.1` 抬上来）：

1. team 协作协议与 `omd_delegate({ name })` 依赖宿主 **0.2.2 线的 subagent-names**（`startActivation({ name })` / `send_message({ agent })` / `list_agents` 按名）。低线上协议文案会让模型去用不存在的参数与寻址。
2. `dsh-subagent` 的 spawn API 在 0.2.0→0.2.1 无 deprecation 断裂（`start(provider, request)` → `startActivation(spec)`；`lib/delegate.js` 的 legacy 回退已于 2026-12-09 退役——engines 下限 ≥0.2.2-rc.1 保证 `startActivation` 在场），证明 0.2.2 之前的 rc 线插件 API 未冻结。
3. 如实原则：仓内全部真模块测试只对跑过的线声称——0.2.2-rc.5、0.2.3-alpha.4（预飞行）与 0.3.0-rc.3（2026-12-17 预飞行）。`0.2.2-alpha.x` 是 alpha 线，`>=0.2.2-rc.1` 自然排除；0.3.0 段的 `>=0.3.0-rc.3` 把未验证的 alpha / rc.1 / rc.2 挡在外面（宿主 `includePrerelease:true` 口径下 `^0.3.0-alpha.1` 会把它们一并放行——所以不用 caret 起算）。

**1.2 0.3.0 线：被拒载 → 修门 → 预飞行 → 再纳入（2026-12-17）**

维护者把宿主从 0.2.2-rc.5 升到 **0.3.0-rc.3**。升级后 omd **整包消失**：旧范围 `>=0.2.2-rc.1 <0.3.0-0` 对新宿主判 `incompatible-version`（stale declaration），且升级重写了 web profile 的 `package.json` 与锁文件，omd 的依赖与 bundle 条目一并被摘掉（`node_modules/@sakura12/oh-my-deepseekharness` 指向工作树的 junction 仍在）。按 `dsh-upgrade-plugin` 技能的流程定位、按本文同一纪律纳入：

1. **预飞行（oracle）**：`node scripts/preflight-host.mjs --version 0.3.0-rc.3 --dir %APPDATA%\npm --skip-install`——真模块判据 71 条，功能项全绿，红的全是「版本线钉子」及其级联（`tests/package-peer-range` 的范围常量、v4 准入前置的 `/^0\.2\./`、`delegate-contract` 的范围判定；`createUserMessage is not a function` 是前置失败后没赋值的级联，运行时 `dsh-llm` 仍命名导出它）。临时放开钉子后 oracle 全绿。
2. **预飞行（真实轮次）首跑 14 红**——全是门自身的债，不是 omd 的不兼容：三个脚本照抄源 profile 搭一次性 profile（源里已无 omd → 前提失效、omd 相关检查全线落空），且 profile 的默认路由已换成 `minimax-cn/MiniMax-M3` 而凭据兜底只认 `SAKURA_API_KEY`（`MISSING_CREDENTIAL`）。
3. **修门**（`scripts/lib/throwaway-profile.mjs`）：一次性 profile 不再依赖源 profile 的安装状态——`ensureOmdInTestProfile` 在源没装 omd 时补 `link:<工作树>` 与 bundle 条目，`linkOwnNodeModules` 自带 node_modules（源各顶层目录的 junction + 自己的条目；作用域包占用其 `@scope` 真目录，**绝不往源 @scope 的 junction 里建链接**）；默认路由的密钥不在环境里时，只在一次性 profile 的 patch 里切到有凭据的 provider，模型由 `readProviderModels` 从 patch 里读（写死的 `k3` 曾被 `UNKNOWN_MODEL` 打回，而报错回显曾让「有模型输出」恒绿——判据已收紧）；清理统一为「先摘 node_modules 子树里的链接 → 目录内不得残留重解析点 → 才递归删」。
4. **再纳入**：真实轮次三脚本在 0.3.0-rc.3 上 **ALL PASS**（带注入的真实轮次退出码 0、存档逐行过 v4 准入；autopilot 激活 → `/omd-cancel` 暂停目标 → `state_clear`；`omd_delegate` 派发、子代理返回 `DELEGATE-OK`、宿主 `subagent/catalog` 建子会话），放行门 `verify-projection-e2e` **ALL PASS**（面板读的 10 个官方投影键在位，`omdActivity` 可见），`npm test` 61 files / 573 tests，镜子尺子中英 × 三档 162/162（P4 收口加三个场景后 198/198）。范围以并集放宽，`tests/package-peer-range.test.js` 断言 0.3.0-rc.3 被纳入、alpha.1 / rc.1 / rc.2 被挡。

预飞行实测结论（omd **零产品代码改动**；改动只在验证脚本与范围声明）：

| 升级指南条目（0.2.2-rc.5 → 0.3.0-rc.3） | 实测 | omd 处置 |
|---|---|---|
| 工具执行器改根注册表 / `ToolExecutionInput.parent` 变对象（v0.2.3-alpha.2/3） | `ctx.tools.register` / `schemas()` / `restrict` 形状不变；omd 不读 `exec.parent` | 无改动（`host-seams` oracle + 真实轮次插件树无加载失败） |
| 会话状态迁出投影注册表、投影按事件驱动发布、停换单元报告（v0.2.3-alpha.4） | `ctx.sessionProjections.register({ key, stateSchema, stateVersion, init, apply, wire })` 契约不变；`summary:false` 单元照常只对客户端发布 | 无改动（放行门 `omdActivity` 可见） |
| 子代理提供方声明 continuable、agent 创建走 `ctx.agents`（v0.2.3-alpha.4） | omd 不是提供方；`ctx.subagents.startActivation` 在位 | 无改动（`delegate-contract` 真模块形状 + 派发真实轮次） |
| 客户端跑 React 19、`useTheme` / responsive / document 标准属性、组件工厂包（v0.2.3-alpha.2） | 面板只用 hook，槽位 `sidebar.right.pane.tab` 与 `sidebarRightTabs` 注册形状不变；标准属性由宿主注入（omd 不手工构造槽位 props）；主题令牌在新样式表下尺子 162/162 | 无改动；**真实浏览器里的行为级验证未做**（预飞行是 headless），记入 §8 |
| `dsh-session` 拆分、Session 数据包、`ctx.emit()` 聚合（v0.2.3-alpha.3/4） | omd 读的 `agent.session.header.*` 在位；监听器自身不抛错 | 无改动 |
| `dsh-lsp` | 0.3.0-rc.3 默认树里**仍然没有** | `omd_lsp_query` 门控保持（`codeIntel` probe 记 detail） |

**1.1 0.2.3 线：先收窄、预飞行、再纳入（2026-12-09）**

dsh v0.2.3-alpha.4（2026-11-18 后连发）的发布说明里有一组直接打到 omd 的变更：dsh-session 拆分并弃用 `Session.create`；Cordis 服务访问错误的生成方式与 `ctx.emit()` 聚合语义（监听器同步错误聚合成 `AggregateError`）；HMR 改为「仅从已求值模块读取插件」；React 模块加载可替换注入实现；新增 `dsh-session-persistence-sqlite`、`dsh-session-auto-resume`（实验性续跑）；`dsh-client-ui-slots` 从前端内联模块变成真包；推理档位扩到 `xhigh`、取消 Off。原范围 `<0.3.0-0` 会**放行** 0.2.3-alpha——与缺口 3 同类的「能过闸门但会坏」，所以：

1. **先收窄**到 `>=0.2.2-rc.1 <0.2.3-0`（未验证不放行）。实测这条闸门是真闸门：alpha 宿主对不满足 engines 的插件会整包跳过并在 stdout 明说——`dsh: skipping profile bundle "@sakura12/oh-my-deepseekharness": Error: Plugin … is incompatible with dsh 0.2.3-alpha.4: requirements {"engines.dsh":">=0.2.2-rc.1 <0.2.3-0"}`。
2. **预飞行**（`node scripts/preflight-host.mjs --version 0.2.3-alpha.4 --e2e`）：临时目录装 alpha（不碰全局与 profile）→ oracle 套件 65/65 → 临时放宽 `engines.dsh` 后三个真实轮次脚本全部 ALL CHECKS PASSED → 还原。
3. **再纳入**：范围放宽回 `<0.3.0-0`，`tests/package-peer-range.test.js` 断言 0.2.3-alpha.4 被纳入。

预飞行实测结论（omd **零产品代码改动**）：

| 变更点 | 实测 | omd 处置 |
|---|---|---|
| `dsh-client-ui-slots` 成包、React 注入可替换 | 前端 bundle 不再内联 slots；包自己的 `lib/client.js` 注册 id；`sidebar.right.pane.tab` 槽位名仍归 `dsh-client-ui-sidebar-right` | `dsh.client.inject` 与 `lib/client.js` 不变；契约测试改为形态无关（包注册 或 内联键，二者必有其一） |
| `dsh-lsp` / `dsh-lsp-stdio` 发到 npm | alpha **默认树里仍然没有**（发布了但没随宿主打包） | lsp 门控与「实况绊线」保持正确，README 文案不变 |
| `dsh-session-persistence-sqlite` | 默认存档仍是 `session.v4.jsonl(.zstd)`，sqlite 只是可选后端 | 三个验证脚本的存档校验逻辑不变 |
| dsh-session 拆分 / Cordis emit 聚合 | omd 读的 `agent.session.header.{id,cwd,delegationDepth,origin}`、`session.requestHeader()` 在位；监听器自身不抛错 | 无改动；真实轮次（注入落盘、命令追问、子代理派发）全绿 |
| `dsh-session-auto-resume`、HMR 机制 | 续跑插件不在默认组合；未做行为级验证 | 记入 §8 债务：纳入默认组合前需核 pre-step 扫描与 goal 需 disarmed 的语义 |

顺带看到的生态面（非 omd）：`dsh-file-mount@0.5.2` 因 peer 钉在 `^0.1.5-rc.1` 被 alpha 跳过；`better-sidebar` import `./surface` 失败——升级到 0.2.3 前这些第三方插件要先升。
**peerDependencies 如实标注**（`peerDependenciesMeta`）：

| peer | optional | 为什么 |
|---|---|---|
| `dsh-tools` / `dsh-skill` / `dsh-system-prompt` / `dsh-commands` | **false** | `lib/index.js` CORE_SERVICES：缺失即抛错，插件根本不工作 |
| `dsh-subagent` / `dsh-storage` | **false** | 在 `inject` 全量清单里（cordis 对未 inject 服务访问抛错；缺任一插件停在 pending 不激活） |
| `dsh-llm` | true | 动态 import（H1 纪律）+ try/catch：缺席时命令/关键词 hook 降级记 probe failure，插件本体照常 |
| `dsh-storage-domain` | true | 动态 import；缺席时 state/hud 工具面降级 |

> profile 的 pnpm 配置 `autoInstallPeers: false`，`dsh plugin add` 不会替你装 peer；宿主把 peer 名纳入其解析范围（`profileDependencyNames`），因此动态 `import('@deepseek-ai/dsh-llm')` 解析到宿主树里那份。

## 2. 会话消息 source kind 约定（session format v4）

宿主准入（`dsh-session-format-v3-to-v4/lib/index.js`）：`source` 必须是对象、`kind` 非空字符串、且 ≠ 字面量 `"plugin"`（v3 退役包装 `{ kind: 'plugin', plugin }`）。宿主对第三方生产者的命名约定是 `plugin:<name>`（better-sidebar `plugin:dsh-better-sidebar`、file-mount `plugin:file-mount`；宿主 `producerKind()` 把未知 v3 插件升格成 `plugin:<plugin>`）。

omd 写入会话流的生产者 kind（单一来源 `lib/sources.js`）：

| 常量 | kind | 写入点 |
|---|---|---|
| `HOOK_SOURCE` | `plugin:oh-my-dsh:keyword-hook` | `lib/hook.js` 关键词命中的激活块 / 行内指引块 |
| `COMMAND_SOURCE` | `plugin:oh-my-dsh:command-followup` | `lib/commands.js` 的 `/omd-doctor` 异常介入、`/omd-cancel` 取消协议追问 |
| `LEGACY_HOOK_SOURCE` | `oh-my-dsh:keyword-hook` | **只读识别**：≤0.9.1 写进历史存档的形态；`isOmdSource()` 仍认它，恢复/重扫惰性，不改写已落盘行 |

**为什么追问不能用 `kind: 'user'`**（0.9.1 前 `/omd-doctor` `/omd-cancel` 就是这么写的）：宿主把 `source.kind === 'user'` 当作「宿主鉴证的人类输入」——`dsh-tool-goal` 的 `requireDirectHuman` 要求本轮存在这样的 `user/message` 才放行 `create_goal` / `update_goal(edit|pause|resume)`。插件以 `'user'` 注入 = 伪造人类授权（宿主注释原话：non-human producers must supply their own source rather than inheriting this authority）。同时 keyword-hook 扫描面只认 `'user'`，追问文案若含触发词会自激预写——0.9.1 前只是靠文案恰好不含触发词。

连带调整：`/omd-cancel` 的 goal 暂停改由**命令层直接执行**（`pauseGoalDirectly`：软探测 `ctx.get('goals')` → `goals.pause(agent, { id, revision })`，与宿主 `/goal pause` 同款权威路径——invocation 本身就是人类的直接动作）；追问轮不再是人类轮次，所以文案不再指示模型调 goal 写工具（会被宿主拒绝）。

**两道门不对称（测试必须都测）**：`assertV4RowAdmission(row)`（写期行准入，`dsh-session-persistence-jsonl` worker 活写器同款）只拒 `{ kind: 'plugin' }` 对象——**裸字符串 source 能过它**；`restoreReleasedV4Artifact(artifact)`（恢复期准入）才对每个 `user/message` 跑完整 `source()`，裸字符串在这里才炸。wave-1 缺陷正是「写进去没事、恢复时炸」。`tests/compat/v4-admission.test.js` 两道门都喂，并把这条不对称做成负对照钉死。

## 3. 宿主 seam 清单

**服务端（cordis inject）**——`tests/compat/host-seams.test.js` 对已安装宿主树逐项断言：包存在、版本 = 宿主版本、源码以 `super(ctx, "<key>")` 注册该服务。

| 服务键 | 宿主包 | 硬/软 | omd 用途 |
|---|---|---|---|
| `tools` | `@deepseek-ai/dsh-tools` | 硬 | `ctx.tools.register(defineTool(...))` 38 个 `omd_*` 工具定义（默认注册 25 个——有 `ctx.lsp` 缝；无缝宿主 24：默认关闭 13 个——`omd_trace_*`×4、`omd_events_read`、`omd_notepad_prune`、diagnostics 族 5 个、`omd_ast_grep_*`×2；`omd_lsp_query` 另按 `ctx.lsp` 能力探测门控）；leaf-guard `tools.restrict` |
| `skills` | `@deepseek-ai/dsh-skill` | 硬 | 50 个技能目录注册 |
| `systemPrompt` | `@deepseek-ai/dsh-system-prompt` | 硬 | 协议 section(order 100) + 运行时 context(order 130) |
| `commands` | `@deepseek-ai/dsh-commands` | 硬 | `/omd` `/omd-doctor` `/omd-cancel` |
| `storage` | `@deepseek-ai/dsh-storage` | 硬（inject） | storageDomain 域表（mode-state / 记忆） |
| `subagents` | `@deepseek-ai/dsh-subagent` | 硬（inject） | `omd_delegate` 的 `startActivation` 派发——spec 是**扁平对象**（`SubagentActivationSpec extends Omit<SubagentStartRequest,'label'\|'signal'>`：`prompt/parent/agentOptions/maxDepth` 顶层；宿主首行读 `spec.parent.id`），`tests/compat/host-seams.test.js` 对已安装宿主源码+类型钉死 |
| `llm`（动态 import `dsh-llm`） | `@deepseek-ai/dsh-llm` | 软 | `createUserMessage`、`resolveCallConfig` 路由校验 |
| `storage-domain`（动态 import） | `@deepseek-ai/dsh-storage-domain` | 软 | `openStateDomain` |
| `webServer`（`ctx.get` 软探测） | `@deepseek-ai/dsh-host-webserver` | 可选 | HUD 数据路由 `/oh-my-dsh/hud.json`（CLI 会话 skipped） |
| `goals`（`ctx.get` 软探测） | `@deepseek-ai/dsh-goal` | 可选 | `/omd-cancel` 直接暂停 goal |
| `lsp` | `@deepseek-ai/dsh-lsp` | **0.2.2-rc.5 宿主树里不存在** | `omd_lsp_query` 只在缝在场时注册（见 §5） |

**客户端半边（web）**——`package.json` `dsh.client.inject` 点的模块 id 必须能被宿主客户端 loader（`dsh-client-modules`）解析，否则 omd 的客户端条目静默停在 pending、HUD 面板消失：

| 模块 id | 形态 | 提供 |
|---|---|---|
| `@deepseek-ai/dsh-client-ui-slots` | **web 前端 bundle 内联静态模块**（非 npm 包，npm 拉不到） | `slots` 服务（`slots.inject('sidebar.right.pane.tab')`） |
| `@deepseek-ai/dsh-client-ui-renderer` | 第一方包 `lib/client.js` | 渲染器 |
| `@deepseek-ai/dsh-client-ui-sidebar-right` | 第一方包 `lib/client.js` | `sidebarRightTabs` 服务 + `sidebar.right.pane.tab` 槽位 |

这三个 id 既不在 peers 也不在 devDeps（npm 不可解析），所以只能做**契约测试**：`tests/compat/host-seams.test.js` 断言每个 id 要么是第一方包以 `__ModuleLoader__.load({ id: ... })` 注册、要么是 `dsh-web-frontend/dist/assets/*.js` 里的 `"<id>":` 静态模块键。宿主改打包方式让 id 消失时，这里是唯一能提前变红的地方。

## 4. 已知退役 seam / 形态清单

| 退役项 | 宿主现状 | omd 处置 |
|---|---|---|
| `settingsScope` / `settingsService` | 0.2.2 宿主树零命中（seam 已删） | 零引用（`host-seams.test.js` 钉死）；对可选服务一律软探测 `ctx.get('x')` + try/catch，不硬 inject |
| `webRuntime` / `tools-discovery` | 同上 | 同上 |
| v3 source 包装 `{ kind: 'plugin', plugin }` | v4 两道门都拒（`format v4 message requires a producer-owned source kind`） | 从未写出；负对照钉死 |
| 裸字符串 source | 过写期行门、**恢复期被拒** | `omdSource()` 只产 `{ kind }` 对象；负对照钉死不对称 |
| `kind: 'user'` 的插件追问 | 宿主视为人类授权（`requireDirectHuman`） | 0.9.1 起 `COMMAND_SOURCE`；`/omd-cancel` goal 暂停改命令层直接执行 |
| `@deepseek-ai/dsh-mcp-client` peer | 仍存在，omd 零引用 | 0.9.0 退出 peer 清单 |
| `startActivation({ request: {…} })` 嵌套 spec | 宿主 spec 为扁平对象（`extends Omit<SubagentStartRequest,…>`） | 0.9.0 误读 → `omd_delegate` 在真宿主上 TypeError（`spec.parent.id`）；0.9.1 修为扁平 spec，stub 复刻宿主首行检查 + 宿主契约测试 |
| `patchReload: live` 热重载插件 JS | 实测不覆盖 `lib/*.js`（改 delegate.js 后在跑实例行为不变） | 改服务端代码需重启 `dsh web`；只有 cordis patch 层是 live |
| `omd_lsp_*` 进程管理 5 工具 / `codeIntel.lspServers` | — | 0.9.0 退役（见 `compat-retirement.md` D 节） |
| dsh 0.1.x / 0.2.0 / 0.2.1 线 | — | 0.9.1 退出 range（§1） |

## 5. LSP：按能力探测显式降级

宿主 0.2.2-rc.5 **未随宿主分发** `@deepseek-ai/dsh-lsp`（seam）与 `dsh-lsp-stdio`（stdio 提供方）——宿主树没有这两个包，`ctx.lsp` 缝不存在。0.9.1 起的处置：

- `registerStateTools` 按能力探测门控：缝缺席时 **不注册** `omd_lsp_query`（注册一个必然报错的工具只会污染 schema、诱导模型空耗一轮）；`skipped: ['omd_lsp_query']` 回传，`probeReport.codeIntel.detail` 如实说明原因（不再指引安装一个本宿主线不存在的包）。
- 定义仍留在 `collectSpecs` 的 28 项清单（文档计数契约不变）：**内置 38 个工具定义；默认注册 25 个（有 `ctx.lsp` 缝）/ 24 个（无缝宿主）**——默认关闭 13 个（`omd_trace_*`×4、`omd_events_read`、`omd_notepad_prune`、diagnostics 族 5 个、`omd_ast_grep_*`×2），`omd_lsp_query` 另按 `ctx.lsp` 能力探测门控；与 [README.md](../../README.md) 的默认数对齐（最小 mock 无 lsp/subagent 缝时测得 23）。
- 缝在场（宿主后续版本分发 dsh-lsp）时自动注册；`codeintel.mjs` 的 4 操作适配器（definition/references/implementation/hover）不变。
- `host-seams.test.js` 有一条**实况绊线**：断言宿主树没有 `dsh-lsp`——宿主分发后它变红，提醒更新降级文案与 README。

## 6. 升级宿主检查清单

按序执行；任何一步红都不要带着侥幸上线。

1. **预飞行新宿主线**（第 2 步抬钉、碰全局安装之前）：`node scripts/preflight-host.mjs --version <新版本> --e2e`——临时目录装该版本（不碰全局与 profile），oracle + 三个真实轮次给出红/绿清单；红了按清单适配，全绿才继续，并把版本线纳入 `engines.dsh`（先证明再纳入，见 §1.1）。宿主对 engines 不满足的插件会整包跳过，所以不预飞行就抬钉等于拿生产实例做实验。
2. **抬钉**：`package.json` devDependencies 里 `@deepseek-ai/dsh-*` 精确 pin 改成新宿主版本（`npm install --legacy-peer-deps`）；若新宿主是 0.3 线，同时评估 `engines.dsh` / peer 范围。
3. **`cd D:\omd && npm test`**：重点看 `tests/compat/*`（宿主真模块 oracle）——
   - `v4-admission`：宿主准入规则变了会红（退役形态/裸字符串的宿主原话也钉在里面）；
   - `host-seams`：seam 被删/改名（`super(ctx, key)` 不匹配）、`dsh.client.inject` 的 id 在前端 bundle 消失、`dsh-lsp` 开始分发——都会红；
   - `package-peer-range`：宿主真实版本越出 range 会红。
   宿主缺席的环境默认红；`OMD_HOST_ORACLE=skip` 可显式跳过，`DSH_HOST_ROOT` 可指定宿主目录。
4. **`node scripts/verify-host-turn.mjs`**：建一次性 `webtest` profile（web 的 patch 层 + node_modules junction，web-app→headless），用 vault 的 `SAKURA_API_KEY` 跑一次真实轮次，校验：无 `format v4 message requires a producer-owned source kind`、新存档每行过宿主行准入、含 `plugin:oh-my-dsh:keyword-hook` 注入、未写模式状态、pending 条目全部可解释、web profile 的 node_modules 完好。**收尾先 `cmd /c rmdir` 删 junction 再删目录**（脚本已内置）。
5. **`node ~/.dsh/cache/scan-all-archives.mjs`**：全量存档扫（v3 走真迁移、v4 走真准入），必须仍 **0 失败**。
6. **重启 `dsh web`**：旧实例占 3080 时新实例会 EADDRINUSE 致命退出——先 `taskkill` 旧 PID。**失败启动会吃掉 profile node_modules 里的 junction**：启动失败后查 `Get-Item node_modules\@deepseek-ai\{cosmokit,schemastery}).LinkType`（应为 Junction → 宿主树）并重跑 `~/.dsh/cache/fix-profile-junctions-2026-11-02.ps1`（2026-12-02 起对齐 scoped 名；每次 pnpm 插件操作后同理）。从控制台直接启动时 stdout 不落文件——验装看 `/omd-doctor`（能力矩阵里 `codeIntel` 行应说明 `omd_lsp_query 未注册`）或 probe 报告即可确认 omd 已激活且 `omd_lsp_query` 未被广告；`omd_context_audit` 属诊断族、**默认关**（`tools.diagnostics=false`，默认 24/25 不含它）。要用它看当前请求的 `tools.omdCount`（默认：无缝宿主上 = 24，有 `ctx.lsp` 缝 = 25；`tools.trace`/`tools.events` 开启时各 +4/+1）时，先在 omd Config 设 `tools.diagnostics: true` 并重启 `dsh web`。
7. **看启动 stdout**：`N entries did not activate` 的每条 pending 都要能解释（web 组合下不应有 web-only 以外的 pending）。
8. **看首页 HTML** `globalThis["__DSH_BOOT__"].entries[]`：每个插件的 `inject` 列表（宿主会剔除已删 seam）——omd 的客户端条目 inject 三个 id 都在。
9. **`dsh plugin --profile web list`**：omd 以 `link:D:/omd` 装在 web profile；`/omd-doctor` 验装（能力矩阵里 `codeIntel` 行应说明 `omd_lsp_query 未注册`）。

## 7. 验证入口

| 入口 | 作用 | 副作用 |
|---|---|---|
| `npm test` | 全量（含 `tests/compat/` 宿主 oracle） | 无 |
| `node scripts/preflight-host.mjs --version <v> [--e2e]` | **新宿主线的预飞行**：临时目录装该版本（不碰全局与 profile）→ oracle 套件 → `--e2e` 时临时放宽 `engines.dsh` 跑下面三个脚本 → 还原；退出码 0 才可把它纳入 engines 范围（2026-12-09 对 0.2.3-alpha.4 首跑：oracle 65/65、三脚本全绿） | 临时目录约 1.1 GB（可 `--skip-install` 复用）；`--e2e` 同下三项的消耗 |
| `node scripts/verify-host-turn.mjs` | 真实轮次 + 新存档准入（headless） | 新建并清理一次性 profile；`~/.dsh/sessions` 新增一个会话存档（只读校验，不删） |
| `node scripts/verify-cancel-e2e.mjs` | `/omd-cancel` 对真宿主 goals 服务的直接暂停路径（见下） | 新建并清理一次性 **web** 实例（`--port 0`，不碰 3080）；新增一个会话存档；消耗数轮模型 |
| `node scripts/verify-delegate-e2e.mjs` | `omd_delegate` 真派发：扁平 `startActivation` spec → 宿主 dsh-subagent 真起子代理并返回（2026-12-03 抓出 0.9.0 起 `omd_delegate` 完全不可用的那类检查） | 同上（默认 `--test-profile webtest3`）；消耗数轮模型 |
| `node ~/.dsh/cache/scan-all-archives.mjs` | 全量存档扫描（只读） | 无 |
| `pwsh scripts/install-local.ps1` | 打包装进 profile（**改服务端 JS 需重启 `dsh web`**——`patchReload: live` 只覆盖 cordis patch 层，不热重载 `lib/*.js`） | 覆盖 profile 内插件目录 |

### 7.1 `/omd-cancel` 的真宿主验证（`scripts/verify-cancel-e2e.mjs`）

`pauseGoalDirectly` 只被单测（假 goals 服务）覆盖不够——它调的是宿主 `goals.get/pause`，要对真服务跑一次。但 **headless 走不到 slash 命令**（`dsh-headless` 把任务文本直接 `agent.followup`，不经 `ctx.commands.execute`），所以脚本起一个一次性 web 实例（`dsh --profile <test> --no-open --port 0`；注意 `dsh web` 的 `web` 本身就是 profile 选择器，换 profile 不能写 `dsh web --profile x`），经 `/api` RPC 驱动：

1. `/?token=` 交换 303 + cookie；信封 `POST /api/<method> {type:'client-request', rpcId, method, payload:{args}}`，`args` 恒为具名对象；
2. `session/create {request:{cwd,sessionId}}` → `session/prompt {request:{requestId,sessionId,mode:'queue',content,clientTimeZone}}` 发 autopilot 提示（要求先 `create_goal` 且**不要停下等指令**——模型会在人类轮次里自己 `update_goal(pause)`）；
3. 就绪信号 = 宿主自己的 `/goal` 命令回显 `Status: active`（goal 工具经 `run_code`/PTC 派发时**不会**出现 `tool/call name=create_goal` 行，协议文案里又有 `create_goal` 字样——扫会话页做子串匹配是假信号）；
4. `commands/execute {agentId, line:'/omd-cancel', submittedAttachments:[]}` 一次 → 回显 `goal：已暂停（goal-…）` → `/goal` 复查 `Status: paused`；
5. 新存档每行过宿主行准入，含 `plugin:oh-my-dsh:keyword-hook` 与 `plugin:oh-my-dsh:command-followup`，`command/done` 回显已暂停，不含旧形态 kind；
6. 收尾：精确 `taskkill /PID <一次性实例> /T /F`，先 `rmdir` junction 再删目录。

2026-12-02 对 0.2.2-rc.5 实测：`Status: active | armed` → `已暂停` → `Status: paused | disarmed`，追问轮执行 `state_clear` 且未调 `update_goal`，`storages/oh_my_dsh.json` 不含该会话键。非 active 分支（`paused（无需暂停）`）也被真服务验到。

`scripts/verify-delegate-e2e.mjs` 用同一套脚手架验证 `omd_delegate`：提示模型直接调用该工具（不经 `run_code`），校验无 `Cannot read properties of undefined` / `UNAUTHORIZED`、子代理返回 `DELEGATE-OK`、`[routing] dispatch=` 回传、`subagent/catalog` 事件出现。`run_code`（PTC）派发路径同样可用（2026-12-09 实测：tier low、命名 `smoke-2`、`DELEGATE-OK`）——`exec.agent` 经 PTC 仍是 exact live agent，不构成宿主约束。三个脚本共用 `scripts/lib/throwaway-profile.mjs` 的一次性 profile 纪律（守卫先于一切文件系统改动、拒绝同名/同目录/穿越名/祖先目录，清理先删链接）。

`verify-delegate-e2e.mjs --effort <id>` 验证 `tierEffort`（只配档位、不配模型）：脚本只在**一次性 profile 的 patch 副本**里追加 omd 的 Config 覆盖（web profile 不碰）。2026-12-09 两条真宿主裁决：①合法 id（本部署 sakura 模型表为 `off/high/max`）→ 子会话描述符 `agentReasoningEffort` 生效、派发成功、日志行带 `effort=<id>`；②非法 id（`low`）→ 子代理首请求前即被宿主拒绝 `UNSUPPORTED_REASONING_EFFORT`（provider … model … does not support reasoning effort），零模型请求、不静默。

**profile patch 覆盖 omd Config 的条目 id 是 `oh-my-dsh`**（omd 自身 `cordis.patch.yml` 的 insert 条目），**不是包名**——写成 `id: "@sakura12/oh-my-deepseekharness"` 会被宿主静默跳过（`applyPatches` 只在启动告警里说 `patch: entry <id> not found`），表现为“配了没生效”。正确写法：`- id: oh-my-dsh` + `name: '@sakura12/oh-my-deepseekharness'` + `config: {…}`。

## 8. 仍然遗留的兼容性债务

- **客户端 `slots` 服务名无法静态钉死**：`@deepseek-ai/dsh-client-ui-slots` 是前端 bundle 内联的压缩模块，服务名在产物里不以字面量出现；契约测试只能钉「模块键存在 + `sidebar.right.pane.tab` 槽位名在 sidebar-right 包里」。真正端到端只有 GUI 里看 HUD 面板。
- 0.2.3-alpha 的 `dsh-session-auto-resume`（实验性续跑）与 HMR 新机制未做行为级验证——两者都不在默认组合；若日后进默认组合，需核 pre-step 对「已认领用户消息」的扫描与 goal 需人类轮次 resume 的语义（oracle 与三个真实轮次已全绿，见 §1.1）。
- **0.2.2-rc.1～rc.4 没有单独实测**：按线成员身份纳入 range；若某个 rc 缺 subagent-names 之类特性，只有 probe 矩阵会暴露。
- **`scan-all-archives.mjs` / `fix-profile-junctions-*.ps1` 仍在 `~/.dsh/cache`**，不在仓内（本仓收了 `scripts/verify-host-turn.mjs` 与 `scripts/verify-cancel-e2e.mjs` 两个真实轮次入口）。junction 脚本 2026-12-02 起对齐 scoped 名 `@deepseek-ai/{cosmokit,schemastery}`（profile 内 20 处 import 全是 scoped、裸名 0 处）。
- **历史存档里的旧 kind `oh-my-dsh:keyword-hook`** 只在 omd 自身的识别面兼容；宿主侧 v4 对任何非空非 `plugin` 的 kind 都准入，无需迁移。
- **React 19 客户端（2026-12-17 独立评审实测）**：中文路径在宿主真 React 19.3.1（无头 Chromium）下渲染与气泡都正常；英文路径曾整块空白（`localize` 手拼元素丢了 `$$typeof` → Minified error #31），已改为 `cloneElement` 并有单测。**真实浏览器里的英文面板仍未经人眼目检**——尺子量的是静态预览页，假 React 的元素形状与真 React 不同，这正是它当时看不见的原因。
- **0.3.0 的 chat 预设只保留网页工具**（升级指南 v0.3.0-rc.1/rc.2）：chat 预设的会话里 `omd_*` 工具会 `UNKNOWN_TOOL`，而 omd 的协议注入仍在宣传它们（关键词触发的指引、`/omd-doctor` 命令追问）。agent 预设的会话不受影响（三个真实轮次脚本与放行门都在 agent 预设下跑）。待决策：按会话预设裁剪注入，还是只在文案里声明「chat 预设下不可用」。
- **Computer Use 默认开启**（0.3.0）：与 omd 无接缝，仅记一笔。
- **0.3.0-rc.1 / rc.2 / alpha 没有单独实测**：按并集范围挡在外面；rc.3 没有升级指南目录，对照表以 rc.2 及之前的条目为准。
