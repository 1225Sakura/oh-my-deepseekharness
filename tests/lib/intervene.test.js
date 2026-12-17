// tests/lib/intervene.test.js
// 0.9.0 干页面：台账记录 + 签名聚合 + 三条规则 + 快照/渲染 + 事件订阅（监听器不抛）+ 工具注册
import { test, expect } from 'vitest'
import { countsFor, createLedger, errorSignature, detectInterventions, snapshot, renderInterventions, registerInterventions, teammatesFor, REPEATED_ERROR_THRESHOLD, DUPLICATE_WEB_QUERY_THRESHOLD } from '../../lib/intervene.js'

// ---------- S8（2026-12-17）：重复 web_search query 检测 ----------
//
// 【并发上限推导（S8-C4）】协议段写「并发检索度 <= 2」配「检索轮数 <= 3」，故单轮内上游检索次数 <= 6。
// 推导链：(1) 每次 web_search 调用是一次上游模型轮——dsh-web-search-deepseek/src/provider.ts:1-5
// 「Each search costs a model turn」；(2) 批量调用内多个 query 并发执行——dsh-tool-web/src/search.ts:254-255
// 「multiple queries run concurrently and are merged into one normalized result」；
// (3) 故并发度直接乘在成本上：并发 2 × 轮数 3 = 单轮 6 次上游检索。取 2 而非更高，是把「批量合并」
// 的收益（省轮次）与「并发翻倍」的代价（单轮成本）折中——批量上限 10 个 query 仍受并发度约束。
// 【DSH 依据位置】批量上限 10：dsh-tool-web/lib/index.js:967 `searchMaxQueries: z.number().default(10)`；
// 批量失败中止：dsh-tool-web/src/search.ts:253-258「A failed search aborts its siblings, and this function
// waits for every search to settle before rethrowing the first failure」+ :285-292 `controller.abort(error)`
// 与 `if (firstFailure !== undefined) throw firstFailure.error`（已得结果在 merge 前被抛掉）。

test('S8：同一会话内重复 web_search query >= 2 次 → 台账记一条 duplicate-web-query', () => {
  expect(DUPLICATE_WEB_QUERY_THRESHOLD).toBe(2)
  const l = createLedger()
  l.recordToolResult('s1', { isError: false, name: 'web_search', args: { queries: ['React 19 hooks', 'vite config'] } }, 1000)
  l.recordToolResult('s1', { isError: false, name: 'web_search', args: { queries: ['  react 19 HOOKS '] } }, 2000)
  const e = l.sessions.get('s1')
  // 规范化：去空白 + 大小写不敏感 → 同一条
  expect(e.webQueries.get('react 19 hooks').count).toBe(2)
  expect(e.webQueries.size).toBe(2)
  const dup = detectInterventions(e, { now: 3000 }).filter(i => i.code === 'duplicate-web-query')
  expect(dup).toHaveLength(1)
  expect(dup[0].severity).toBe('info')
  expect(dup[0].message).toContain('react 19 hooks')
  expect(dup[0].message).toContain('2 次')
  // 未重复的 query 不报
  expect(dup.some(d => d.message.includes('vite'))).toBe(false)
})

test('S8：非 web_search 工具、单次 query、缺 args 均不误报；旧 entry 无 webQueries 不崩', () => {
  const l = createLedger()
  l.recordToolResult('s1', { isError: false, name: 'web_fetch', args: { url: 'https://x' } }, 1000)
  l.recordToolResult('s1', { isError: false, name: 'web_search', args: { queries: ['only once'] } }, 2000)
  l.recordToolResult('s1', { isError: false, name: 'web_search' }, 3000) // 无 args（向后兼容）
  const e = l.sessions.get('s1')
  expect(e.webQueries.size).toBe(1)
  expect(detectInterventions(e, { now: 4000 }).filter(i => i.code === 'duplicate-web-query')).toHaveLength(0)
  // 旧形状 entry（无 webQueries 字段）不崩
  expect(() => detectInterventions({ errorBuckets: new Map(), toolErrorAt: [], teammates: new Map() }, { now: 1 })).not.toThrow()
})

