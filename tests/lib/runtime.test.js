import { test, expect } from 'vitest'
import { renderRuntimeSnapshot, readActiveModesFromTable, renderWebLaneLine, collectWebLaneStates } from '../../lib/runtime.js'
import { projectKey } from '../../lib/memory.js'

test('无活跃模式时返回空串（不占上下文）', () => {
  expect(renderRuntimeSnapshot({ active: [], degraded: [] })).toBe('')
})

test('有活跃模式时输出快照与恢复指引', () => {
  const s = renderRuntimeSnapshot({
    active: [{ _meta: { mode: 'ralph', sessionId: 's1', updatedAt: '2026-09-15T08:00:00Z' }, current_phase: 'exec', iteration: 2, max_iterations: 10 }],
    degraded: ['storage'],
  })
  expect(s).toContain('ralph')
  expect(s).toContain('2/10')
  expect(s).toContain('storage')
  expect(s).toContain('降级')
})

test('stale（>2h）模式被标注', () => {
  const s = renderRuntimeSnapshot({
    active: [{ _meta: { mode: 'autopilot', sessionId: 's1', updatedAt: new Date(Date.now() - 3 * 3600_000).toISOString() } }],
    degraded: [],
  })
  expect(s).toContain('STALE')
})

// ---------- 2026-10-26 第二轮 S5：active 分支复活（二期②起经域表同步读面） ----------

test('S5 readActiveModesFromTable：锚定 cwd 读活跃模式（active=true + _meta.mode），按 updatedAt 新者优先', () => {
  const ws = '/proj/omd-rt'
  const m = new Map()
  m.set(`${projectKey(ws)}:ralph:sess-1`, {
    active: true, current_phase: 'execution', iteration: 2,
    _meta: { mode: 'ralph', sessionId: 'sess-1', updatedAt: '2026-10-26T10:00:00.000Z' },
  })
  m.set(`${projectKey(ws)}:team:sess-1`, {
    active: false, // 非活跃不进
    _meta: { mode: 'team', sessionId: 'sess-1', updatedAt: '2026-10-26T11:00:00.000Z' },
  })
  m.set(`${projectKey('/other/ws')}:ralph:sess-x`, { active: true, _meta: { mode: 'ralph', sessionId: 'sess-x', updatedAt: '2026-10-26T12:00:00.000Z' } }) // 跨仓不进
  const table = { get: k => m.get(k), keys: () => [...m.keys()] }
  const active = readActiveModesFromTable(table, ws)
  expect(active).toHaveLength(1)
  expect(active[0]._meta.mode).toBe('ralph')
  // 渲染集成：活跃模式行进快照
  const text = renderRuntimeSnapshot({ active, degraded: [] })
  expect(text).toContain('活跃模式：ralph')
  expect(text).toContain('恢复指引')
})

// ---------- S6（2026-12-17）→ E2 修订（2026-12-21）：DSH web 通道公告行 ----------
//
// E2 根因：PTC 会话里 ctx.tools.getAll() 只返回程序入口 run_code（dsh-tools/src/index.ts:380），
// 旧实现拿加载期 probe 的 available 当注册面 → 把实际可用的 web_search/web_fetch 误报为缺席。
// 现改为按 agent scope 现采：collectWebLaneStates(ctx, agent)。PTC root 下不可判定 → null（不公告）。

const ALL4 = { web_search: 'usable', web_fetch: 'usable', read_page: 'usable', x_search: 'usable' }

test('S6/E2 renderWebLaneLine：四工具全部 usable → 空串（零常驻增量）', () => {
  expect(renderWebLaneLine({ states: ALL4 })).toBe('')
  expect(renderWebLaneLine({ states: null })).toBe('')
  expect(renderWebLaneLine({})).toBe('')
})

test('S6/E2 renderWebLaneLine：read_page/x_search 缺席 → 公告含回退建议', () => {
  const line = renderWebLaneLine({ states: { ...ALL4, read_page: 'missing', x_search: 'missing' } })
  expect(line).toContain('外部检索')
  expect(line).toContain('web_search/web_fetch 可用')
  expect(line).toContain('read_page/x_search 缺席')
  expect(line).toContain('用 web_fetch 取原文')
})

