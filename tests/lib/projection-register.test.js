// tests/lib/projection-register.test.js
// omdActivity 的注册接线（lib/projection/register.js + lib/index.js）——hud-cockpit P3.2。
// 真宿主上的端到端证明在 scripts/verify-projection-e2e.mjs（一次性 profile 里 omd 自己注册的投影对客户端可见）；
// 这里钉的是接线的三种反应与「缺席不公告」。
import { test, expect } from 'vitest'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setup, Config } from '../../lib/index.js'
import { registerActivityProjection, SETTLE_TIMEOUT_MS } from '../../lib/projection/register.js'
import { apply, initialState } from '../../lib/projection/activity.js'

function fakeRegistry(opts = {}) {
  const calls = []
  const disposals = []
  return {
    calls, disposals,
    register(def) {
      calls.push(def)
      if (opts.reject) return Promise.reject(new Error('registry said no'))
      return Promise.resolve({ dispose() { disposals.push(def.key) } })
    },
  }
}

async function assetsRoot() {
  const root = await mkdtemp(join(tmpdir(), 'omd-proj-'))
  await mkdir(join(root, 'skills', 'x'), { recursive: true })
  await writeFile(join(root, 'skills', 'x', 'SKILL.zh.md'), '---\nname: x\ndescription: d\n---\nbody\n')
  await mkdir(join(root, 'agents'), { recursive: true })
  await writeFile(join(root, 'agents', 'r.zh.md'), '---\nname: omd-agent-r\ndescription: d\ntier: low\n---\nrole\n')
  return root
}

function mockCtx(extra = {}) {
  const reg = { sections: [], contexts: [], skills: [], commands: [], tools: [], effects: [] }
  const disposers = []
  const ctx = {
    systemPrompt: { section: (s) => reg.sections.push(s), context: (c) => reg.contexts.push(c) },
    skills: { register: (s) => reg.skills.push(s) },
    commands: { register: (c) => reg.commands.push(c) },
    tools: { register: (t) => reg.tools.push(t) },
    storage: { domain: { open: async () => ({ table: () => ({ get() {}, async put() {}, async delete() {} }), async close() {} }) } },
    effect: (fn) => { reg.effects.push(fn); disposers.push(fn()) },
    on: () => {},
    ...extra,
  }
  return { ctx, reg, disposers }
}

test('注册：有注册表 → register 恰好一次；定义的键 / 版本 / 摘要语义正确；句柄经 ctx.effect 托管 dispose', async () => {
  const registry = fakeRegistry()
  const { ctx, disposers } = mockCtx({ sessionProjections: registry })
  const r = registerActivityProjection(ctx)
  expect(r.status).toBe('ok')
  expect(await r.settle()).toEqual({ status: 'ok' })
  expect(registry.calls).toHaveLength(1)
  const def = registry.calls[0]
  expect(def.key).toBe('omdActivity')
  expect(def.stateVersion).toBe(1)
  expect(def.wire.summary).toBe(false)
  expect(typeof def.apply).toBe('function')
  // 这个单元真的能折会话事件（接线的是 lib/projection/activity.js 的折叠本体）
  const s1 = def.apply(def.init({}, 0), { type: 'turn/start', seq: 0, time: 1, data: { turn: 1 } })
  expect(s1.turns).toHaveLength(1)
  expect(s1).not.toBe(def.init({}, 0))
  expect(disposers.length).toBeGreaterThanOrEqual(1)
  for (const d of disposers) if (typeof d === 'function') d()
  await new Promise((r) => setTimeout(r, 0)) // 释放走微任务：等它落定
  expect(registry.disposals).toEqual(['omdActivity'])
})

test('调用方不等 settle() 也不留下未处理拒绝（拒绝处理器在建 promise 时就挂上——宿主 fail-loud 对未处理拒绝是退出进程）', async () => {
  const registry = fakeRegistry({ reject: true })
  const { ctx } = mockCtx({ sessionProjections: registry })
  const seen = []
  const onUnhandled = (e) => seen.push(e)
  process.on('unhandledRejection', onUnhandled)
  try {
    registerActivityProjection(ctx) // 故意不 await settle()
    await new Promise((r) => setTimeout(r, 30)) // 给迟到的拒绝留出窗口
  } finally { process.off('unhandledRejection', onUnhandled) }
  expect(seen).toEqual([])
})

