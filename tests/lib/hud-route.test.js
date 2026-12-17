// tests/lib/hud-route.test.js
// v0.4 P2-D HUD 路由（node 数据面）：handler 语义 + webServer 注册/降级契约
import { test, expect } from 'vitest'
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HUD_ROUTE_PATH, hudSnapshot, makeHudHandler, registerHudRoute } from '../../lib/hud-route.js'
import { recordRouteEvent } from '../../lib/events.js'
const MOCK_TABLE = (() => { const m = new Map(); return { get: k => m.get(k), put: async (k, v) => { m.set(k, v) }, delete: async k => m.delete(k), keys: () => [...m.keys()] } })()
import { makeStateTools } from '../../lib/state/tools/state.mjs'
import { makeNotepadTools } from '../../lib/state/tools/notepad.mjs'
import { makeHandoffTools } from '../../lib/state/tools/handoff.mjs'

function mockRes() {
  const r = { status: null, headers: null, body: null }
  r.writeHead = (code, headers) => { r.status = code; r.headers = headers }
  r.end = (body) => { r.body = body }
  return r
}

test('hudSnapshot：真实 .omd 状态 → 五要素摘要 + 至多 8 行卡 + detail/modeCatalog/preset', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'omd-hudr-'))
  try {
    const env = { stateDir: '.omd', table: MOCK_TABLE }
    await makeStateTools(env).write({
      cwd, sessionId: 's1', mode: 'autopilot',
      state: { active: true, current_phase: 'execution', iteration: 2, active_agents: ['a1'] },
    })
    await makeNotepadTools(env).writeWorking({ cwd, text: 'w1' })
    const snap = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE })
    expect(snap.ok).toBe(true)
    expect(snap.summary).toMatchObject({ mode: 'autopilot', round: 2, agents: 1 })
    expect(snap.summary.todo).toMatchObject({ working: 1 })
    expect(snap.card.split('\n').length).toBeLessThanOrEqual(8)  // B1′：恰 6 行 → ≤8
    // AC5：顶层键集白名单锁定（二期③ team 运行时退役 → {workers}/{alerts} 键移除）
    expect(Object.keys(snap).sort())
      .toEqual(['at', 'card', 'cwd', 'detail', 'lastActivity', 'modeCatalog', 'ok', 'preset', 'summary', 'toolCalls'])
    expect(snap.detail.primary).toBe('autopilot')
    expect(snap.detail.modes[0]).toMatchObject({ mode: 'autopilot', sessionId: 's1', label: '自动驾驶' })
    expect(snap.detail.tier).toBe('ok') // U3/O2：tier 并入 detail 下发（lib 单源 → client 优先采用；顶层键集白名单不变）
    expect(snap.modeCatalog).toHaveLength(5)
    for (const { mode, label } of snap.modeCatalog) expect(label).toBeTruthy()
    expect(snap.card).toContain('模式: autopilot（自动驾驶）')
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('hudSnapshot preset（AC11/S8）：缺省 focused；非法回退 focused；合法透传', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'omd-hudr-'))
  try {
    expect((await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE })).preset).toBe('focused')
    expect((await hudSnapshot({ cwd, stateDir: '.omd', config: { hudPreset: 'no-such' } })).preset).toBe('focused')
    expect((await hudSnapshot({ cwd, stateDir: '.omd', config: { hudPreset: 'full' } })).preset).toBe('full')
    expect((await hudSnapshot({ cwd, stateDir: '.omd', config: { hudPreset: 'minimal' } })).preset).toBe('minimal')
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('handler：?cwd= 显式指定优先；响应 JSON + no-store；异常 500', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'omd-hudr-'))
  try {
    const seen = []
    const handler = makeHudHandler({ stateDir: '.omd', config: { hudPreset: 'minimal' }, snapshot: async (a) => { seen.push(a); return { ok: true, cwd: a.cwd, summary: {}, card: 'x', preset: 'minimal' } } })
    const res = mockRes()
    await handler({ method: 'GET', url: `/oh-my-dsh/hud.json?cwd=${encodeURIComponent(cwd)}` }, res)
    expect(res.status).toBe(200)
    expect(res.headers['cache-control']).toBe('no-store')
    expect(JSON.parse(res.body).cwd).toBe(cwd)
    expect(seen[0].cwd).toBe(cwd)
    expect(seen[0].config).toEqual({ hudPreset: 'minimal' })  // config 透传至 snapshot（S8 preset 来源）

    // 评审修复：POST 405；不存在的 cwd 404（路径 oracle 收窄）
    const resPost = mockRes()
    await handler({ method: 'POST', url: '/oh-my-dsh/hud.json' }, resPost)
    expect(resPost.status).toBe(405)
    const res404 = mockRes()
    await handler({ method: 'GET', url: '/oh-my-dsh/hud.json?cwd=C%3A%2Fno-such-dir-omd-xyz' }, res404)
    expect(res404.status).toBe(404)

    const boom = makeHudHandler({ snapshot: async () => { throw new Error('disk gone') } })
    const res2 = mockRes()
    await boom({ method: 'GET', url: '/oh-my-dsh/hud.json' }, res2)
    expect(res2.status).toBe(500)
    expect(JSON.parse(res2.body).error).toContain('disk gone')
  } finally { await rm(cwd, { recursive: true, force: true }) }
})


