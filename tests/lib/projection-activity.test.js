// tests/lib/projection-activity.test.js
// omdActivity 折叠（lib/projection/activity.js）——hud-cockpit P3.1。
// 纯函数的好处是能把性质当测试跑：有界、纯 JSON、重放幂等、守恒、不相关事件零开销。这些都是注册表契约的硬要求
// （dsh-session-projection lib/types/index.d.ts:62-112），不是锦上添花。
import { test, expect, describe } from 'vitest'
import { initialState, apply, view, classifyTool, LIMITS, CALL_KINDS } from '../../lib/projection/activity.js'
import { activityProjectionDefinition } from '../../lib/projection/definition.js'
import { activityStateSchema, activityViewSchema } from '../../lib/projection/schema.js'

const ev = (type, data, time = 1000) => ({ type, seq: 0, time, data })
const fold = (events, s = initialState()) => events.reduce((st, e) => apply(st, e), s)

function rng(seed) {
  let a = seed >>> 0
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

const NAMES = ['read', 'write', 'grep', 'pwsh', 'run_code', 'ssh_exec', 'web_search', 'read_page', 'omd_hud_render', 'omd_state_write', 'todo_write', 'vision_describe', 'mcp__playwright__browser_click', 'omd_delegate'] // 含委派：守恒里的 dispatches 项要有随机覆盖（独立评审 2026-12-14 LOW）
const ROLES = ['omd-agent-explore', 'omd-agent-executor', 'omd-agent-code-reviewer']
const END_KINDS = ['completed', 'completed', 'completed', 'aborted', 'blocked', 'error', 'max-tokens', 'interrupted']

/** 随机但自洽的事件序列：tool/result 的 callId 多数能对上此前未结的 tool/call。 */
function randomSequence(rand, n) {
  const out = []
  let turn = 0, callSeq = 0
  const open = []
  for (let i = 0; i < n; i++) {
    const r = rand()
    const time = 1_000_000 + i * 1000
    if (r < 0.1) { turn++; out.push(ev('turn/start', { turn }, time)) }
    else if (r < 0.18) out.push(ev('step/start', { turn, step: 1 + Math.floor(rand() * 5) }, time))
    else if (r < 0.5) {
      const name = NAMES[Math.floor(rand() * NAMES.length)]
      const callId = 'c' + (++callSeq)
      const dispatchArgs = JSON.stringify({ role: ROLES[Math.floor(rand() * 3)], tier: ['low', 'medium', 'high'][Math.floor(rand() * 3)], name: 'job-' + callSeq })
      out.push(ev('tool/call', { turn, step: 1, callId, name, arguments: name === 'omd_delegate' ? dispatchArgs : (rand() < 0.3 ? dispatchArgs : '{}') }, time)) // 委派必带派发参数；其他工具偶尔带（不得被误认成委派）
      if (name !== 'omd_delegate' && name !== 'skill') open.push(callId)
    }
    else if (r < 0.5) out.push(ev('never', {})) // 不会被选中的死分支（保持阈值与下方对齐）
    else if (r < 0.72 && open.length) {
      const k = Math.floor(rand() * open.length)
      const callId = open.splice(k, 1)[0]
      out.push(ev('tool/result', { turn, step: 1, message: { toolCallId: callId, isError: rand() < 0.25 }, ...(rand() < 0.1 ? { error: { name: 'E', code: 'X' } } : {}) }, time))
    }
    else if (r < 0.8) out.push(ev('tool/call', { turn, step: 1, callId: 's' + (++callSeq), name: 'skill', arguments: JSON.stringify({ name: 'skill-' + Math.floor(rand() * 40) }) }, time))
    else if (r < 0.86) out.push(ev('turn/end', { turn, reason: { kind: END_KINDS[Math.floor(rand() * END_KINDS.length)] } }, time))
    else if (r < 0.9) out.push(ev('compaction/start', { compactionId: 'p1', turn }, time))
    else if (r < 0.93) out.push(ev('approval/asked', { id: 'a1', toolName: 'pwsh' }, time))
    else if (r < 0.96) out.push(ev('llm/retry', { retryId: 'r1', turn, step: 1, retry: 1 + Math.floor(rand() * 3) }, time))
    else if (r < 0.98) out.push(ev('command/run', { commandId: 'cmd1', name: 'omd-doctor' }, time))
    else out.push(ev(['user/message', 'permission/preset', 'assistant/message', 'subagent/catalog'][Math.floor(rand() * 4)], {}, time))
  }
  return out
}

describe('classifyTool：调用种类', () => {
  test('五类 + 委派 + 技能；未知归 other', () => {
    expect(classifyTool('read')).toBe('files')
    expect(classifyTool('glob')).toBe('files')
    expect(classifyTool('pwsh')).toBe('shell')
    expect(classifyTool('ssh_exec')).toBe('shell')
    expect(classifyTool('run_code')).toBe('shell')
    expect(classifyTool('omd_hud_render')).toBe('omd')
    expect(classifyTool('web_search')).toBe('web')
    expect(classifyTool('mcp__playwright__browser_click')).toBe('web')
    expect(classifyTool('omd_delegate')).toBe('delegate')
    expect(classifyTool('skill')).toBe('skill')
    expect(classifyTool('todo_write')).toBe('other')
    expect(classifyTool(undefined)).toBe('other')
    expect(CALL_KINDS).toEqual(['files', 'shell', 'omd', 'web', 'other'])
  })
})

describe('注册表契约', () => {
  test('不关心或畸形的事件返回同一个 state 引用（零下游开销）', () => {
    const s0 = fold([ev('turn/start', { turn: 1 }), ev('tool/call', { turn: 1, step: 1, callId: 'c1', name: 'read', arguments: '{}' })])
    for (const e of [ev('user/message', {}), ev('assistant/message', { turn: 1 }), ev('permission/preset', {}), ev('subagent/catalog', {}), ev('x/y', { turn: 1 }), null, undefined, {}, { type: 7 }, { type: 'turn/start', data: {} }]) {
      expect(apply(s0, e)).toBe(s0)
    }
    expect(apply(undefined, ev('turn/start', { turn: 1 }))).toBeUndefined()
  })

  test('状态是纯 JSON：序列化往返深等（没有 undefined / Date / Map）', () => {
    const rand = rng(7)
    for (let k = 0; k < 200; k++) {
      const s = fold(randomSequence(rand, 60))
      expect(JSON.parse(JSON.stringify(s))).toEqual(s)
    }
  })

  test('view 对同一状态返回同一对象；只动 pending 的事件（成功的 tool/result）不换视图对象；不带内部账本 pending', () => {
    // 注册表按 Object.is 比较本单元相邻两次发布的视图：四个数组引用都没变就必须复用上一个视图对象（独立评审 2026-12-14 LOW）
    const a = fold([ev('turn/start', { turn: 1 }), ev('tool/call', { turn: 1, step: 1, callId: 'c1', name: 'read', arguments: '{}' })])
    const va = view(a)
    const b = apply(a, ev('tool/result', { turn: 1, step: 1, message: { toolCallId: 'c1' } }))
    expect(b).not.toBe(a) // 状态变了（pending 销账）
    expect(view(b)).toBe(va) // 视图对象不变 → 不重发
    const c = apply(b, ev('step/start', { turn: 1, step: 2 }))
    expect(view(c)).not.toBe(va) // turns 数组换了 → 新视图
  })

  test('字符串字段截到 120 字：事件落在模型校验之前，超长载荷不能原样进要落盘、要下发的状态', () => {
    const long = 'x'.repeat(60_000)
    const s = fold([
      ev('tool/call', { turn: 1, step: 1, callId: 'c1', name: 'omd_delegate', arguments: JSON.stringify({ role: long, tier: 'high', name: long }) }),
      ev('tool/call', { turn: 1, step: 1, callId: long, name: long, arguments: '{}' }), // callId 也超长：关联账本按截断后的 id 存
      ev('tool/result', { turn: 1, step: 1, message: { toolCallId: long, isError: true } }),
      ev('tool/call', { turn: 1, step: 1, callId: 'c3', name: 'skill', arguments: JSON.stringify({ name: long }) }),
      ev('tool/result', { turn: 1, step: 1, message: { toolCallId: 'c2', isError: true } }),
    ])
    const v = view(s)
    const d = v.recent.find((r) => r.t === 'dispatch')
    expect(d.role).toHaveLength(120)
    expect(d.label).toHaveLength(120)
    expect(v.recent.find((r) => r.t === 'error').name).toHaveLength(120)
    expect(v.skills[0].name).toHaveLength(120)
    expect(s.pending.map((p) => p[0].length).every((n) => n <= 120)).toBe(true) // callId 截断后照样能对上结果
    expect(JSON.stringify(s).length).toBeLessThan(5000) // 事件载荷 60KB×4，状态远小于它
    expect(() => activityStateSchema.parse(s)).not.toThrow()
  })

  test('view（旧）：同一状态同一对象', () => {
    const s = fold([ev('turn/start', { turn: 1 }), ev('tool/call', { turn: 1, step: 1, callId: 'c1', name: 'read', arguments: '{}' })])
    const v1 = view(s)
    expect(view(s)).toBe(v1)
    expect(v1.pending).toBeUndefined()
    expect(s.pending).toEqual([['c1', 'read']])
    const s2 = apply(s, ev('user/message', {}))
    expect(s2).toBe(s)
    const s3 = apply(s, ev('step/start', { turn: 1, step: 2 }))
    expect(view(s3)).not.toBe(v1)
  })

  test('定义：key / stateVersion / init 可过 schema / wire.summary=false / 视图可过 viewSchema', () => {
    const d = activityProjectionDefinition()
    expect(d.key).toBe('omdActivity')
    expect(d.stateVersion).toBe(1)
    expect(d.wire.summary).toBe(false)
    const s0 = d.init({}, 0)
    expect(() => d.stateSchema.parse(s0)).not.toThrow()
    expect(() => d.wire.viewSchema.parse(d.wire.view(s0))).not.toThrow()
  })
})

describe('一条确定的会话剧本', () => {
  const script = [
    ev('permission/preset', {}, 1),
    ev('turn/start', { turn: 1 }, 10),
    ev('step/start', { turn: 1, step: 1 }, 11),
    ev('tool/call', { turn: 1, step: 1, callId: 'c1', name: 'read', arguments: '{"file_path":"a.js"}' }, 12),
    ev('tool/result', { turn: 1, step: 1, message: { toolCallId: 'c1', isError: true }, error: { name: 'ENOENT', code: 'X' } }, 13),
    ev('tool/call', { turn: 1, step: 1, callId: 'c2', name: 'omd_delegate', arguments: JSON.stringify({ role: 'omd-agent-explore', tier: 'low', name: 'smoke-1', prompt: 'x' }) }, 14),
    ev('tool/call', { turn: 1, step: 1, callId: 'c3', name: 'skill', arguments: JSON.stringify({ name: 'hud' }) }, 15),
    ev('tool/call', { turn: 1, step: 1, callId: 'c4', name: 'pwsh', arguments: '{}' }, 16),
    ev('tool/result', { turn: 1, step: 1, message: { toolCallId: 'c4' } }, 17),
    ev('tool/result', { turn: 1, step: 1, message: { toolCallId: 'zzz', isError: true } }, 18), // 对不上 callId 的错误
    ev('approval/asked', { id: 'a1', toolName: 'pwsh' }, 19),
    ev('llm/retry', { retryId: 'r1', turn: 1, step: 1, retry: 2 }, 20),
    ev('command/run', { commandId: 'k1', name: 'omd-doctor' }, 21),
    ev('compaction/start', { compactionId: 'p1', turn: 1 }, 22),
    ev('turn/end', { turn: 1, reason: { kind: 'completed' } }, 23),
    ev('turn/start', { turn: 2 }, 30),
    ev('step/start', { turn: 2, step: 1 }, 31),
    ev('turn/end', { turn: 2, reason: { kind: 'blocked' } }, 32),
  ]
  const s = fold(script)
  const v = view(s)

  test('轮次桶：调用按种类、步骤、错误、委派、技能、压缩、审批、重试逐一入账', () => {
    expect(v.turns.map((b) => b.turn)).toEqual([1, 2])
    const b1 = v.turns[0]
    expect(b1.calls).toEqual({ files: 1, shell: 1, omd: 0, web: 0, other: 0 })
    expect(b1).toMatchObject({ start: 10, end: 23, endKind: 'completed', steps: 1, errors: 2, dispatches: 1, compactions: 1, approvals: 1, retries: 1, skills: 1 })
    expect(v.turns[1]).toMatchObject({ start: 30, end: 32, endKind: 'blocked', steps: 1 })
  })

  test('旗标（recent）：委派带角色/档位/名字，错误带回调用名（对不上的为 null），异常收尾带原因', () => {
    const pick = (t) => v.recent.filter((r) => r.t === t)
    expect(pick('dispatch')).toEqual([{ t: 'dispatch', at: 14, turn: 1, step: 1, name: null, kind: null, tier: 'low', role: 'omd-agent-explore', label: 'smoke-1', n: null }])
    expect(pick('error').map((r) => r.name)).toEqual(['read', null])
    expect(pick('skill')).toEqual([{ t: 'skill', at: 15, turn: 1, step: 1, name: 'hud', kind: null, tier: null, role: null, label: null, n: null }])
    expect(pick('approval')[0].name).toBe('pwsh')
    expect(pick('retry')[0].n).toBe(2)
    expect(pick('cmd')[0].name).toBe('omd-doctor')
    expect(pick('compaction')).toHaveLength(1)
    expect(pick('end')).toEqual([{ t: 'end', at: 32, turn: 2, step: null, name: null, kind: 'blocked', tier: null, role: null, label: null, n: null }])
  })

  test('技能计数、总账、关联账本（成功结果会销账）', () => {
    expect(v.skills).toEqual([{ name: 'hud', n: 1, lastAt: 15 }])
    expect(v.totals).toEqual({ calls: 3, errors: 2, dispatches: 1 }) // calls 不含委派
    expect(s.pending).toEqual([['c2', 'omd_delegate'], ['c3', 'skill']]) // c1 / c4 已结；zzz 从未入账
    expect(() => activityStateSchema.parse(s)).not.toThrow()
    expect(() => activityViewSchema.parse(v)).not.toThrow()
  })

  test('畸形载荷不炸：无 time、无 data、arguments 不是 JSON', () => {
    const s2 = fold([
      { type: 'turn/start' },
      { type: 'tool/call', data: { name: 'omd_delegate', arguments: 'not json' } },
      { type: 'tool/call', data: { callId: 'c9', name: 'skill', arguments: 42 } },
      { type: 'tool/result', data: { message: null } },
      { type: 'tool/result', data: { message: { isError: true } } },
      { type: 'compaction/start', data: { turn: null } },
    ])
    expect(() => activityStateSchema.parse(s2)).not.toThrow()
    const v2 = view(s2)
    expect(v2.turns).toHaveLength(1)
    expect(v2.turns[0]).toMatchObject({ turn: 0, dispatches: 1, skills: 1, errors: 1, compactions: 1 })
    expect(v2.skills[0].name).toBe('?')
    expect(v2.recent.find((r) => r.t === 'dispatch')).toMatchObject({ role: null, tier: null, label: null })
  })
})

describe('性质：随机事件序列', () => {
  test('有界：轮次桶 ≤ 24、recent ≤ 64、技能 ≤ 32、关联账本 ≤ 64；且总能过 schema', () => {
    const rand = rng(20261212)
    for (let k = 0; k < 1000; k++) {
      const s = fold(randomSequence(rand, 20 + Math.floor(rand() * 400)))
      expect(s.turns.length).toBeLessThanOrEqual(LIMITS.turns)
      expect(s.recent.length).toBeLessThanOrEqual(LIMITS.recent)
      expect(s.skills.length).toBeLessThanOrEqual(LIMITS.skills)
      expect(s.pending.length).toBeLessThanOrEqual(LIMITS.pending)
      expect(() => activityStateSchema.parse(s)).not.toThrow()
    }
  })

  test('重放幂等：同一事件序列从初始状态折两次深等；逐事件 fold 与一次性 fold 等价', () => {
    const rand = rng(99)
    for (let k = 0; k < 300; k++) {
      const seq = randomSequence(rand, 120)
      expect(fold(seq)).toEqual(fold(seq))
      const s = seq.reduce((st, e) => apply(st, e), initialState())
      expect(s).toEqual(fold(seq))
    }
  })

  test('守恒：桶内调用 + 委派 + 技能之和 = tool/call 事件数；总账的调用数不含委派；错误数 = 失败结果数', () => {
    const rand = rng(4242)
    for (let k = 0; k < 1000; k++) {
      const seq = randomSequence(rand, 150)
      // 轮次不超过 24（否则最老的桶被裁掉，守恒只在不裁剪时成立）
      const turns = seq.filter((e) => e.type === 'turn/start').length
      if (turns > LIMITS.turns - 2) continue
      const s = fold(seq)
      const calls = seq.filter((e) => e.type === 'tool/call')
      const inBuckets = s.turns.reduce((a, b) => a + CALL_KINDS.reduce((x, kind) => x + b.calls[kind], 0) + b.dispatches + b.skills, 0)
      expect(inBuckets).toBe(calls.length)
      const delegates = calls.filter((e) => e.data.name === 'omd_delegate').length
      expect(s.totals.calls).toBe(calls.length - delegates)
      expect(s.totals.dispatches).toBe(delegates)
      const failed = seq.filter((e) => e.type === 'tool/result' && (e.data.error != null || e.data.message.isError === true))
      expect(s.totals.errors).toBe(failed.length)
    }
  })

  test('错误总能对上调用名：对得上的用名字，对不上的为 null，绝不张冠李戴', () => {
    const rand = rng(5)
    for (let k = 0; k < 500; k++) {
      const seq = randomSequence(rand, 200)
      const names = new Map(seq.filter((e) => e.type === 'tool/call').map((e) => [e.data.callId, e.data.name]))
      const s = fold(seq)
      for (const r of view(s).recent.filter((x) => x.t === 'error')) {
        if (r.name !== null) expect([...names.values()]).toContain(r.name)
        expect(r.name === null || typeof r.name === 'string').toBe(true)
      }
    }
  })
})