test('S8：tools/result 订阅把 exec.arguments 传给台账（重复 query 检测的数据源）', () => {
  const handlers = {}
  const ctx = {
    on: (event, fn) => { handlers[event] = fn; return () => {} },
    tools: { register: () => {} },
  }
  const handle = registerInterventions(ctx, d => d, { registerTools: false })
  const sid = 'sess-dup'
  const exec = { name: 'web_search', arguments: { queries: ['dup q'] }, agent: { session: { header: { id: sid, cwd: '/w' } } } }
  handlers['tools/result'](exec, { isError: false })
  handlers['tools/result'](exec, { isError: false })
  // 真断言：台账经 handle.ledger 取得，且计数确为 2（无 ?? 兜底——兜底会让断言在台账缺席时仍通过）
  const entry = handle.ledger.sessions.get(sid)
  expect(entry, '台账未收到 tools/result 事件').toBeDefined()
  expect(entry.webQueries.get('dup q').count).toBe(2)
  const dup = detectInterventions(entry, { now: Date.now() }).filter(i => i.code === 'duplicate-web-query')
  expect(dup).toHaveLength(1)
})

test('errorSignature：数字/路径/引号归一，同源错误同桶；空→unknown', () => {
  const a = errorSignature(new Error('ENOENT: no such file, open \'C:\\x\\y\\a.ts\' line 42'))
  const b = errorSignature(new Error('ENOENT: no such file, open \'C:\\x\\z\\b.ts\' line 99'))
  expect(a).toBe(b)
  expect(a).toContain('<path>')
  expect(a).toContain('<n>')
  expect(errorSignature('')).toBe('unknown')
  expect(errorSignature(undefined)).toBe('unknown')
  expect(errorSignature('x'.repeat(500)).length).toBe(120)
})

test('createLedger：tool 计数、错误入桶（计数+时间戳环 ≤50）、agent 错误共桶、队员 start/end、状态、会话上限 64', () => {
  const l = createLedger()
  l.recordToolResult('s1', { isError: false })
  l.recordToolResult('s1', { isError: true, error: 'boom 1' }, 1000)
  l.recordToolResult('s1', { isError: true, error: 'boom 2' }, 2000)
  l.recordAgentError('s1', 'boom 3', 3000)
  const e = l.entry('s1')
  expect(e.toolCalls).toBe(3)
  expect(e.toolErrors).toBe(2)
  expect(e.agentErrors).toBe(1)
  expect(e.errorBuckets.get('boom <n>').count).toBe(3)
  for (let i = 0; i < 60; i++) l.recordToolResult('s1', { isError: true, error: 'flood' }, 4000 + i)
  expect(e.toolErrorAt.length).toBe(50)
  l.recordSubagentStart({ parentSessionId: 's1', id: 'c1', name: 'reviewer', provider: 'spawn' }, 5000)
  l.recordSubagentEnd({ parentSessionId: 's1', id: 'c1', name: 'reviewer', stopReason: 'completed' }, 9000)
  expect(e.teammates.get('reviewer')).toMatchObject({ startedAt: 5000, endedAt: 9000, stopReason: 'completed', name: 'reviewer' })
  l.recordStatus('s1', 'running', 9500)
  expect(e.status).toBe('running')
  l.recordSubagentStart({ parentSessionId: undefined }) // 无父：忽略不崩
  for (let i = 0; i < 70; i++) l.entry(`s${i}`)
  expect(l.sessions.size).toBe(64)
})

test('detectInterventions：repeated-error ≥3 / storm 60s ≥5 / stale-teammate 超 team.staleAfterMs；阈值以下不报；排序 warn 先', () => {
  const l = createLedger()
  for (let i = 0; i < REPEATED_ERROR_THRESHOLD; i++) l.recordToolResult('s', { isError: true, error: 'same' }, i)
  const now = 10_000
  const r = detectInterventions(l.entry('s'), { now, teamStaleAfterMs: 1000 })
  expect(r.map(i => i.code)).toEqual(['repeated-error'])
  // storm：60s 窗口内 5 次（含上面 3 次 + 2 次）
  l.recordToolResult('s', { isError: true, error: 'other a' }, 10_500)
  l.recordToolResult('s', { isError: true, error: 'other b' }, 10_600)
  l.recordSubagentStart({ parentSessionId: 's', id: 'c', name: 'w' }, 1_000) // now-1000 > 1000ms stale
  const r2 = detectInterventions(l.entry('s'), { now, teamStaleAfterMs: 1000 })
  expect(r2.map(i => i.code).sort()).toEqual(['repeated-error', 'stale-teammate', 'tool-error-storm'])
  expect(r2.every(i => i.severity === 'warn')).toBe(true)
  // 阈值以下
  const l2 = createLedger()
  l2.recordToolResult('t', { isError: true, error: 'x' }, 0)
  l2.recordToolResult('t', { isError: true, error: 'x' }, 1)
  expect(detectInterventions(l2.entry('t'), { now: 10, teamStaleAfterMs: 10_000 })).toEqual([])
  expect(detectInterventions(undefined)).toEqual([])
})

