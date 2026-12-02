// tests/compat/commands-followup.test.js
// 缺口 2：omd 自身注入 kind:'user' 与人类输入撞车的回归。
// 0.9.1 前 lib/commands.js 以 source:{kind:'user'} 注入 /omd-doctor、/omd-cancel 追问——而宿主把
// kind==='user' 当作「宿主鉴证的人类输入」（dsh-tool-goal requireDirectHuman：create_goal /
// update_goal(edit|pause|resume) 都要求本轮存在这样的 user/message）。插件以 'user' 注入 = 伪造人类授权；
// 同时 keyword-hook 扫描面只认 'user'，追问文案里的触发词本会自激预写（0.9.1 前靠文案恰好不含触发词侥幸）。
// 修复：追问改用专属 producer kind（lib/sources.js COMMAND_SOURCE）；goal 暂停改由命令层直接执行
//（invocation = 人类直接动作，宿主 /goal pause 同款权威路径），不再借追问轮伪造人类轮次。
import { test, expect, describe, vi } from 'vitest'
import { loadV4Oracle, loadHostModule } from '../helpers/host-oracle.mjs'
import { registerCommands, pauseGoalDirectly } from '../../lib/commands.js'
import { registerKeywordHook } from '../../lib/hook.js'
import { COMMAND_SOURCE } from '../../lib/sources.js'

const oracle = await loadV4Oracle()
const fakeCreateUserMessage = (msg) => msg

function makeCtx(extra = {}) {
  const registered = []
  const ctx = { commands: { register: (def) => { registered.push(def); return () => {} } }, ...extra }
  return { ctx, registered }
}
function fakeGoals(current, { pauseError } = {}) {
  const calls = []
  return {
    calls,
    service: {
      get: (agent) => { calls.push(['get', agent]); return current },
      pause: (agent, ref) => { calls.push(['pause', agent, ref]); if (pauseError) throw pauseError; return { ...current, phase: 'paused' } },
    },
  }
}

const byName = (registered, n) => registered.find(c => c.name === n)

describe('追问 source kind：专属 producer kind，绝不是 user', () => {
  test('/omd-cancel 与 /omd-doctor 异常路径的 followup 都携带 { kind: COMMAND_SOURCE }', async () => {
    const { ctx, registered } = makeCtx()
    await registerCommands(ctx, fakeCreateUserMessage, { probeReport: { core: { status: 'failure', detail: 'boom' } } })
    const cancelFollowup = vi.fn()
    byName(registered, 'omd-cancel').handler({ rawInput: '', agent: { followup: cancelFollowup } })
    expect(cancelFollowup).toHaveBeenCalledTimes(1)
    expect(cancelFollowup.mock.calls[0][0].source).toEqual({ kind: COMMAND_SOURCE })
    const doctorFollowup = vi.fn()
    await byName(registered, 'omd-doctor').handler({ rawInput: '', agent: { followup: doctorFollowup, session: { header: {} } } })
    expect(doctorFollowup).toHaveBeenCalledTimes(1)
    expect(doctorFollowup.mock.calls[0][0].source).toEqual({ kind: COMMAND_SOURCE })
    for (const fn of [cancelFollowup, doctorFollowup]) {
      const kind = fn.mock.calls[0][0].source.kind
      expect(kind, '不得伪造人类授权').not.toBe('user')
      expect(kind, 'v4 准入：非空且 ≠ plugin').toMatch(/^(?!plugin$).+/)
    }
  })
})

describe('kind:user 撞车回归：真实追问消息进真实 keyword-hook 扫描面 → 零状态写、零注入', () => {
  function harness(createUserMessage) {
    const captured = {}
    const m = new Map()
    const stateTable = { get: k => m.get(k), put: async (k, v) => { m.set(k, v) }, delete: async k => m.delete(k), keys: () => [...m.keys()] }
    const ctx = { on: (name, fn) => { captured[name] = fn }, logger: { info() {}, warn() {} } }
    return { captured, stateTable, ctx }
  }
  test('默认路径（宿主真 createUserMessage）产出的追问消息喂给 hook：next 恰一次、零写、零注入', async () => {
    const createUserMessage = oracle.skip ? fakeCreateUserMessage : (await loadHostModule(oracle.root, 'dsh-llm')).createUserMessage
    const { ctx, registered } = makeCtx()
    await registerCommands(ctx, createUserMessage)
    const followup = vi.fn()
    byName(registered, 'omd-cancel').handler({ rawInput: '', agent: { followup } })
    const followupMsg = followup.mock.calls[0][0]
    expect(followupMsg.role).toBe('user')

    const h = harness()
    await registerKeywordHook(h.ctx, { createUserMessage, config: { stateDir: '.omd' }, stateTable: h.stateTable })
    let nextCalls = 0
    const downstream = { kind: 'enter', messages: [followupMsg] }
    const out = await h.captured['agent/pre-step'](
      { agent: { session: { header: { id: 'sess-COLLIDE', cwd: process.cwd() } } }, messages: [followupMsg] },
      async () => { nextCalls++; return downstream },
    )
    expect(nextCalls).toBe(1)
    expect(out).toBe(downstream) // 无追加
    expect(h.stateTable.keys()).toHaveLength(0)
  })
})

