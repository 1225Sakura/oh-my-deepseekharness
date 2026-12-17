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
/**
 * S6（2026-12-17）：DSH web 通道公告行。四工具全部在场且本路由就绪时返回空串（**零常驻增量**）。
 * @param registered probeReport.webLane.available —— 注册面在场（无 scope，registry 级）
 * @param visible   { [name]: boolean | undefined } —— agent scope 级可见性（ctx.tools.get(name, agent)）
 *                  false = 已注册但本路由未就绪（addWhenRouteReady 按路由 set(agent, …)）
 */
export function renderWebLaneLine({ registered = [], visible = {} } = {}) {
  const ALL = ['web_search', 'web_fetch', 'read_page', 'x_search']
  const reg = Array.isArray(registered) ? registered : []
  const missing = ALL.filter(n => !reg.includes(n))
  const notReady = ALL.filter(n => reg.includes(n) && visible?.[n] === false)
  if (missing.length === 0 && notReady.length === 0) return ''
  const usable = ALL.filter(n => reg.includes(n) && visible?.[n] !== false)
  const parts = []
  if (usable.length) parts.push(`${usable.join('/')} 可用`)
  if (notReady.length) parts.push(`${notReady.join('/')} 已注册但本路由未就绪`)
  if (missing.length) parts.push(`${missing.join('/')} 缺席`)
  if (missing.includes('read_page') && reg.includes('web_fetch')) parts.push('read_page 缺席时用 web_fetch 取原文')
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