test('snapshot + renderInterventions：计数/Top 错误/队员秒数/压力可选；渲染 ≤5 行带溢出；空→null', () => {
  const l = createLedger()
  l.recordToolResult('s', { isError: true, error: 'a' }, 0)
  l.recordToolResult('s', { isError: true, error: 'a' }, 1)
  l.recordToolResult('s', { isError: true, error: 'b' }, 2)
  l.recordSubagentStart({ parentSessionId: 's', id: 'c', name: 'w' }, 0)
  const snap = snapshot(l, 's', { pressure: { pressureTokens: 5000, contextWindow: 100000 } })
  expect(snap.toolErrors).toBe(3)
  expect(snap.topErrors[0]).toEqual({ count: 2, sample: 'a' })
  expect(snap.teammates[0]).toMatchObject({ name: 'w', running: true })
  expect(snap.contextPressure).toEqual({ pressureTokens: 5000, contextWindow: 100000, ratio: 0.05 })
  expect(snapshot(l, 'none').toolCalls).toBe(0)
  expect(snapshot(l, 's').contextPressure).toBeUndefined()
  expect(renderInterventions([])).toBeNull()
  const many = Array.from({ length: 7 }, (_, i) => ({ code: `c${i}`, message: 'm' }))
  const text = renderInterventions(many)
  expect(text.split('\n').length).toBe(6)
  expect(text).toContain('另 2 项')
})

test('registerInterventions：订阅五事件（监听器内部抛错被吞）、工具 execute 快照+干预、forHud 取数、dispose 释放', async () => {
  const handlers = {}
  let disposed = 0
  const ctx = {
    on: (ev, fn) => { handlers[ev] = fn; return () => { disposed++ } },
    tools: { register: (d) => { reg.push(d) } },
    tokenMeter: { contextPressure: () => ({ pressureTokens: 1, contextWindow: 10 }) },
  }
  const reg = []
  let clock = 1_000_000 // 可注入时钟：控制 stale 判定
  const r = registerInterventions(ctx, d => d, { config: { team: { staleAfterMs: 1000 } }, now: () => clock })
  expect(Object.keys(handlers).sort()).toEqual(['agent/error', 'agent/status', 'subagent/end', 'subagent/start', 'tools/result'])
  expect(r.tool).toBe('omd_interventions')
  const exec = { agent: { session: { header: { id: 'S' } } } }
  // 模拟同错误 3 次 + 队员 stale
  for (let i = 0; i < 3; i++) await handlers['tools/result']({ agent: exec.agent }, { isError: true, content: [{ type: 'text', text: 'ECONNREFUSED 127.0.0.1:5432' }] })
  handlers['tools/result']({ agent: exec.agent }, { isError: false })
  handlers['agent/error']({ agent: exec.agent, error: new Error('ECONNREFUSED 127.0.0.1:9999') })
  handlers['subagent/start']({ parentSessionId: 'S', id: 'c', name: 'impl' })
  handlers['agent/status']({ agent: exec.agent, status: 'running' })
  clock += 2000 // 越过 staleAfterMs=1000
  // 监听器内部抛错被吞
  expect(() => handlers['tools/result'](null, null)).not.toThrow()
  const out = await reg[0].execute({}, exec)
  expect(out.session.toolCalls).toBe(4)
  expect(out.session.toolErrors).toBe(3)
  expect(out.session.contextPressure.ratio).toBe(0.1)
  expect(out.interventions.map(i => i.code).sort()).toEqual(['repeated-error', 'stale-teammate'])
  expect(out.rendered).toContain('repeated-error')
  const hud = r.forHud('S', exec.agent)
  expect(hud.interventions.length).toBe(2)
  handlers['subagent/end']({ parentSessionId: 'S', id: 'c', name: 'impl', stopReason: 'completed' })
  expect(r.forHud('S').interventions.map(i => i.code)).toEqual(['repeated-error'])
  r.dispose()
  expect(disposed).toBe(5)
})