test('AC-6 空态/坏 registry：无 team 目录与 events → toolCalls 空聚合；单 run 坏 JSON 跳过该 run 不 500', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'omd-hudr-'))
  try {
    const s0 = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE })
    expect(s0.ok).toBe(true)
    expect(s0.toolCalls).toEqual({ total: 0, byTier: { low: 0, medium: 0, high: 0, explicit: 0 }, fallbackCount: 0 })

    // team registry 面已退役：目录出现与否均不影响快照（不 500 即契约）
    const badDir = join(cwd, '.omd', 'team', 'run-bad')
    await mkdir(badDir, { recursive: true })
    await writeFile(join(badDir, 'registry.json'), '{broken json', 'utf8')
    const s1 = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE })
    expect(s1.ok).toBe(true)
    expect(s1.ok).toBe(true) // registry 残渣不再参与快照
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('N2 全程计数（上游 #5185）：?session= 合法 → countsOf(sessionId, cwd) → detail.counts + 卡面行；非法/缺席 → sessionId=null 走工作区聚合；countsOf 抛错按空；顶层键集不变', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'omd-hudr-'))
  try {
    const counts = { scope: 'session', toolCalls: 3, toolErrors: 1, subagents: 1, skillLoads: 1 }
    const s1 = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE, counts })
    expect(s1.detail.counts).toEqual(counts)
    expect(s1.card).toContain('计数: 工具 3（错 1）· 子代理 1 · 技能 1')
    expect(Object.keys(s1).sort()).toEqual(['at', 'card', 'cwd', 'detail', 'lastActivity', 'modeCatalog', 'ok', 'preset', 'summary', 'toolCalls']) // counts 只进 detail
    const sNone = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE, counts: { scope: 'none', toolCalls: 0, toolErrors: 0, subagents: 0, skillLoads: 0 } })
    expect(sNone.detail.counts).toBeUndefined() // 台账无数据 → 不注入（维持纯 idle 文案）
    expect(sNone.card).not.toContain('计数:')
    const calls = []
    const h = makeHudHandler({ stateDir: '.omd', stateTable: MOCK_TABLE, countsOf: async (sid, c) => { calls.push([sid, c]); return counts } })
    for (const q of ['session=session-abc_123', 'session=bad%20id%27%3B', '']) {
      const res = mockRes()
      await h({ method: 'GET', url: `/oh-my-dsh/hud.json?cwd=${encodeURIComponent(cwd)}${q ? '&' + q : ''}` }, res)
      expect(res.status).toBe(200)
      expect(JSON.parse(res.body).detail.counts).toEqual(counts)
    }
    expect(calls.map(c => c[0])).toEqual(['session-abc_123', null, null])
    expect(calls.every(c => c[1] === cwd)).toBe(true)
    const h2 = makeHudHandler({ stateDir: '.omd', stateTable: MOCK_TABLE, countsOf: async () => { throw new Error('ledger gone') } })
    const res2 = mockRes()
    await h2({ method: 'GET', url: `/oh-my-dsh/hud.json?cwd=${encodeURIComponent(cwd)}` }, res2)
    expect(res2.status).toBe(200)
    expect(JSON.parse(res2.body).detail.counts).toBeUndefined()
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('hud-cockpit P3.4 队员名单：hudSnapshot 携 teammates → detail.teammates（只透传 scope/sessions/items）；空名单与非法形状不注入；handler 经 teammatesOf(sessionId, cwd) 取数，抛错按缺席；顶层键集不变', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'omd-hudr-'))
  try {
    const team = { scope: 'session', items: [{ name: 'a', id: 'c-a', running: true, seconds: 3, stopReason: null }] }
    const s1 = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE, teammates: team })
    expect(s1.detail.teammates).toEqual(team)
    expect(Object.keys(s1).sort()).toEqual(['at', 'card', 'cwd', 'detail', 'lastActivity', 'modeCatalog', 'ok', 'preset', 'summary', 'toolCalls']) // teammates 只进 detail
    const cwdTeam = { scope: 'cwd', sessions: 2, items: team.items, extra: 'dropped' }
    const s2 = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE, teammates: cwdTeam })
    expect(s2.detail.teammates).toEqual({ scope: 'cwd', sessions: 2, items: team.items }) // 形状收口：不透传未知键
    for (const bad of [undefined, null, { scope: 'none', items: [] }, { scope: 'session', items: [] }, { scope: 'session', items: 'x' }, { items: team.items }, { scope: 'session', items: [null, 'junk', 42, { running: true, seconds: 1 }] }]) { // 既无 name 也无 id 的对象项同样不注入
      const s = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE, teammates: bad })
      expect(s.detail.teammates).toBeUndefined()
    }
    // 逐字段收口：不是字符串的名字/收尾原因 → null；running 必须是 true 才算；秒数取非负整数；超长截断
    const dirty = { scope: 'session', items: [{ name: 7, id: 'ok', running: 'yes', seconds: -3.6, stopReason: { o: 1 } }, { name: 'x'.repeat(200), running: true, seconds: 2.4, stopReason: 'completed' }, 'junk', { running: true, seconds: 9 }] }
    const sd = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE, teammates: dirty })
    expect(sd.detail.teammates).toEqual({ scope: 'session', items: [
      { name: null, id: 'ok', running: false, seconds: 0, stopReason: null },
      { name: 'x'.repeat(120), id: null, running: true, seconds: 2, stopReason: 'completed' },
    ] })
    const calls = []
    const h = makeHudHandler({ stateDir: '.omd', stateTable: MOCK_TABLE, teammatesOf: async (sid, c) => { calls.push([sid, c]); return team } })
    const res = mockRes()
    await h({ method: 'GET', url: '/oh-my-dsh/hud.json?cwd=' + encodeURIComponent(cwd) + '&session=session-abc_123' }, res)
    expect(res.status).toBe(200)
    expect(JSON.parse(res.body).detail.teammates).toEqual(team)
    expect(calls).toEqual([['session-abc_123', cwd]]) // sessionId 原样下传，由台账决定按会话还是按工作区聚合
    const h2 = makeHudHandler({ stateDir: '.omd', stateTable: MOCK_TABLE, teammatesOf: async () => { throw new Error('ledger gone') } })
    const res2 = mockRes()
    await h2({ method: 'GET', url: '/oh-my-dsh/hud.json?cwd=' + encodeURIComponent(cwd) }, res2)
    expect(res2.status).toBe(200)
    expect(JSON.parse(res2.body).detail.teammates).toBeUndefined()
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('hud-cockpit P2.5：Config.language=en → hud.json 的 modeCatalog 与 detail.modes[].label 为英文；zh / both 保持中文；顶层键集不变（目录单源自服务端，客户端只渲染）', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'omd-hudr-'))
  try {
    const env = { stateDir: '.omd', table: MOCK_TABLE }
    await makeStateTools(env).write({ cwd, sessionId: 's1', mode: 'ralph', state: { active: true, current_phase: 'execution', iteration: 2, active_agents: [] } })
    const en = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE, config: { language: 'en', hudPreset: 'full' } })
    expect(en.modeCatalog.map((m) => m.label)).toEqual(['Autopilot', 'Ralph loop', 'Team', 'Ralplan', 'Deep interview'])
    expect(en.modeCatalog.every((m) => /^[\x20-\x7e<>]+$/.test(m.hint))).toBe(true) // 触发提示也是纯 ASCII 英文
    expect(en.detail.modes[0].label).toBe('Ralph loop')
    for (const language of ['zh', 'both', undefined]) {
      const s = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE, config: { language, hudPreset: 'full' } })
      expect(s.modeCatalog[0].label).toBe('自动驾驶')
      expect(s.detail.modes[0].label).toBe('Ralph 循环')
    }
    expect(Object.keys(en).sort()).toEqual(['at', 'card', 'cwd', 'detail', 'lastActivity', 'modeCatalog', 'ok', 'preset', 'summary', 'toolCalls'])
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('tierEffort：hudSnapshot 携 Config.tierEffort → detail.effort.map；events 尾部带 effort 的最近一条 → detail.effort.last；两者皆无 → 不注入；顶层键集不变', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'omd-hudr-'))
  try {
    const cfg = { hudPreset: 'full', tierEffort: { low: 'low', high: 'xhigh' } }
    const s1 = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE, config: cfg })
    expect(s1.detail.effort).toEqual({ map: { low: 'low', high: 'xhigh' }, last: null })
    expect(s1.card).not.toContain('tierEffort') // 卡面 8 行预算：档位只进 detail（面板 full 预设渲染）
    expect(Object.keys(s1).sort()).toEqual(['at', 'card', 'cwd', 'detail', 'lastActivity', 'modeCatalog', 'ok', 'preset', 'summary', 'toolCalls'])
    const { recordRouteEvent } = await import('../../lib/events.js')
    await recordRouteEvent({ cwd, kind: 'route', decision: { dispatchId: 'd-1', role: 'r', tier: 'low', effort: 'low' } })
    const s2 = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE, config: cfg })
    expect(s2.detail.effort.last).toMatchObject({ effort: 'low', tier: 'low' })
    const s3 = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE, config: { hudPreset: 'focused' } })
    expect(s3.detail.effort.last).toMatchObject({ effort: 'low' }) // 未配置映射也能看到最近下发
    const other = await mkdtemp(join(tmpdir(), 'omd-hudr-'))
    try { expect((await hudSnapshot({ cwd: other, stateDir: '.omd', stateTable: MOCK_TABLE, config: { hudPreset: 'focused' } })).detail.effort).toBeUndefined() } finally { await rm(other, { recursive: true, force: true }) }
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('D5-A 上下文固定负载：hudSnapshot 携 context → detail.context + 卡面「上下文」行；handler 透传 + registerHudRoute 接线（假 webServer）；缺席/非法/缺字段不注入；顶层键集不变', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'omd-hudr-'))
  try {
    const ctx = { protocolChars: 2729, catalogChars: 2136, core: 13, extension: 37, skills: 50 }
    const s1 = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE, context: ctx })
    expect(s1.detail.context).toEqual(ctx)
    expect(s1.card).toContain('上下文: 协议段 2729 字符 · 技能目录 2136（core 13 / ext 37）')
    expect(Object.keys(s1).sort()).toEqual(['at', 'card', 'cwd', 'detail', 'lastActivity', 'modeCatalog', 'ok', 'preset', 'summary', 'toolCalls'])
    const s2 = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE, context: { protocolChars: 'x' } })
    expect(s2.detail.context).toBeUndefined() // 非法形状不注入
    expect(s2.card).not.toContain('上下文')
    // handler 透传：snapshot 替身收到的 context 即注册时注入的那个
    const seen = []
    const h = makeHudHandler({ stateDir: '.omd', snapshot: async (a) => { seen.push(a.context); return { ok: true, cwd: a.cwd, summary: {}, card: 'x', preset: 'minimal' } }, context: ctx })
    const res = mockRes()
    await h({ method: 'GET', url: '/oh-my-dsh/hud.json?cwd=' + encodeURIComponent(cwd) }, res)
    expect(seen).toEqual([ctx])
    // registerHudRoute 接线：index.js 走的就是这条——假 webServer 捕获路由，真实 handler + 真实 hudSnapshot 出 JSON
    let route = null
    const fakeCtx = { webServer: { register: (r) => { route = r; return () => {} } }, effect: (fn) => { fn(); return () => {} } }
    const reg = registerHudRoute(fakeCtx, { config: { hudPreset: 'full' }, stateTable: MOCK_TABLE, context: ctx })
    expect(reg.enabled).toBe(true)
    const res2 = mockRes()
    await route.handler({ method: 'GET', url: '/oh-my-dsh/hud.json?cwd=' + encodeURIComponent(cwd) }, res2)
    expect(res2.status).toBe(200)
    expect(JSON.parse(res2.body).detail.context).toEqual(ctx)
    expect(JSON.parse(res2.body).card).toContain('上下文: 协议段 2729 字符')
    // 缺字段（只有两个数值）不注入——面板/卡面不出现 ? 或假 0
    const s3 = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE, context: { protocolChars: 1, catalogChars: 2 } })
    expect(s3.detail.context).toBeUndefined()
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('D5-A buildHudContext（纯函数，index.js 的装配点）：协议段字符数 + tierStats 同源的目录分层五字段；无技能资产即抛错（调用方降级并记日志）', async () => {
  const { buildHudContext } = await import('../../lib/hud-route.js')
  const assets = { skills: [{ tier: 'core', description: 'a'.repeat(10) }, { tier: 'extension', description: 'b'.repeat(200), summary: 's' }] }
  expect(buildHudContext({ assets, protocolText: 'xyz' })).toEqual({ protocolChars: 3, skills: 2, core: 1, extension: 1, catalogChars: 11 })
  expect(() => buildHudContext({ assets: { skills: [] }, protocolText: 'x' })).toThrow(/需要已加载的技能资产/)
})

