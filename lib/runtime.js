/** 动态上下文渲染（规格 §4 静态/动态分层；OMX:RUNTIME overlay 对应物）。 */
import { stateCwdPrefix } from './state-domain.js'

/**
 * 活跃模式同步读面（二期②起经 storageDomain 域表：get/keys 同步内存权威态，text() 的
 * 同步契约不变）。锚=assemble 时 context.agent.session.header.cwd；表缺席/锚缺失回落 []
 * （只降级公告）。有界 ≤20 条（同旧文件扫描口径）。
 */
export function readActiveModesFromTable(table, cwd) {
  if (!table || typeof table.keys !== 'function') return [] // 域未接入（storage 缺席）→ 无活跃模式
  if (typeof cwd !== 'string' || !cwd) return [] // 锚缺失 → 拒绝相对路径回落宿主 cwd（HUD 同款病灶教训）
  try {
    const prefix = stateCwdPrefix(cwd)
    const out = []
    for (const kk of table.keys()) {
      if (!kk.startsWith(prefix) || out.length >= 20) continue
      const s = table.get(kk)
      if (s?.active === true && s?._meta?.mode) out.push(s)
    }
    out.sort((a, b) => String(b._meta.updatedAt ?? '').localeCompare(String(a._meta.updatedAt ?? '')))
    return out
  } catch { return [] } // 表异常 → 无活跃模式（坏记录不炸原则同款）
}

const STALE_MS = 2 * 3600_000

/**
 * @param active state_list_active 的结果（可能来自 MCP 工具或文件直读的降级）
 * @param degraded 当前降级的探测项名数组
 * @returns 注入系统提示词的文本；无活跃模式且无降级时返回空串
 */
/** S6：DSH web 通道四工具（宿主 dsh-tool-web 的 web_search/web_fetch + modsearch 的 read_page/x_search）。 */
export const WEB_LANE_TOOLS = Object.freeze(['web_search', 'web_fetch', 'read_page', 'x_search'])

/**
 * E2（2026-12-21）：按 **agent scope 现采**四个 web 工具的可用性。
 *
 * 为什么不再用 probeReport.webLane.available：probe 在插件加载期跑一次并无 scope 取值，而
 * 1) **PTC 会话**里 `ctx.tools.getAll()` 只返回程序入口 `run_code`（dsh-tools/src/index.ts:380
 *    「a PTC root only its program entry」；dsh-tool-registry-ptc/src/index.ts:103-109 的 get/getAll
 *    也只认 run_code）→ 会把实际能在程序里调用的 web_search/web_fetch 误报成缺席；
 * 2) 加载期时序上 dsh-tool-web 的按 agent 注册可能还没就绪。
 *
 * 返回：state 表 `{ [name]: 'usable' | 'notReady' | 'missing' }`；**不可判定时返回 null**
 * （无 agent / 宿主无 getAll / agent 选中的 root 是 PTC）——宁可不公告，也不谎报缺席。
 *
 * @param ctx 插件 ctx（用其 ctx.tools.get(name, agent) 与 ctx.tools.get(name)）
 * @param agent 当前模型步的 Agent（assembleContext.agent）
 */
export function collectWebLaneStates(ctx, agent) {
  if (!agent) return null
  const tools = ctx?.tools
  if (typeof tools?.get !== 'function' || typeof tools?.getAll !== 'function') return null
  let rootEntries
  try { rootEntries = tools.getAll(agent) } catch { return null }
  if (!Array.isArray(rootEntries)) return null
  // PTC root：getAll(agent) 只列 run_code 程序入口；程序绑定（含 web 工具）的可见性在宿主没有公开查询面
  // → 不可判定 → 返回 null（不公告）。
  if (rootEntries.some(t => t?.name === 'run_code')) return null
  const states = {}
  for (const n of WEB_LANE_TOOLS) {
    let now
    try { now = tools.get(n, agent) } catch { now = undefined }
    if (now !== undefined) { states[n] = 'usable'; continue }
    // 本 agent 不可见：区分「注册了但本路由未就绪」（dsh-tool-web 的 addWhenRouteReady 按 agent 隐藏）
    // 与「根本没注册」——无 scope 的 get(name) 看的是注册面（对 AgentToolRegistry 等价于 getAll()）。
    let ever
    try { ever = tools.get(n) } catch { ever = undefined }
    states[n] = ever !== undefined ? 'notReady' : 'missing'
  }
  return states
}

/**
 * S6 → E2 修订：由 collectWebLaneStates 的结果渲染公告行。四工具全部 usable 时返回空串（**零常驻增量**）。
 * @param states { [name]: 'usable' | 'notReady' | 'missing' }
 */
export function renderWebLaneLine({ states } = {}) {
  if (!states || typeof states !== 'object') return ''
  const usable = WEB_LANE_TOOLS.filter(n => states[n] === 'usable')
  const notReady = WEB_LANE_TOOLS.filter(n => states[n] === 'notReady')
  const missing = WEB_LANE_TOOLS.filter(n => states[n] === 'missing')
  if (missing.length === 0 && notReady.length === 0) return ''
  const parts = []
  if (usable.length) parts.push(`${usable.join('/')} 可用`)
  if (notReady.length) parts.push(`${notReady.join('/')} 已注册但本路由未就绪`)
  if (missing.length) parts.push(`${missing.join('/')} 缺席`)
  if (missing.includes('read_page') && usable.includes('web_fetch')) parts.push('read_page 缺席时用 web_fetch 取原文')
  return `- 外部检索：${parts.join('；')}`
}

export function renderRuntimeSnapshot({ active, degraded, webLaneLine }) {
  const hasActive = Array.isArray(active) && active.length > 0
  const hasDegraded = Array.isArray(degraded) && degraded.length > 0
  const lane = typeof webLaneLine === 'string' && webLaneLine.length > 0 ? webLaneLine : ''
  if (!hasActive && !hasDegraded && !lane) return ''
  const lines = ['## omd 运行时状态']
  for (const s of active ?? []) {
    const stale = Date.now() - Date.parse(s._meta.updatedAt) > STALE_MS
    const iter = s.iteration !== undefined ? `（轮次 ${s.iteration}/${s.max_iterations ?? '?'}）` : ''
    lines.push(`- 活跃模式：${s._meta.mode}${iter}${s.current_phase ? ` 阶段=${s.current_phase}` : ''}${stale ? ' ⚠️STALE（>2h 未更新，恢复时提示用户而非自动续跑）' : ''}`)
  }
  if (active?.length) lines.push('恢复指引：先 state_read 对应模式 state + 读 .omd/checkpoints/ 快照再继续。')
  for (const d of degraded ?? []) lines.push(`- ⚠️降级：${d} 不可用，按对应技能的降级规则执行；状态工具缺席时用普通文件工具读写 .omd/`)
  if (lane) lines.push(lane)
  return lines.join('\n')
}