test('注册表永不落定 → settle(timeoutMs) 按失败返回并如实说明「未落定」（调用方不会无限等）', async () => {
  const registry = { register: () => new Promise(() => {}) } // 永不落定
  const { ctx } = mockCtx({ sessionProjections: registry })
  const r = registerActivityProjection(ctx)
  const t0 = Date.now()
  expect(await r.settle(20)).toEqual({ status: 'failure', detail: 'omdActivity 注册在 20ms 内未落定' })
  expect(Date.now() - t0).toBeLessThan(2000)
  expect(SETTLE_TIMEOUT_MS).toBeGreaterThan(0) // 入口用的默认上限
})

test('注册表缺席 → unavailable，不抛、不注册任何 effect（非会话宿主里 omd 照常加载）', () => {
  const { ctx, reg } = mockCtx()
  const r = registerActivityProjection(ctx)
  expect(r.status).toBe('unavailable')
  expect(r.detail).toContain('sessionProjections')
  expect(reg.effects).toHaveLength(0)
})

test('register 被拒 → settle() 报 failure 且带原因；卸载回调不抛', async () => {
  const registry = fakeRegistry({ reject: true })
  const { ctx, disposers } = mockCtx({ sessionProjections: registry })
  const r = registerActivityProjection(ctx)
  expect(await r.settle()).toEqual({ status: 'failure', detail: 'registry said no' })
  expect(() => { for (const d of disposers) if (typeof d === 'function') d() }).not.toThrow()
})

test('setup 接线：宿主有注册表 → probeReport.activityProjection=ok，注册表收到 omdActivity 定义', async () => {
  const registry = fakeRegistry()
  const { ctx } = mockCtx({ sessionProjections: registry })
  const { probeReport } = await setup(ctx, Config.parse({}), { assetsRoot: await assetsRoot(), defineTool: (x) => x })
  expect(probeReport.activityProjection).toEqual({ status: 'ok' })
  expect(registry.calls.map((d) => d.key)).toEqual(['omdActivity'])
})

test('setup 接线：注册表异步拒绝 → probe 记 failure（不是 ok）并告警，不产生未处理拒绝（宿主 fail-loud 对未处理拒绝是退出进程）', async () => {
  const registry = fakeRegistry({ reject: true })
  const warns = []
  const { ctx } = mockCtx({ sessionProjections: registry, logger: { warn: (m) => warns.push(m) } })
  const unhandled = []
  const onUnhandled = (e) => unhandled.push(e)
  process.on('unhandledRejection', onUnhandled)
  try {
    const { probeReport } = await setup(ctx, Config.parse({}), { assetsRoot: await assetsRoot(), defineTool: (x) => x })
    await new Promise((r) => setTimeout(r, 20)) // 给迟到的拒绝留出窗口
    expect(probeReport.activityProjection).toEqual({ status: 'failure', detail: 'registry said no' })
    expect(warns.some((w) => w.includes('omdActivity'))).toBe(true)
    expect(unhandled).toEqual([])
  } finally { process.off('unhandledRejection', onUnhandled) }
})

test('setup 接线：宿主无注册表 → skipped，且运行期协议上下文不把它当降级公告（纯界面能力，模型用不上）', async () => {
  const { ctx, reg } = mockCtx()
  const { probeReport } = await setup(ctx, Config.parse({}), { assetsRoot: await assetsRoot(), defineTool: (x) => x })
  expect(probeReport.activityProjection.status).toBe('skipped')
  const text = reg.contexts[0].text({ agent: { session: { header: { cwd: 'D:/somewhere' } } } })
  expect(typeof text).toBe('string')
  expect(text).not.toContain('activityProjection')
  expect(text).not.toContain('omdActivity')
})

test('折叠本体与注册的定义是同一个函数（接线不会折出另一套账）', async () => {
  const registry = fakeRegistry()
  const { ctx } = mockCtx({ sessionProjections: registry })
  const r = registerActivityProjection(ctx)
  await r.settle() // 注册走微任务：等它落定
  const a = registry.calls[0].apply(initialState(), { type: 'tool/call', seq: 1, time: 5, data: { turn: 1, step: 1, callId: 'c', name: 'read', arguments: '{}' } })
  const b = apply(initialState(), { type: 'tool/call', seq: 1, time: 5, data: { turn: 1, step: 1, callId: 'c', name: 'read', arguments: '{}' } })
  expect(a).toEqual(b)
})