test('0.9.0 干预面：hudSnapshot 携 interventions → detail.interventions + 卡面行；handler 经 interventionsOf(cwd) 取数，抛错按空处理', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'omd-hudr-'))
  try {
    const s0 = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE })
    expect(s0.detail.interventions).toBeUndefined() // 无信号不注入
    expect(s0.card).not.toContain('干预信号')
    const iv = [{ code: 'repeated-error', message: '同一错误已出现 3 次', evidence: 'x' }]
    const s1 = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE, interventions: iv })
    expect(s1.detail.interventions).toEqual(iv)
    expect(s1.card).toContain('⚠ 干预信号 1 项')
    // 顶层键集白名单不变（interventions 只进 detail）
    expect(Object.keys(s1).sort()).toEqual(['at', 'card', 'cwd', 'detail', 'lastActivity', 'modeCatalog', 'ok', 'preset', 'summary', 'toolCalls'])

    let seenCwd = null
    const h = makeHudHandler({ stateDir: '.omd', stateTable: MOCK_TABLE, interventionsOf: async (c) => { seenCwd = c; return iv } })
    const res = mockRes()
    await h({ method: 'GET', url: `/oh-my-dsh/hud.json?cwd=${encodeURIComponent(cwd)}` }, res)
    expect(res.status).toBe(200)
    expect(seenCwd).toBe(cwd)
    expect(JSON.parse(res.body).detail.interventions).toEqual(iv)

    const h2 = makeHudHandler({ stateDir: '.omd', stateTable: MOCK_TABLE, interventionsOf: async () => { throw new Error('ledger gone') } })
    const res2 = mockRes()
    await h2({ method: 'GET', url: `/oh-my-dsh/hud.json?cwd=${encodeURIComponent(cwd)}` }, res2)
    expect(res2.status).toBe(200)
    expect(JSON.parse(res2.body).detail.interventions).toBeUndefined()
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('hud-cockpit P4 编队泳道：team 模式活跃 → detail.handoffs = 已写交接的阶段名（安全名、≤40 字、≤12 个）；无 team 模式 / 无交接 / 坏目录 → 不注入；顶层键集不变', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'omd-hudr-'))
  const other = await mkdtemp(join(tmpdir(), 'omd-hudr-'))
  try {
    const env = { stateDir: '.omd', table: MOCK_TABLE }
    const ho = makeHandoffTools({ stateDir: '.omd' })
    const five = { decided: 'd', rejected: 'r', risks: 'k', files: 'f', remaining: 'm' }
    await makeStateTools(env).write({ cwd, sessionId: 's1', mode: 'team', state: { active: true, current_phase: 'team-exec', iteration: 1 } })
    const none = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE })
    expect(none.detail.handoffs).toBeUndefined() // team 活跃但还没写交接
    await ho.write({ cwd, stage: 'team-plan', sections: five })
    await ho.write({ cwd, stage: 'team-prd', sections: five })
    await writeFile(join(cwd, '.omd', 'handoffs', 'README.md'), 'not a stage', 'utf8')
    const s = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE })
    expect(s.detail.handoffs).toEqual(['team-plan', 'team-prd']) // README 不进
    expect(Object.keys(s).sort()).toEqual(['at', 'card', 'cwd', 'detail', 'lastActivity', 'modeCatalog', 'ok', 'preset', 'summary', 'toolCalls']) // handoffs 只进 detail
    // 非 team 模式：同样的交接文档不下发
    await makeStateTools(env).write({ cwd: other, sessionId: 's2', mode: 'autopilot', state: { active: true, current_phase: 'execution', iteration: 1 } })
    await ho.write({ cwd: other, stage: 'team-plan', sections: five })
    expect((await hudSnapshot({ cwd: other, stateDir: '.omd', stateTable: MOCK_TABLE })).detail.handoffs).toBeUndefined()
    // team 已失败：不下发
    await makeStateTools(env).write({ cwd, sessionId: 's1', mode: 'team', state: { active: false, state: 'failed', current_phase: 'team-exec', iteration: 1 } })
    expect((await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE })).detail.handoffs).toBeUndefined()
  } finally { await rm(cwd, { recursive: true, force: true }); await rm(other, { recursive: true, force: true }) }
})
test('hud-cockpit P2.5 评审修复 ?lang=：面板按宿主 UI 语言请求目录文案（en → 模式名英文），非法值回落 Config.language；handler 透传；MCP 卡不受影响', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'omd-hudr-'))
  try {
    await makeStateTools({ stateDir: '.omd', table: MOCK_TABLE }).write({ cwd, sessionId: 's1', mode: 'ralph', state: { active: true, current_phase: 'verify', iteration: 1 } })
    const en = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE, lang: 'en' })
    expect(en.modeCatalog.find((m) => m.mode === 'ralph').label).toBe('Ralph loop')
    expect(en.detail.modes[0].label).toBe('Ralph loop')
    expect(en.card).toContain('Ralph loop') // 面板卡随语言（MCP 卡走 createSummaryReader 不传 lang，仍是中文）
    const fallback = await hudSnapshot({ cwd, stateDir: '.omd', stateTable: MOCK_TABLE, lang: 'xx', config: { language: 'zh' } })
    expect(fallback.detail.modes[0].label).toBe('Ralph 循环')
    const handler = makeHudHandler({ stateDir: '.omd', stateTable: MOCK_TABLE })
    const res = mockRes()
    await handler({ method: 'GET', url: '/oh-my-dsh/hud.json?cwd=' + encodeURIComponent(cwd) + '&lang=en' }, res)
    expect(JSON.parse(res.body).detail.modes[0].label).toBe('Ralph loop')
    const res2 = mockRes()
    await handler({ method: 'GET', url: '/oh-my-dsh/hud.json?cwd=' + encodeURIComponent(cwd) + '&lang=fr' }, res2)
    expect(JSON.parse(res2.body).detail.modes[0].label).toBe('Ralph 循环') // 非法值回落
  } finally { await rm(cwd, { recursive: true, force: true }) }
})