test('S6/E2 renderWebLaneLine：「已注册但本路由未就绪」与「缺席」是两种不同 detail', () => {
  const notReady = renderWebLaneLine({ states: { ...ALL4, web_search: 'notReady' } })
  expect(notReady).toContain('web_search 已注册但本路由未就绪')
  expect(notReady).not.toContain('缺席')
  const notRegistered = renderWebLaneLine({ states: { ...ALL4, web_search: 'missing' } })
  expect(notRegistered).toContain('缺席')
  expect(notRegistered).not.toContain('已注册但本路由未就绪')
})

test('E2 collectWebLaneStates：PTC root（getAll(agent) 只含 run_code）→ null（不可判定，不公告）', () => {
  const tools = {
    getAll: (scope) => scope ? [{ name: 'run_code' }] : [{ name: 'web_search' }],
    get: () => undefined,
  }
  expect(collectWebLaneStates({ tools }, { id: 'a1' })).toBeNull()
})

test('E2 collectWebLaneStates：原生 root 按 agent scope 现采（全可用 → 全 usable）', () => {
  const defs = Object.fromEntries(Object.keys(ALL4).map(n => [n, { name: n }]))
  const tools = {
    getAll: () => [{ name: 'read' }],
    get: (name, scope) => (scope ? defs[name] : undefined),
  }
  expect(collectWebLaneStates({ tools }, { id: 'a1' })).toEqual(ALL4)
})

test('E2 collectWebLaneStates：本 agent 不可见但有注册（notReady）vs 无注册（missing）', () => {
  const tools = {
    getAll: () => [{ name: 'read' }],
    get: (name, scope) => {
      if (scope) return name === 'web_fetch' ? { name } : undefined
      return name === 'web_search' || name === 'web_fetch' || name === 'read_page' ? { name } : undefined
    },
  }
  const s = collectWebLaneStates({ tools }, { id: 'a1' })
  expect(s.web_fetch).toBe('usable')
  expect(s.web_search).toBe('notReady')
  expect(s.read_page).toBe('notReady')
  expect(s.x_search).toBe('missing')
})

test('E2 collectWebLaneStates：无 agent / 无 getAll / getAll 抛错 → null（不谎报）', () => {
  expect(collectWebLaneStates({ tools: {} }, undefined)).toBeNull()
  expect(collectWebLaneStates({ tools: {} }, { id: 'a1' })).toBeNull()
  expect(collectWebLaneStates({ tools: { getAll() { throw new Error('boom') }, get() {} } }, { id: 'a1' })).toBeNull()
  expect(collectWebLaneStates(null, { id: 'a1' })).toBeNull()
})

test('S6 renderRuntimeSnapshot：webLaneLine 空则零增量；非空则进运行时 context', () => {
  expect(renderRuntimeSnapshot({ active: [], degraded: [], webLaneLine: '' })).toBe('')
  const withLane = renderRuntimeSnapshot({ active: [], degraded: [], webLaneLine: '- 外部检索：read_page 缺席' })
  expect(withLane).toContain('## omd 运行时状态')
  expect(withLane).toContain('外部检索')
  // 既有行为不回归：无 lane 参数时与旧签名等价
  expect(renderRuntimeSnapshot({ active: [], degraded: [] })).toBe('')
})

test('S5 readActiveModesFromTable 回落：锚缺失/表缺席/表异常 → [] 不炸', () => {
  expect(readActiveModesFromTable({ keys: () => [], get: () => undefined }, '')).toEqual([])  // 锚缺失拒绝相对回落
  expect(readActiveModesFromTable(null, '/proj/x')).toEqual([])                               // 表缺席（storage 缺席）
  expect(readActiveModesFromTable({ keys: () => { throw new Error('boom') }, get: () => undefined }, '/proj/x')).toEqual([]) // 表异常
})
