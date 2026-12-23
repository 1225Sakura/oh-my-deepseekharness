# 复用审计卡：dsh-context（2026-12-21；M 深审后修订）

- **结论**：`watch`（本机已装为事实；因发现**外联网络、缓存写入、余额查询与 worker eval**，不再作为 omd 默认推荐依赖；先做隐私/网络行为审查。此前“静态扫描未见网络/写入”的判断已纠正）。
- **Owner**：lead；**复审触发**：大版本发布、网络端点/凭据行为变化、omd HUD 改版、DSH 0.4 预发布。
- **范围（M2 加深）**：`npm pack dsh-context@0.96.0` 发布包（`lib/index.js` 压缩 228,569 字符，`lib/client.js` 1,097,320 字符）的静态上下文检索 + 包元数据/README；**不是**动态流量抓包或逐行完整源码审计。

## 身份与供应链

| 项 | 值 | 证据 |
|---|---|---|
| 包/版本 | `dsh-context@0.96.0` | 本机 `~/.dsh/profiles/web/node_modules/dsh-context/package.json`；EV-10 |
| 许可证 | Apache-2.0 | 包 `package.json` + `LICENSE` |
| 仓库/维护 | https://github.com/bowenliang123/dsh-context；5,685★；最近推送 2026-12-20 | GitHub API；EV-10 |
| npm 发布溯源 | `dist.attestations.provenance` 存在（SLSA provenance v1）；SHA-512 integrity 有值；unpacked 1.70 MB；构建注释 commit `fc0e65f`（2026-12-16） | `npm view` 与发布包头注释 |
| 运行时依赖 | 仅 `zod ^4.6.6`（peer 由宿主提供） | 包 `package.json` |
| 宿主兼容声明 | `engines.dsh` 含 `>=0.3.0-rc.2`；`dsh.compatibility` 列 `0.3.0-rc.2+` compatible；Node `^22.19.0 \|\| >=24.0.0` | 包 `package.json` |
| 本机状态 | 已装于 `web` profile（用户既有状态，本轮未安装/修改） | `~/.dsh/profiles/web/package.json` |

## M2 深审发现（来自发布包静态检索）

| 发现 | 具体行为/位置 | 评估 |
|---|---|---|
| **外联 HTTP 请求** | `lib/index.js` 出现多处 `fetch`：版本检查访问 `registry.npmjs.org/dsh-context/latest` 与 `registry.npmmirror.com/dsh-context/latest`；定价簿访问 `https://models.dev/api.json`；推荐数据访问 `https://cdn.jsdelivr.net/gh/bowenliang123/dsh-context@main/data/recoms.json`（及第二来源）；另有 provider 的 `/user/balance` 查询 | 不是离线插件；功能有透明度问题/隐私面（可能携带宿主凭据查余额，请求含 provider baseUrl/apiKey）；需确认配置能否关闭后再谈默认推荐 |
| **本地缓存写入** | 使用 `node:fs/promises` 的 `mkdir/writeFile/rename/rm`，路径由 `DSH_HOME` 推导到 `$DSH_HOME/storages/dsh-context/`（如 `price-book.v1.json`、`overview-cache.v3`、`recoms.v1.json`）；原子 tmp→rename | 写入限于插件缓存域（静态可见）；撤销/清理需删除该目录；不是只读插件 |
| **Worker + eval 启动** | `node:worker_threads` 的 `new Worker(codeString, { eval: true, workerData: { entry: new URL('./index.js', import.meta.url) }})`，worker 内 `import()` 同文件并调用 `startFoldWorkerChannel` | 未见把用户/会话文本拼进 `eval` 代码；但 `eval:true` 形式需在完整源码审计确认边界；属于本地分析 worker，不是脚本执行面 |
| **凭据/余额** | 出现 `process.env`（含 `DSH_HOME`）与用 `authorization: Bearer ...` 调 `/user/balance` 的代码路径 | 需要隐私/凭据审查：是否复用宿主 API key、请求发往哪里、失败/超时行为 |
| **内部客户端请求** | `lib/client.js` 用 `fetch` 请求相对路径 `/api/dsh-context/*`（detail/facts/fleet/balance/backfill 等） | 先看是插件自身宿主路由；与外部 HTTP 区分，但 UI 会触发这些路由 |

## 复用六门核对（修订）

| 门 | 状态 | 说明 |
|---|---|---|
| 1 缺口证据 | 通过 | omd 自建通用上下文仪表盘与其重叠；社区实现成熟。omd 只保留编排专属视图 |
| 2 来源/溯源 | 通过 | 包名、仓库、许可证、npm provenance、构建 commit 可追溯 |
| 3 权限/安全 | **未通过（待隐私/网络审查）** | 发现外联、缓存写入、余额查询与 worker eval；不满足“低风险默认依赖”。本机已装；要作为 omd 推荐/HUD 依赖，需先确认网络功能开关、凭据范围、缓存清理、源码逐行审阅与动态抓包 |
| 4 宿主兼容/验证 | **部分** | 声明覆盖 0.3.0-rc.2+；本机 rc.3 已加载。未在 rc.4 单独做真实 UI/数据验收 |
| 5 维护/退出 | 通过（当前），但有数据/网络影响 | 活跃；Apache-2.0 与 omd MIT 可并存；卸载后缓存目录可能留存（`storages/dsh-context`），需清理说明 |
| 6 记录/复审 | 完成 | 本卡 + registry REUSE-001/EV-10/EV-27 |

## 判断与下一步

- **不对 omd 的核心路径形成依赖**：不让 omd HUD/技能硬依赖 dsh-context。用户已安装的现状保留，但文档不再将其描述为“无网络/可默认信任”。
- 若用户希望继续使用：下一阶段单独做隐私配置审查（能否关闭版本/定价/推荐/余额请求、是否发送 API key、缓存保留策略）；在此之前不升级结论。
- 与 omd HUD 的关系按 [PROPOSAL-0002](../proposals/PROPOSAL-0002-hud-orchestration-overlay-boundary.md)：omd 只做编排覆盖层，不复制其上下文仪表盘；是否集成其数据由用户另行决定。
- **纠错声明**：此前审计卡写“未见 fetch/HTTP/写入 API、仅 existsSync/readFileSync”与发布包实际不符；原因是首轮只做了未覆盖压缩 bundle 的粗关键词扫描。本修订以发布包静态上下文检索为准。

## 2026-12-22 复核增补（EV-30 / EV-37）

- **上游版本变化**：npm `latest` 已升至 **`dsh-context@0.99.0`**（2026-12-22，Apache-2.0，SLSA provenance 有，unpacked `1.82 MB`，GitHub 5,702★，`client.inject` 含 6 项服务：`dsh-api-remotes`、`dsh-client-connection`、`dsh-client-locale`、`dsh-client-ui-conversation`、`dsh-client-ui-settings`、`dsh-client-ui-sidebar-right`）。以上基于元数据与 Web 检索，未重新对 `0.99.0` 执行 `npm pack` 逐行审计或动态抓包。
- **新增高危审查面（OWASP `ASI01` / `ASI06`）**：Web 检索核实插件内置 **全局 System Prompt Prefix / Suffix 注入配置**（留空即禁用，填写后会注入**所有 Agent 与 Subagent** 的系统提示词）以及 `balanceSource`（`account` / `api`）余额来源配置。
- **升级前必过闸**：维持 **`watch`**；在未完成 `0.99.0` 的网络/凭据开关、缓存保留策略与全局 System Prompt 注入面默认状态审查前，不建议升级为推荐/默认依赖。
