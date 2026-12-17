// lib/intervene.js
// 0.9.0 新能力：成本与干预面——进程内台账监听宿主事件，自动检测「该干预了」的信号（借鉴 OMC Intervention + dsh-budget）：
// - repeated-error：同一错误签名 ≥3 次（对齐协议 autopilot 规则「同错误 3 次提前停」）
// - tool-error-storm：60s 内 ≥5 次工具错误
// - stale-teammate：队员 running 超 team.staleAfterMs 无 end（只报告不杀）
// - context-pressure：经宿主 tokenMeter.contextPressure（缺席则省略）给出上下文压力
// 事件源（全部宿主原生 emit，零 LLM）：tools/result（isError）、agent/error、subagent/start|end、agent/status。
// 台账按 sessionId 隔离、进程内、插件卸载即消失（不做持久化——干预是实时信号，不是审计账本；审计在 events.jsonl）。
import { tryGet } from './tryget.js'

export const REPEATED_ERROR_THRESHOLD = 3
export const ERROR_STORM_WINDOW_MS = 60_000
export const ERROR_STORM_THRESHOLD = 5
export const DEFAULT_TEAM_STALE_MS = 300_000
/** S8（2026-12-17）：同一会话内同一 web_search query 出现 >= 2 次即记一条（全量日志实测 23 处会话内重复 query）。 */
export const DUPLICATE_WEB_QUERY_THRESHOLD = 2
const LEDGER_MAX_SESSIONS = 64