test('registerInterventions：ctx.on 缺席/事件不认识时不崩，工具仍注册', () => {
  const reg = []
  const r = registerInterventions({ on: () => { throw new Error('unknown event') }, tools: { register: d => reg.push(d) } }, d => d)
  expect(reg).toHaveLength(1)
  expect(r.ledger).toBeDefined()
  const r2 = registerInterventions({ tools: { register: d => reg.push(d) } }, d => d)
  expect(reg).toHaveLength(2)
})
test('N2 全程计数 countsFor（上游 OMC #5185）：会话优先 / 工作区聚合兜底 / none；skillLoads 只计工具名 skill；subagents=teammates', () => {
  const l = createLedger()
  l.recordToolResult('s1', { isError: false, cwd: 'C:/w', name: 'read' })
  l.recordToolResult('s1', { isError: true, error: new Error('x'), cwd: 'C:/w', name: 'skill' })
  l.recordToolResult('s1', { isError: false, cwd: 'C:/w', name: 'skill' })
  l.recordToolResult('s2', { isError: false, cwd: 'C:/w', name: 'write' })
  l.recordSubagentStart({ parentSessionId: 's1', name: 'smoke-1', id: 'child-1' })
  expect(countsFor(l, 's1', 'C:/w')).toEqual({ scope: 'session', toolCalls: 3, toolErrors: 1, subagents: 1, skillLoads: 2 })
  expect(countsFor(l, 'not-tracked', 'C:/w')).toEqual({ scope: 'cwd', sessions: 2, toolCalls: 4, toolErrors: 1, subagents: 1, skillLoads: 2 })
  expect(countsFor(l, null, 'C:/elsewhere')).toEqual({ scope: 'none', toolCalls: 0, toolErrors: 0, subagents: 0, skillLoads: 0 })
})

test('hud-cockpit P3.4 队员名单 teammatesFor：会话优先 / 工作区合并（带 sessions）/ none；运行中在前、各自按开始时间倒序；秒数与收尾原因的口径同 snapshot().teammates', () => {
  const l = createLedger()
  l.recordToolResult('s1', { isError: false, cwd: 'C:/w', name: 'read' })
  l.recordToolResult('s2', { isError: false, cwd: 'C:/w', name: 'read' })
  l.recordSubagentStart({ parentSessionId: 's1', id: 'c-a', name: 'a' }, 1000)
  l.recordSubagentStart({ parentSessionId: 's2', id: 'c-b', name: 'b' }, 3000)
  l.recordSubagentStart({ parentSessionId: 's1', id: 'c-c', name: 'c' }, 5000)
  l.recordSubagentEnd({ parentSessionId: 's1', id: 'c-a', name: 'a', stopReason: 'completed' }, 4000)
  const a = { name: 'a', id: 'c-a', running: false, seconds: 3, stopReason: 'completed' }
  const b = { name: 'b', id: 'c-b', running: true, seconds: 7, stopReason: null }
  const c = { name: 'c', id: 'c-c', running: true, seconds: 5, stopReason: null }
  expect(teammatesFor(l, 's1', 'C:/w', 10000)).toEqual({ scope: 'session', items: [c, a] }) // 运行中在前；b 属于 s2，不串台
  expect(teammatesFor(l, 'nope', 'C:/w', 10000)).toEqual({ scope: 'cwd', sessions: 2, items: [c, b, a] }) // 运行中按开始时间倒序
  expect(teammatesFor(l, null, 'C:/elsewhere', 10000)).toEqual({ scope: 'none', items: [] })
  // 与快照口径同源：同一个会话里两处给出的名字/运行状态/收尾原因一致；秒数都用真实时钟（snapshot 不收 now），相差不超过 1 秒
  const byName = (xs) => [...xs].sort((x, y) => String(x.name).localeCompare(String(y.name)))
  const live = byName(teammatesFor(l, 's1', 'C:/w').items) // teammatesFor 把运行中排前；snapshot 保持入账顺序——按名字对齐后再比
  const snapT = byName(snapshot(l, 's1').teammates)
  expect(live.map(t => [t.name, t.running, t.stopReason])).toEqual(snapT.map(t => [t.name, t.running, t.stopReason]))
  for (let i = 0; i < live.length; i++) expect(Math.abs(live[i].seconds - snapT[i].seconds)).toBeLessThanOrEqual(1)
})