describe('/omd-cancel：goal 暂停在命令层直接执行（宿主 /goal pause 同款路径）', () => {
  test('goals 服务在场且 goal active → 直接 goals.pause(agent, {id, revision})，回显已暂停，追问不再指示 update_goal', async () => {
    const current = { id: 'goal-1', revision: 3, phase: 'active' }
    const goals = fakeGoals(current)
    const { ctx, registered } = makeCtx({ get: (name) => name === 'goals' ? goals.service : undefined })
    await registerCommands(ctx, fakeCreateUserMessage)
    const followup = vi.fn()
    const agent = { followup }
    const r = byName(registered, 'omd-cancel').handler({ rawInput: '', agent })
    expect(r.kind).toBe('success')
    expect(r.text).toContain('已暂停')
    expect(goals.calls).toEqual([['get', agent], ['pause', agent, { id: 'goal-1', revision: 3 }]])
    const payload = JSON.stringify(followup.mock.calls[0][0])
    expect(payload).not.toMatch(/update_goal\(/) // 追问轮无人类授权，不指示模型调 goal 写工具
    expect(payload).toContain('get_goal')
    expect(payload).toContain('state_clear')
  })

  test('附加参数透传：/omd-cancel --force 的 rawInput 原样进追问（技能写的 --force 此前被 handler 丢弃）；无参数则不追加', async () => {
    const { ctx, registered } = makeCtx()
    await registerCommands(ctx, fakeCreateUserMessage)
    const withForce = vi.fn()
    byName(registered, 'omd-cancel').handler({ rawInput: ' --force ', agent: { followup: withForce } })
    const payload = JSON.stringify(withForce.mock.calls[0][0])
    expect(payload).toContain('--force')
    expect(payload).toContain('按 cancel 技能对该参数的语义执行')
    const plain = vi.fn()
    byName(registered, 'omd-cancel').handler({ rawInput: '', agent: { followup: plain } })
    expect(JSON.stringify(plain.mock.calls[0][0])).not.toContain('附加了参数')
  })

  test('goals 服务缺席（ctx.get 抛错或返回 undefined）→ 显式降级文案，追问仍发出', async () => {
    for (const get of [() => undefined, () => { throw new Error('cordis: service not found') }]) {
      const { ctx, registered } = makeCtx({ get })
      await registerCommands(ctx, fakeCreateUserMessage)
      const followup = vi.fn()
      const r = byName(registered, 'omd-cancel').handler({ rawInput: '', agent: { followup } })
      expect(r.text).toContain('goals 服务不可用')
      expect(followup).toHaveBeenCalledTimes(1)
    }
  })

  test('ctx 无 get 面（最小 mock）→ 不抛错、降级文案', async () => {
    const { ctx, registered } = makeCtx()
    await registerCommands(ctx, fakeCreateUserMessage)
    const r = byName(registered, 'omd-cancel').handler({ rawInput: '', agent: { followup: vi.fn() } })
    expect(r.kind).toBe('success')
    expect(r.text).toContain('goals 服务不可用')
  })

  test('pauseGoalDirectly 四态：无 goal / 非 active 无需暂停 / get 抛错 / pause 抛错', () => {
    const agent = {}
    const ctxOf = (service) => ({ get: () => service })
    expect(pauseGoalDirectly(ctxOf(fakeGoals(undefined).service), agent)).toContain('无 goal')
    expect(pauseGoalDirectly(ctxOf(fakeGoals({ id: 'g', revision: 1, phase: 'paused' }).service), agent)).toContain('无需暂停')
    const g = fakeGoals(undefined); g.service.get = () => { throw new Error('not live') }
    expect(pauseGoalDirectly(ctxOf(g.service), agent)).toMatch(/读取失败.*not live/)
    const p = fakeGoals({ id: 'g', revision: 1, phase: 'active' }, { pauseError: new Error('GOAL_INVALID_TRANSITION') })
    expect(pauseGoalDirectly(ctxOf(p.service), agent)).toMatch(/暂停失败.*GOAL_INVALID_TRANSITION/)
    expect(pauseGoalDirectly(ctxOf({ get: () => ({}) }), agent)).toContain('goals 服务不可用') // 无 pause 函数
    expect(pauseGoalDirectly(ctxOf(fakeGoals({ id: 'g', revision: 1, phase: 'active' }).service), null)).toContain('goals 服务不可用')
  })
})

describe.skipIf(oracle.skip)('追问消息过宿主真准入（两道门）', () => {
  test('宿主真 createUserMessage 产出的 /omd-cancel 追问 → restore + row 准入', async () => {
    const { createUserMessage } = await loadHostModule(oracle.root, 'dsh-llm')
    const { ctx, registered } = makeCtx()
    await registerCommands(ctx, createUserMessage)
    const followup = vi.fn()
    byName(registered, 'omd-cancel').handler({ rawInput: '', agent: { followup } })
    oracle.mustAdmit(followup.mock.calls[0][0], '/omd-cancel 追问')
  })
})
