// lib/index.js
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Config } from './config.js'
import { probeCapabilities, _resetCache } from './probe.js'
import { registerStateTools } from './state-tools.js'
import { renderProtocol } from './protocol.js'
import { renderRuntimeSnapshot, readActiveModesFromTable, renderWebLaneLine } from './runtime.js'
import { loadAssets, registerAssets } from './skills.js'
import { registerCommands } from './commands.js'
import { registerMemoryTools } from './memory.js'
import { registerDelegateTool } from './delegate.js'
import { registerKeywordHook } from './hook.js'
import { registerLeafGuard } from './leaf-guard.js'
import { registerHudRoute, buildHudContext } from './hud-route.js'
import { registerActivityProjection, SETTLE_TIMEOUT_MS } from './projection/register.js'
import { registerContextAuditTool } from './context-audit.js'
import { registerLookoutTool, scanLookout } from './lookout.js'
import { registerInterventions } from './intervene.js'
import { registerDefend } from './defend.js'

export const name = 'oh-my-dsh'
// 双清单语义（M1.1 修复）：
// - CORE_SERVICES：缺失即抛错（规格 §6.1 例外条款——没有它们插件根本无法工作）
// - inject 全量 = CORE_SERVICES + storage：storage 必须进 inject（cordis 对未 inject
//   服务的访问抛错——B1 教训；dsh-base 的 cordis.patch.yml 挂载了 dsh-storage 三件套，
//   任何 base profile 都保证它存在）。storage 缺失仍走降级不抛错（防御非 base profile）。
const CORE_SERVICES = ['tools', 'skills', 'systemPrompt', 'commands']
// M3 c1：subagents 进 inject（设计规格 §7-5：omd_delegate 用宿主 dsh-subagent 服务 spawn
// 指定 model）——cordis 对未 inject 服务的访问抛错（B1 教训）；dsh-base 每个模板都挂
// subagent 缝，缺席时 setup 内 tryGet 降级记 probeReport.delegate=unavailable。
export const inject = [...CORE_SERVICES, 'storage', 'subagents']
export { Config }

const DEFAULT_ASSETS = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets')

/** 0.9.0：hook/lookout 用的状态聚合安全读——域表缺席/读失败一律 null（lookout 据此跳过 state 扫描，不阻断）。 */
async function readStatusSafe({ table, cwd }) {
  if (!table || typeof cwd !== 'string' || !cwd) return null
  try {
    const { makeStateTools } = await import('./state/tools/state.mjs')
    return await makeStateTools({ table }).getStatus({ cwd })
  } catch { return null }
}

// §7-2 核验：dsh-system-prompt 的 section()/context() 都强制 Number.isFinite(order)；
// context 的集中档位 CONTEXT_ORDERS 用到 120（SUBAGENT_DELEGATION），omd 顺延。
const PROTOCOL_SECTION_ORDER = 100
const RUNTIME_CONTEXT_ORDER = 130

/**
 * cordis 插件入口。配置变更时宿主经 Fiber.update() → restart() 重放本函数，
 * 所有注册（section/context/skill/command/tool/domain close）随 scope dispose 自动回收。
 *
 * cordis 契约：apply 的返回值只能是 dispose 函数或 null/undefined，
 * 返回普通对象会被 safeCollect 判为 Invalid effect（cordis _execute）。
 * 因此 cordis 入口不返回值；需要 probeReport 的测试改用 setup()。
 * @param opts.assetsRoot 测试注入资产目录；默认包内 assets/
 * @param opts.defineTool 测试注入；默认动态 import('@deepseek-ai/dsh-tools')
 */
export async function apply(ctx, config, opts = {}) {
  await setup(ctx, config, opts)
}