/** 错误签名：去数字/路径/引号/十六进制，截 120 字——让「同一处失败」聚合到一桶。 */
export function errorSignature(err) {
  const raw = typeof err === 'string' ? err : (err?.message ?? String(err ?? 'unknown'))
  return raw
    .replace(/[A-Za-z]:\\[^\s'"]+|\/[^\s'"]+/g, '<path>')
    .replace(/\b\d+(\.\d+)?\b/g, '<n>')
    .replace(/0x[0-9a-f]+/gi, '<hex>')
    .replace(/['"`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'unknown'
}

function newEntry(cwd) {
  return {
    cwd: typeof cwd === 'string' ? cwd : null, // HUD 按工作区聚合用（事件里的 agent.session.header.cwd）
    toolCalls: 0,
    toolErrors: 0,
    skillLoads: 0, // 工具名为 skill 的调用（技能加载；HUD 全程计数 N2）
    toolErrorAt: [], // 时间戳环（≤50）
    errorBuckets: new Map(), // sig → { count, firstAt, lastAt, sample }
    webQueries: new Map(), // S8：规范化 query → { count, firstAt, lastAt }（只记 web_search 的 queries 参数）
    agentErrors: 0,
    teammates: new Map(), // key → { name, id, provider, startedAt, endedAt, stopReason }
    lastActivityAt: null,
    status: 'unknown',
  }
}

/** 事件载荷里取 cwd（exec.agent / agent 两种形态）。 */
const cwdOf = (agent) => agent?.session?.header?.cwd

export function createLedger() {
  const sessions = new Map()
  const entry = (sessionId, cwd) => {
    let e = sessions.get(sessionId)
    if (!e) {
      if (sessions.size >= LEDGER_MAX_SESSIONS) sessions.delete(sessions.keys().next().value)
      e = newEntry(cwd)
      sessions.set(sessionId, e)
    } else if (!e.cwd && typeof cwd === 'string') e.cwd = cwd
    return e
  }
  return {
    sessions,
    entry,
    /** 按工作区聚合：该 cwd 下全部会话的干预信号（HUD 面板只有 cwd，无 sessionId）。 */
    sessionIdsForCwd(cwd) {
      if (typeof cwd !== 'string' || !cwd) return []
      const out = []
      for (const [sid, e] of sessions) if (e.cwd === cwd) out.push(sid)
      return out
    },
    recordToolResult(sessionId, { isError, error, cwd, name, args }, now = Date.now()) {
      const e = entry(sessionId, cwd)
      e.toolCalls++
      if (name === 'skill') e.skillLoads++
      e.lastActivityAt = now
      // S8：web_search 的 queries 参数逐条规范化计数（去空白、大小写不敏感）——重复 query 是纯浪费的上游模型轮。
      if (name === 'web_search') {
        const qs = Array.isArray(args?.queries) ? args.queries : []
        for (const q of qs) {
          if (typeof q !== 'string') continue
          const key = q.trim().toLowerCase()
          if (!key) continue
          const b = e.webQueries.get(key) ?? { count: 0, firstAt: now, lastAt: now }
          b.count++
          b.lastAt = now
          e.webQueries.set(key, b)
        }
      }
      if (isError) {
        e.toolErrors++
        e.toolErrorAt.push(now)
        if (e.toolErrorAt.length > 50) e.toolErrorAt.shift()
        const sig = errorSignature(error)
        const b = e.errorBuckets.get(sig) ?? { count: 0, firstAt: now, lastAt: now, sample: String(error?.message ?? error ?? '').slice(0, 160) }
        b.count++
        b.lastAt = now
        e.errorBuckets.set(sig, b)
      }
    },
    recordAgentError(sessionId, error, now = Date.now(), cwd) {
      const e = entry(sessionId, cwd)
      e.agentErrors++
      e.lastActivityAt = now
      const sig = errorSignature(error)
      const b = e.errorBuckets.get(sig) ?? { count: 0, firstAt: now, lastAt: now, sample: String(error?.message ?? error ?? '').slice(0, 160) }
      b.count++
      b.lastAt = now
      e.errorBuckets.set(sig, b)
    },
    recordSubagentStart(info, now = Date.now()) {
      const parent = info?.parentSessionId
      if (!parent) return
      const e = entry(parent)
      const key = info.name ?? info.id ?? info.runId
      e.teammates.set(key, { name: info.name ?? null, id: info.id ?? null, provider: info.provider ?? null, startedAt: now, endedAt: null, stopReason: null })
      e.lastActivityAt = now
    },
    recordSubagentEnd(info, now = Date.now()) {
      const parent = info?.parentSessionId
      if (!parent) return
      const e = entry(parent)
      const key = info.name ?? info.id ?? info.runId
      const t = e.teammates.get(key) ?? { name: info.name ?? null, id: info.id ?? null, provider: info.provider ?? null, startedAt: now }
      t.endedAt = now
      t.stopReason = info.stopReason ?? null
      e.teammates.set(key, t)
      e.lastActivityAt = now
    },
    recordStatus(sessionId, status, now = Date.now(), cwd) {
      const e = entry(sessionId, cwd)
      e.status = status
      if (status === 'running') e.lastActivityAt = now
    },
  }
}

/** 干预规则（纯函数）。@returns [{code, severity, message, evidence}] 按 severity 排序。 */
export function detectInterventions(entry, opts = {}) {
  const now = opts.now ?? Date.now()
  const teamStaleMs = opts.teamStaleAfterMs ?? DEFAULT_TEAM_STALE_MS
  const out = []
  if (!entry) return out
  for (const [sig, b] of entry.errorBuckets) {
    if (b.count >= REPEATED_ERROR_THRESHOLD)
      out.push({ code: 'repeated-error', severity: 'warn', message: `同一错误已出现 ${b.count} 次（协议阈值 ${REPEATED_ERROR_THRESHOLD}：同错误 3 次提前停——换策略而非重试）`, evidence: b.sample })
  }
  const recent = entry.toolErrorAt.filter(t => now - t <= ERROR_STORM_WINDOW_MS)
  if (recent.length >= ERROR_STORM_THRESHOLD)
    out.push({ code: 'tool-error-storm', severity: 'warn', message: `${ERROR_STORM_WINDOW_MS / 1000}s 内 ${recent.length} 次工具错误（阈值 ${ERROR_STORM_THRESHOLD}）——环境或参数系统性失败，先停手诊断`, evidence: `${recent.length} errors` })
  for (const t of entry.teammates.values()) {
    if (t.endedAt === null && now - t.startedAt > teamStaleMs)
      out.push({ code: 'stale-teammate', severity: 'warn', message: `队员 ${t.name ?? t.id ?? '?'} running 已 ${Math.round((now - t.startedAt) / 1000)}s 无 end（阈值 ${Math.round(teamStaleMs / 1000)}s）——list_agents 核实；仅报告不自动杀`, evidence: t.provider ?? undefined })
  }
  // S8：重复 web_search query —— 每条重复 query 记一项（阈值 DUPLICATE_WEB_QUERY_THRESHOLD=2）。
  for (const [query, b] of entry.webQueries ?? new Map()) {
    if (b.count >= DUPLICATE_WEB_QUERY_THRESHOLD)
      out.push({ code: 'duplicate-web-query', severity: 'info', message: `同一 web_search query 已重复 ${b.count} 次：「${query.slice(0, 80)}」——每次检索是一次上游模型轮，改用一次批量 queries 或换角度`, evidence: `${b.count}× in session` })
  }
  const rank = { warn: 0, info: 1 }
  return out.sort((a, b) => rank[a.severity] - rank[b.severity])
}

/** 会话快照（工具面/HUD 共用）。@param pressure 宿主 tokenMeter.contextPressure 结果（可空）。 */
export function snapshot(ledger, sessionId, opts = {}) {
  const e = sessionId ? ledger.sessions.get(sessionId) : undefined
  const base = {
    toolCalls: e?.toolCalls ?? 0,
    toolErrors: e?.toolErrors ?? 0,
    skillLoads: e?.skillLoads ?? 0,
    subagents: e ? e.teammates.size : 0,
    agentErrors: e?.agentErrors ?? 0,
    topErrors: e ? [...e.errorBuckets.values()].sort((a, b) => b.count - a.count).slice(0, 5).map(b => ({ count: b.count, sample: b.sample })) : [],
    teammates: e ? [...e.teammates.values()].map(t => ({ name: t.name, id: t.id, running: t.endedAt === null, seconds: Math.round(((t.endedAt ?? Date.now()) - t.startedAt) / 1000), stopReason: t.stopReason })) : [],
    status: e?.status ?? 'unknown',
  }
  const pressure = opts.pressure
  if (pressure && typeof pressure.pressureTokens === 'number')
    base.contextPressure = { pressureTokens: pressure.pressureTokens, contextWindow: pressure.contextWindow ?? null, ratio: pressure.contextWindow ? Number((pressure.pressureTokens / pressure.contextWindow).toFixed(3)) : null }
  return base
}

/**
 * HUD 全程计数（上游 OMC #5185「count tool, agent and skill calls over the whole transcript」的 omd 承载）。
 * 优先按会话（面板座知道自己 的 sessionId；台账有该会话）；否则按工作区聚合；都没有 → scope 'none' 零计数。
 * 口径：进程内监听自实例启动/会话进入台账起累计（不是存档回放）——恢复的会话从恢复点起计。
 */
export function countsFor(ledger, sessionId, cwd) {
  const pick = e => ({ toolCalls: e.toolCalls, toolErrors: e.toolErrors, subagents: e.teammates.size, skillLoads: e.skillLoads })
  if (typeof sessionId === 'string' && sessionId && ledger.sessions.has(sessionId))
    return { scope: 'session', ...pick(ledger.sessions.get(sessionId)) }
  const ids = ledger.sessionIdsForCwd(cwd)
  if (!ids.length) return { scope: 'none', toolCalls: 0, toolErrors: 0, subagents: 0, skillLoads: 0 }
  const sum = { toolCalls: 0, toolErrors: 0, subagents: 0, skillLoads: 0 }
  for (const sid of ids) { const p = pick(ledger.sessions.get(sid)); for (const k in sum) sum[k] += p[k] }
  return { scope: 'cwd', sessions: ids.length, ...sum }
}

/**
 * HUD 队员名单（hud-cockpit P3.4）：优先按会话；否则该 cwd 下全部会话的队员合并；都没有 → scope 'none'、空名单。
 * 每项 { name, id, running, seconds, stopReason }，口径与 snapshot().teammates 相同（进程内自会话进入台账起计，不是存档回放）。
 * 运行中的排前面，各自按开始时间倒序（面板会再按时长重排一次）。
 */
export function teammatesFor(ledger, sessionId, cwd, now = Date.now()) {
  const scoped = typeof sessionId === 'string' && sessionId && ledger.sessions.has(sessionId)
  const ids = scoped ? [sessionId] : ledger.sessionIdsForCwd(cwd)
  const rows = []
  for (const sid of ids) {
    const e = ledger.sessions.get(sid)
    if (!e) continue
    for (const t of e.teammates.values())
      rows.push({ name: t.name, id: t.id, running: t.endedAt === null, seconds: Math.max(0, Math.round(((t.endedAt ?? now) - t.startedAt) / 1000)), stopReason: t.stopReason, _at: t.startedAt })
  }
  rows.sort((a, b) => (Number(b.running) - Number(a.running)) || (b._at - a._at))
  if (!rows.length) return { scope: 'none', items: [] }
  return { scope: scoped ? 'session' : 'cwd', ...(scoped ? {} : { sessions: ids.length }), items: rows.map(({ _at, ...rest }) => rest) }
}

/** 渲染 HUD 干预行（≤5 行；无干预返回 null）。 */
export function renderInterventions(list, max = 5) {
  if (!list?.length) return null
  return list.slice(0, max).map(i => `⚠ [${i.code}] ${i.message}`).join('\n') + (list.length > max ? `\n…另 ${list.length - max} 项` : '')
}

/**
 * 注册：事件订阅（有 ctx.on 才订阅，逐项 tryGet 防未 inject 服务抛错）+ omd_interventions 工具。
 * 事件监听器绝不抛错（跟随 goal-round-driver 惯例）；台账句柄返回给 index.js 供 HUD 取数。
 */
export function registerInterventions(ctx, defineTool, opts = {}) {
  const ledger = opts.ledger ?? createLedger()
  const config = opts.config ?? {}
  const now = typeof opts.now === 'function' ? opts.now : Date.now // 可注入时钟（测试控制 stale/storm 窗口）
  const teamStaleAfterMs = Number(config.team?.staleAfterMs) || DEFAULT_TEAM_STALE_MS
  const disposers = []
  const on = (event, fn) => {
    if (typeof ctx?.on !== 'function') return
    try {
      const d = ctx.on(event, (...args) => { try { return fn(...args) } catch { /* 监听器自身绝不抛错 */ } })
      if (typeof d === 'function') disposers.push(d)
    } catch { /* 事件名宿主不认识：跳过 */ }
  }

  on('tools/result', (exec, result) => {
    const sid = exec?.agent?.session?.header?.id
    if (!sid) return
    const isError = result?.isError === true
    const error = isError ? (result?.content?.find?.(b => b?.type === 'text')?.text ?? result?.error ?? 'tool error') : undefined
    ledger.recordToolResult(sid, { isError, error, cwd: cwdOf(exec?.agent), name: exec?.name, args: exec?.arguments }, now()) // exec.name：宿主 ToolExecution.name（技能加载计数）；exec.arguments：S8 重复 query 检测用
  })
  on('agent/error', ({ agent, error } = {}) => {
    const sid = agent?.session?.header?.id
    if (sid) ledger.recordAgentError(sid, error, now(), cwdOf(agent))
  })
  on('subagent/start', (info) => ledger.recordSubagentStart(info, now()))
  on('subagent/end', (info) => ledger.recordSubagentEnd(info, now()))
  on('agent/status', ({ agent, status } = {}) => {
    const sid = agent?.session?.header?.id
    if (sid) ledger.recordStatus(sid, status, now(), cwdOf(agent))
  })

  const tokenMeter = (() => { try { return ctx?.tokenMeter } catch { return undefined } })()
  const pressureOf = (agent) => {
    try { return tokenMeter?.contextPressure?.(agent?.session) } catch { return undefined }
  }

  // S4（2026-12-17）：registerTools=false 只撤工具面——上方五条事件订阅与下方 HUD 取数缝照常注册，
  // 故干预信号与 HUD 数据零变化，只是模型面少一个常驻 schema（tools.diagnostics=false 时）。
  if (opts.registerTools !== false) ctx.tools.register(defineTool({
    name: 'omd_interventions',
    description: '成本与干预面：本会话工具调用/错误计数、Top5 重复错误、队员存活秒数、上下文压力（宿主 tokenMeter），'
      + '并按规则给出干预信号——repeated-error（同错误 ≥3 次：提前停换策略）/ tool-error-storm（60s ≥5 错）/ stale-teammate（队员超 team.staleAfterMs 无 end）。'
      + '只读； autopilot/team 每轮收尾或感觉"在打转"时调。',
    parameters: {},
    output: { schema: { type: 'json' }, render: (_a, v) => [{ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v ?? null) }] },
    isConcurrencySafe: () => true,
    async execute(_args, exec) {
      const sid = exec?.agent?.session?.header?.id
      const snap = snapshot(ledger, sid, { pressure: pressureOf(exec?.agent) })
      const interventions = detectInterventions(sid ? ledger.sessions.get(sid) : undefined, { teamStaleAfterMs, now: now() })
      return { session: snap, interventions, rendered: renderInterventions(interventions) }
    },
  }))

  return {
    ledger,
    tool: 'omd_interventions',
    /** HUD 取数缝（按会话）：传 sessionId（可空）与 agent（可空）。 */
    forHud(sessionId, agent) {
      const interventions = detectInterventions(sessionId ? ledger.sessions.get(sessionId) : undefined, { teamStaleAfterMs, now: now() })
      return { ...snapshot(ledger, sessionId, { pressure: pressureOf(agent) }), interventions }
    },
    /** HUD 取数缝（全程计数）：传 sessionId（可空）与 cwd。 */
    countsOf(sessionId, cwd) { return countsFor(ledger, sessionId, cwd) },
    /** HUD 取数缝（队员名单，hud-cockpit P3.4）：传 sessionId（可空）与 cwd。 */
    teammatesOf(sessionId, cwd) { return teammatesFor(ledger, sessionId, cwd, now()) },
    /** HUD 取数缝（按工作区聚合）：该 cwd 下所有会话的干预信号合并（去重按 code+message），附合计计数。 */
    forHudByCwd(cwd) {
      const ids = ledger.sessionIdsForCwd(cwd)
      const seen = new Set()
      const interventions = []
      let toolCalls = 0, toolErrors = 0
      for (const sid of ids) {
        const e = ledger.sessions.get(sid)
        toolCalls += e.toolCalls
        toolErrors += e.toolErrors
        for (const i of detectInterventions(e, { teamStaleAfterMs, now: now() })) {
          const k = i.code + '|' + i.message
          if (!seen.has(k)) { seen.add(k); interventions.push(i) }
        }
      }
      return { sessions: ids.length, toolCalls, toolErrors, interventions }
    },
    dispose() { for (const d of disposers.splice(0)) { try { d() } catch { /* 已释放 */ } } },
  }
}

export { tryGet }