/** apply 的实现本体，返回 { probeReport } 供测试断言降级矩阵；cordis 宿主请走 apply。 */
export async function setup(ctx, config, opts = {}) {
  // M3：cordis 配置重放 = dispose + 重跑 apply，probe 模块级缓存必须随之重置，否则陈旧
  _resetCache()
  // 核心服务缺失 → 启动即报错（规格 §6.1 例外条款）；storage 不在此列（缺失走降级）
  for (const svc of CORE_SERVICES)
    if (!ctx[svc]) throw new Error(`oh-my-dsh: 核心服务 ${svc} 缺失，插件无法工作（请升级 dsh 宿主）`)

  const probeReport = await probeCapabilities(ctx)
  const assets = await loadAssets({ assetsRoot: opts.assetsRoot ?? DEFAULT_ASSETS, language: config.language })
  registerAssets(ctx, assets)
  // 2026-10-26 审查 S4：资产零加载/目录不可读不再静默（原 skills.js catch{} 吞掉后
  // 零 skill 无任何信号）——loadAssets 归集 errors，此处落 probe 行供动态降级公告。
  probeReport.skills = assets.errors?.length
    ? { status: 'failure', detail: assets.errors.join('；') }
    : { status: 'ok' }

  // text 函数必须同步求值（§7-2 核验：assemble() 同步调用 text(context)，不 await）——
  // renderProtocol / renderRuntimeSnapshot 都是同步纯函数，符合契约。
  ctx.systemPrompt.section({
    name: 'oh-my-dsh:protocol',
    order: PROTOCOL_SECTION_ORDER,
    text: () => renderProtocol({ config }),
  })

  // 二期②：mode-state 域句柄（storageDomain）。context 的 text 闭包捕获本变量——
  // stateTools 注册在 context 之后，text() 每次 assemble 才解引用（届时已赋值）。
  let stateTable = null
  // 动态 context：active-mode 快照。MVP 经协议指引模型用 state_get_status 自查；
  // 此处渲染 probe 降级公告。过滤规则：stateTools 只在 failure 时公告
  // （mounted/unavailable 不公告）。2026-10-26 审查：M3 hooks 桥残件的过滤规则已随探测行一并移除。
  // v0.4 补充：skipped 默认不公告——但仅限「配置性关闭/无宿主面」的新探测行
  // （teamHeartbeat=0 关闭、hudRoute CLI 无 webServer、codeIntel.astGrep=false）；
  // memoryTools 的 skipped（storage 不可用）是真降级，照常公告（评审修复#13：
  // 初版全局过滤 skipped 曾把它静默吞掉）。
  // hud-cockpit P3.2：activityProjection 同理——会话投影注册表缺席只影响 HUD 活动时间线，模型用不上，不公告。
  // S4：contextAudit/lookout 的 skipped 是**配置性关闭**（tools.diagnostics=false），不是降级——同 codeIntel 口径不公告。
  const SKIP_IS_OK = new Set(['hudRoute', 'codeIntel', 'activityProjection', 'contextAudit', 'lookout'])
  ctx.systemPrompt.context({
    name: 'oh-my-dsh:runtime',
    order: RUNTIME_CONTEXT_ORDER,
    // S5（2026-10-26 第二轮）：active 不再是死代码——锚=assemble context 的
    // agent.session.header.cwd（会话工作区），经域表同步读（内存权威态）；锚缺失回落 []（仅降级公告）。
    text: (assembleContext) => {
      // S6：web 通道公告——注册面取 probeReport.webLane.available（registry 级），
      // per-agent readiness 经 ctx.tools.get(name, agent) 补齐（addWhenRouteReady 按路由 set(agent, …)）。
      const agent = assembleContext?.agent
      const registered = probeReport.webLane?.available ?? []
      const visible = {}
      for (const n of ['web_search', 'web_fetch', 'read_page', 'x_search']) {
        if (!registered.includes(n)) continue
        try { visible[n] = ctx.tools?.get?.(n, agent) !== undefined } catch { visible[n] = undefined }
      }
      return renderRuntimeSnapshot({
        active: readActiveModesFromTable(stateTable, assembleContext?.agent?.session?.header?.cwd ?? ''),
        degraded: Object.entries(probeReport)
          .filter(([k, v]) => v.status !== 'ok'
            && !(v.status === 'skipped' && SKIP_IS_OK.has(k))
            && (k !== 'stateTools' || v.status === 'failure'))
          .map(([k]) => k),
        webLaneLine: renderWebLaneLine({ registered, visible }),
      })
    },
  })

  // H1：registerCommands 内动态 import('@deepseek-ai/dsh-llm')；包缺席/注册失败降级不阻断插件
  try {
    await registerCommands(ctx, undefined, { probeReport })
    probeReport.commands = { status: 'ok' }
  } catch (e) {
    probeReport.commands = { status: 'failure', detail: String(e?.message ?? e) }
    ctx.logger?.warn?.(`oh-my-dsh: 命令注册失败（/omd-doctor /omd-cancel 不可用）: ${e?.message ?? e}`)
  }

  // 一期 dsh-native：状态面工具进程内直注册（28 个）；二期②：state×5+hud×2 走 storageDomain
  // 域（env.table 注入），storage 缺席时这两模块降级、其余照常。注册失败降级不阻断插件。
  let hookStateTable = null
  let lspAvailable = false
  let lspSkipReason = null // 'seam-absent' | 'config-disabled' | null（已注册）
  let stateToolsSkipped = []
  try {
    const defineTool = opts.defineTool ?? (await import('@deepseek-ai/dsh-tools')).defineTool
    const stateTools = await registerStateTools(ctx, defineTool, { config })
    probeReport.stateTools = stateTools.status === 'ok'
      ? { status: 'ok', tools: stateTools.count, ...(stateTools.detail ? { detail: stateTools.detail } : {}) } // 默认关闭的工具族如实公告（不是降级）
      : { status: stateTools.status, tools: stateTools.count, detail: stateTools.detail }
    hookStateTable = stateTools.table
    lspAvailable = stateTools.lspAvailable === true
    lspSkipReason = stateTools.lspSkipReason ?? null
    stateToolsSkipped = Array.isArray(stateTools.skipped) ? stateTools.skipped : []
  } catch (e) {
    probeReport.stateTools = { status: 'failure', detail: String(e?.message ?? e) }
    ctx.logger?.warn?.(`oh-my-dsh: 状态工具进程内注册失败（state/notepad/prd/handoff/trace/hud/events/codeintel 全部不可用；协议层降级为文件直读兜底）: ${e?.message ?? e}`)
  }

  // 消费 probe 结论而非存在性门控（§6.1：storage failure/unavailable 时降级，不注册记忆工具）
  if (probeReport.storage?.status === 'ok') {
    // B2：dsh-tools 动态 import 或注册过程失败 → 降级，不阻断插件加载
    try {
      const defineTool = opts.defineTool ?? (await import('@deepseek-ai/dsh-tools')).defineTool
      // H1：registerMemoryTools 内动态 import('@deepseek-ai/dsh-storage-domain')；
      // 内部经 ctx.effect 注册 domain close（插件重放/卸载时释放存储句柄）
      await registerMemoryTools(ctx, defineTool)
      probeReport.memoryTools = { status: 'ok' }
    } catch (e) {
      probeReport.memoryTools = { status: 'failure', detail: String(e?.message ?? e) }
      ctx.logger?.warn?.(`oh-my-dsh: 记忆工具注册失败（omd_memory_* 不可用）: ${e?.message ?? e}`)
    }
  } else {
    probeReport.memoryTools = { status: 'skipped', detail: 'storage 不可用' }
  }

  // M3 c1：omd_delegate 硬路由工具——ctx.subagents spawn 缝在場才注册（缺席降级记 probe，
  // 不阻断插件；注册失败同样降级，软路由照常）
  let subagents
  try { subagents = ctx.subagents } catch { /* cordis：未 inject 的服务属性访问抛错=缺席 */ }
  if (subagents) {
    try {
      const defineTool = opts.defineTool ?? (await import('@deepseek-ai/dsh-tools')).defineTool
      await registerDelegateTool(ctx, defineTool, { config, roles: assets.roles })
      probeReport.delegate = { status: 'ok' }
    } catch (e) {
      probeReport.delegate = { status: 'failure', detail: String(e?.message ?? e) }
      ctx.logger?.warn?.(`oh-my-dsh: omd_delegate 注册失败（硬路由不可用，软路由照常）: ${e?.message ?? e}`)
    }
  } else {
    probeReport.delegate = { status: 'unavailable', detail: '宿主未挂载 subagent 缝（ctx.subagents 缺席）' }
  }

  // M3 c2（T4②-B 裁决）：关键词 hook——原生 cordis 插件消费宿主 agent/pre-step 拦截点
  // （dsh-hooks-claude-code 同款消费面，S2 F2 勘明；桥为 CC 兼容回退，本实现零依赖桥包）。
  // 确定性关键词检测（lib/keywords.js 单一来源，零 LLM）→ 命中写模式状态 + 注入激活指引；
  // 未命中零成本直通。注册失败降级记 probeReport.keywordHook，不阻断插件（关键词路由退回
  // 模型层协议执行——协议段路由表仍在）。
  // 0.9.0：opts.lookout 注入——autopilot/ralph 命中时顺带飞行前扫描（brief+workspace+state），摘要随激活块注入。
  try {
    await registerKeywordHook(ctx, {
      config, stateTable: hookStateTable,
      lookout: async ({ brief, cwd }) => scanLookout({
        brief, cwd,
        stateStatus: hookStateTable ? await readStatusSafe({ table: hookStateTable, cwd }) : null,
      }),
    })
    probeReport.keywordHook = { status: 'ok' }
  } catch (e) {
    probeReport.keywordHook = { status: 'failure', detail: String(e?.message ?? e) }
    ctx.logger?.warn?.(`oh-my-dsh: 关键词 hook 注册失败（路由退回模型层协议执行）: ${e?.message ?? e}`)
  }

  // 0.9.0 四新能力（各自独立降级，任一失败不阻断其余与插件本体）：
  // S4（2026-12-17）：诊断族 5 个工具默认不注册（tools.diagnostics=false）——全量语料 3,198 会话实测合计
  // 12 次调用（0.0028%），却占常驻 schema。**只撤工具面**：defend 三缝与 interventions 事件订阅照常注册
  // （经 registerTools 开关），故安全门行为与 HUD 干预信号零变化。
  const diagnosticsOn = config.tools?.diagnostics === true
  // (a) 上下文审计——只读，依赖 ctx.tools/ctx.systemPrompt（核心服务恒在）
  if (!diagnosticsOn) {
    probeReport.contextAudit = { status: 'skipped', detail: 'tools.diagnostics=false（Config 可开）' }
  } else {
    try {
      registerContextAuditTool(ctx, opts.defineTool ?? (await import('@deepseek-ai/dsh-tools')).defineTool, { assets, config })
      probeReport.contextAudit = { status: 'ok' }
    } catch (e) {
      probeReport.contextAudit = { status: 'failure', detail: String(e?.message ?? e) }
      ctx.logger?.warn?.(`oh-my-dsh: 上下文审计工具注册失败（omd_context_audit 不可用）: ${e?.message ?? e}`)
    }
  }
  // (b) 飞行前扫描——工具面；hook 侧注入已在上面完成（不受本开关影响）
  if (!diagnosticsOn) {
    probeReport.lookout = { status: 'skipped', detail: 'tools.diagnostics=false（Config 可开）' }
  } else {
    try {
      registerLookoutTool(ctx, opts.defineTool ?? (await import('@deepseek-ai/dsh-tools')).defineTool, {
        stateReader: async ({ cwd }) => readStatusSafe({ table: hookStateTable, cwd }),
      })
      probeReport.lookout = { status: 'ok' }
    } catch (e) {
      probeReport.lookout = { status: 'failure', detail: String(e?.message ?? e) }
      ctx.logger?.warn?.(`oh-my-dsh: 飞行前扫描工具注册失败（omd_lookout 不可用）: ${e?.message ?? e}`)
    }
  }
  // (c) 干页面——事件订阅 + omd_interventions；句柄供 HUD 路由取数（订阅恒注册，仅工具面受开关）
  let interventionsHandle = null
  try {
    interventionsHandle = registerInterventions(ctx, opts.defineTool ?? (await import('@deepseek-ai/dsh-tools')).defineTool, { config, registerTools: diagnosticsOn })
    probeReport.interventions = { status: 'ok', ...(diagnosticsOn ? {} : { detail: '工具面已关（tools.diagnostics=false）；事件订阅与 HUD 取数照常' }) }
  } catch (e) {
    probeReport.interventions = { status: 'failure', detail: String(e?.message ?? e) }
    ctx.logger?.warn?.(`oh-my-dsh: 干预面注册失败（omd_interventions 不可用）: ${e?.message ?? e}`)
  }
  // (d) 安全门——三缝监听 + omd_defend_report/scan；默认 monitor 零行为变化（三缝恒注册，仅工具面受开关）
  let defendHandle = null
  try {
    defendHandle = registerDefend(ctx, opts.defineTool ?? (await import('@deepseek-ai/dsh-tools')).defineTool, { config, logger: ctx.logger, registerTools: diagnosticsOn })
    probeReport.defend = { status: 'ok', detail: `mode=${defendHandle.mode}${diagnosticsOn ? '' : '；工具面已关（tools.diagnostics=false），三缝照常'}` }
  } catch (e) {
    probeReport.defend = { status: 'failure', detail: String(e?.message ?? e) }
    ctx.logger?.warn?.(`oh-my-dsh: 安全门注册失败（omd_defend_* 不可用）: ${e?.message ?? e}`)
  }

  // 二期 dsh-native：机械 leaf-guard——leaf 作用域（session.header.delegationDepth>0）经
  // agent.ctx.tools.restrict({deny}) 隐藏编排控制平面工具（omd_delegate/team 领队面）。
  // 协议文字守卫退居第二防线；注册失败降级不阻断插件。
  try {
    await registerLeafGuard(ctx, {})
    probeReport.leafGuard = { status: 'ok' }
  } catch (e) {
    probeReport.leafGuard = { status: 'failure', detail: String(e?.message ?? e) }
    ctx.logger?.warn?.(`oh-my-dsh: leaf-guard 注册失败（leaf 隔离退回协议文字守卫）: ${e?.message ?? e}`)
  }

  let hudContext
  try { hudContext = buildHudContext({ assets, protocolText: renderProtocol({ config }) }) }
  catch (e) {
    hudContext = undefined // 面缺席不阻断面板；但不静默——落日志（与仓内「不静默吞错」口径一致）
    ctx.logger?.warn?.(`oh-my-dsh: HUD 上下文面缺席（协议段/目录统计计算失败）: ${e?.message ?? e}`)
  }
  // v0.4 P2-D：HUD client half 数据面——web 宿主上注册 /oh-my-dsh/hud.json（CLI 会话降级 skipped）
  // 0.9.0：interventionsOf 注入——HUD detail.interventions 携带干预信号（干页面缺席则空）
  try {
    const hr = registerHudRoute(ctx, {
      config, stateTable: hookStateTable,
      interventionsOf: interventionsHandle
        ? async (cwd) => interventionsHandle.forHudByCwd(cwd).interventions
        : undefined,
      // N2（上游 #5185）：HUD 全程计数——按会话优先、按工作区聚合兜底
      countsOf: interventionsHandle ? (sessionId, cwd) => interventionsHandle.countsOf(sessionId, cwd) : undefined,
      // hud-cockpit P3.4：队员名单（运行状态/时长）——「谁在干活」卡逐个列出
      teammatesOf: interventionsHandle ? (sessionId, cwd) => interventionsHandle.teammatesOf(sessionId, cwd) : undefined,
      // 2026-12-10（用户 D5-A）：HUD「上下文」固定负载——协议段字符数与注入同源（renderProtocol({config})，注册期求值），
      // 技能目录分层统计与 omd_context_audit 同源（tierStats）。只读静态面；任一环节抛错则整面缺席（面板照常）。
      context: hudContext,
    })
    probeReport.hudRoute = { status: hr.enabled ? 'ok' : 'skipped', detail: hr.detail }
  } catch (e) {
    probeReport.hudRoute = { status: 'failure', detail: String(e?.message ?? e) }
    ctx.logger?.warn?.(`oh-my-dsh: HUD 路由注册失败（client half 无数据面；omd_hud_render 仍可用）: ${e?.message ?? e}`)
  }

  // hud-cockpit P3.2（2026-12-12）：omd 自有会话投影 omdActivity——HUD「活动时间线」的数据源。
  // 可选缝：注册表缺席的组合里不注册、不阻断、不公告（纯界面能力）；注册失败如实记 failure（公告）。
  try {
    const ap = registerActivityProjection(ctx)
    if (ap.status !== 'ok') probeReport.activityProjection = { status: 'skipped', detail: ap.detail }
    else {
      // 注册是异步的：等到落定再记行。此前同步记 ok——注册表异步拒绝时 probe 仍写 ok，且拒绝无人处理，
      // 宿主的 fail-loud 会把未处理拒绝当成致命加载失败并退出进程（独立评审 2026-12-14 HIGH）。
      const r = await ap.settle(SETTLE_TIMEOUT_MS)
      if (r.status === 'ok') probeReport.activityProjection = { status: 'ok' }
      else {
        probeReport.activityProjection = { status: 'failure', detail: r.detail }
        ctx.logger?.warn?.(`oh-my-dsh: omdActivity 投影注册失败（HUD 活动时间线无数据）: ${r.detail}`)
      }
    }
  } catch (e) {
    probeReport.activityProjection = { status: 'failure', detail: String(e?.message ?? e) }
    ctx.logger?.warn?.(`oh-my-dsh: omdActivity 投影注册失败（HUD 活动时间线无数据）: ${e?.message ?? e}`)
  }

  // v0.4 P2-E：codeIntel 探测——@ast-grep/napi 原生依赖可用性（LSP 0.9.0 起走宿主 ctx.lsp 缝，
  // 由 stateTools 注册期 feature-detect 回传 lspAvailable；napi 缺席只影响 ast_grep_*，工具层显式报错不静默降级）。
  // 0.9.1 兼容加固：缝缺席时 omd_lsp_query 不注册（stateTools.skipped），detail 如实说明——dsh 0.2.2-rc.5
  // 未随宿主分发 dsh-lsp（不再指引安装一个本宿主线不存在的包）。
  // lsp 未注册的原因三态（如实）：配置禁用 / 宿主无缝 / 状态工具整体注册失败
  const lspNote = lspAvailable ? null
    : lspSkipReason === 'config-disabled' ? 'omd_lsp_query 未注册（codeIntel.lsp=false 配置禁用）'
    : stateToolsSkipped.includes('omd_lsp_query') ? '宿主未提供 ctx.lsp 缝（dsh 0.2.2-rc.5 未随宿主分发 dsh-lsp）——omd_lsp_query 未注册'
    : '状态工具注册失败——omd_lsp_query 未注册（见 stateTools）'
  if (config.codeIntel?.astGrep === false && config.codeIntel?.lsp === false) {
    probeReport.codeIntel = { status: 'skipped', detail: 'codeIntel.astGrep=false 且 codeIntel.lsp=false（ast_grep_*/lsp_query 均已配置禁用）' }
  } else if (config.codeIntel?.astGrep === false) {
    probeReport.codeIntel = lspAvailable
      ? { status: 'ok', detail: 'astGrep=false（ast_grep_* 已配置禁用）；lsp_query 经宿主 ctx.lsp 缝可用' }
      : { status: 'skipped', detail: `astGrep=false（ast_grep_* 已配置禁用）；${lspNote}` }
  } else {
    try {
      await import('@ast-grep/napi')
      probeReport.codeIntel = lspAvailable
        ? { status: 'ok' }
        : { status: 'ok', detail: `ast_grep_* 可用；${lspNote}` }
    } catch (e) {
      probeReport.codeIntel = { status: 'unavailable', detail: `@ast-grep/napi 加载失败（ast_grep_* 显式报错）${lspNote ? `；${lspNote}` : ''}` }
    }
  }

  return { probeReport }
}
