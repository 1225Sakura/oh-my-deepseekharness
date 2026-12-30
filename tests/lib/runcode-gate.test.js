// tests/lib/runcode-gate.test.js
// Phase 3 / STRUCT-002：S10 run_code erasable-syntax 质量门的独立模块契约与 defend 组合回归。
import { readFileSync } from 'node:fs'
import { test, expect } from 'vitest'
import {
  RUNCODE_ERASABLE_CODE, RUNCODE_TOOL_NAMES, RUNCODE_DEFAULT_TIER, RUNCODE_DEFAULT_TIERS,
  erasableSyntaxAvailable, checkErasableSyntax, runcodeTier, runcodeDetection, runcodeGateDenial, registerRuncodeGate,
} from '../../lib/runcode-gate.js'
import { registerDefend, tierFor } from '../../lib/defend.js'

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const runCode = (code, name = 'run_code') => ({ name, arguments: { code } })
const fakeCtx = () => {
  const guards = [], warns = []
  return {
    guards, warns,
    ctx: {
      tools: { register() {}, guard(g) { guards.push(g); return () => { guards.disposed = (guards.disposed ?? 0) + 1 } } },
      on() { return () => {} },
      logger: { warn(m) { warns.push(m) } },
    },
  }
}

test('STRUCT-002 结构边界：S10 实现只在独立 runcode-gate.js；defend 不含 node:module/stripTypeScriptTypes/本地检测器', () => {
  const gate = src('../../lib/runcode-gate.js')
  const defend = src('../../lib/defend.js')
  expect(gate).toContain("from 'node:module'")
  expect(gate).not.toContain('./defend.js')
  expect(gate).not.toContain('DESTRUCTIVE_PATTERNS')
  expect(gate).toContain('export function registerRuncodeGate')
  expect(gate).toContain('export function runcodeDetection')
  expect(defend).toContain("from './runcode-gate.js'")
  expect(defend).not.toContain('stripTypeScriptTypes')
  expect(defend).not.toContain('nodeModule')
  expect(defend).not.toContain('const runcodeDetection =')
  expect(defend).toContain('registerRuncodeGate(ctx')
})

test('独立默认契约：S10 常量、默认 tier=block、默认表仅属 S10；runcodeTier 与 defend.tierFor 对该 code 等价', () => {
  expect(RUNCODE_ERASABLE_CODE).toBe('runcode.erasable')
  expect(RUNCODE_TOOL_NAMES).toEqual(['run_code'])
  expect(RUNCODE_DEFAULT_TIER).toBe('block')
  expect(RUNCODE_DEFAULT_TIERS).toEqual({ [RUNCODE_ERASABLE_CODE]: 'block' })
  for (const ov of [{}, { [RUNCODE_ERASABLE_CODE]: 'ask' }, { 'runcode.': 'allow' }, { 'inject.': 'block' }, { [RUNCODE_ERASABLE_CODE]: 'allow', 'runcode.': 'block' }]) {
    expect(runcodeTier(ov)).toBe(tierFor(RUNCODE_ERASABLE_CODE, ov))
  }
  expect(runcodeTier()).toBe('block')
  expect(runcodeTier({ [RUNCODE_ERASABLE_CODE]: 'ask' })).toBe('ask')
  expect(runcodeTier({ 'runcode.': 'allow' })).toBe('allow')
  expect(runcodeTier({ 'inject.': 'block' })).toBe('block')
})

test('checkErasableSyntax（独立调用）：四种不可擦除形态拒绝；普通类型/satisfies 放行；解析器非本规则错误 fail-open', () => {
  expect(erasableSyntaxAvailable()).toBe(true)
  for (const code of ['enum E { A }', 'namespace N { export const x = 1 }', 'class C { constructor(private x: number) {} }', 'import fs = require("node:fs")']) {
    const r = checkErasableSyntax(code)
    expect(r.status).toBe('blocked')
    expect(r.code).toBe(RUNCODE_ERASABLE_CODE)
    expect(r.msg).toContain('erasable TypeScript')
  }
  for (const code of ['const x: number = 1', 'const y = { a: 1 } satisfies Record<string, number>', 'await tools.pwsh({ description: "x", command: "y" })', '', undefined, 42, 'const x = ;']) {
    expect(checkErasableSyntax(code).status).toBe('ok')
  }
})

test('runcodeDetection：仅 run_code 的 blocked 形态产出台账项；tier 遵循精确/前缀覆盖', () => {
  expect(runcodeDetection(runCode('enum E { A }'))).toMatchObject({ seam: 'pre-execute', code: RUNCODE_ERASABLE_CODE, tier: 'block', tool: 'run_code' })
  expect(runcodeDetection(runCode('enum E { A }'), { [RUNCODE_ERASABLE_CODE]: 'ask' }).tier).toBe('ask')
  expect(runcodeDetection(runCode('enum E { A }'), { 'runcode.': 'allow' }).tier).toBe('allow')
  expect(runcodeDetection(runCode('const x: number = 1'))).toBeNull()
  expect(runcodeDetection(runCode('const x = ;'))).toBeNull()
  expect(runcodeDetection(runCode('enum E { A }', 'pwsh'))).toBeNull()
  expect(runcodeDetection(null)).toBeNull()
})

test('runcodeGateDenial：纯同步决策——默认 enforce+block 拒绝；非 enforce/ask/allow 覆盖一律 abstain；非 run_code 或无 code 放行', () => {
  const bad = runCode('enum E { A }')
  expect(runcodeGateDenial(bad)).toContain('erasable TypeScript')
  expect(runcodeGateDenial(bad, { enforce: false })).toBeUndefined()
  expect(runcodeGateDenial(bad, { tiers: { [RUNCODE_ERASABLE_CODE]: 'ask' } })).toBeUndefined()
  expect(runcodeGateDenial(bad, { tiers: { 'runcode.': 'allow' } })).toBeUndefined()
  expect(runcodeGateDenial(runCode('const x: number = 1'))).toBeUndefined()
  expect(runcodeGateDenial(runCode('const x = ;'))).toBeUndefined()
  expect(runcodeGateDenial(runCode('enum E { A }', 'pwsh'))).toBeUndefined()
  expect(runcodeGateDenial(null)).toBeUndefined()
})

test('registerRuncodeGate 可独立使用：注册一个 guard；enforce=false abstain；tier=ask/allow 放行；dispose 转调宿主 disposer', () => {
  const a = fakeCtx()
  const h = registerRuncodeGate(a.ctx)
  expect(h.registered).toBe(true)
  expect(h.available).toBe(true)
  expect(a.guards).toHaveLength(1)
  expect(typeof a.guards[0](runCode('enum E { A }'))).toBe('string')
  expect(a.guards[0](runCode('enum E { A }'))).toContain('erasable TypeScript')
  expect(a.guards[0](runCode('namespace N { export const x = 1 }', 'run_code'))).toBeTruthy()
  expect(a.guards[0](runCode('const x: number = 1'))).toBeUndefined()
  expect(a.guards[0]({ name: 'run_code', arguments: {} })).toBeUndefined()
  expect(a.guards[0]({})).toBeUndefined()
  h.dispose()
  expect(a.guards.disposed).toBe(1)
  const b = fakeCtx()
  const hb = registerRuncodeGate(b.ctx, { enforce: false, tiers: { [RUNCODE_ERASABLE_CODE]: 'ask' } })
  expect(hb.registered).toBe(true)
  expect(b.guards[0](runCode('enum E { A }'))).toBeUndefined()
  const c = fakeCtx()
  const hc = registerRuncodeGate(c.ctx, { tiers: { [RUNCODE_ERASABLE_CODE]: 'ask' } })
  expect(hc.registered).toBe(true)
  expect(c.guards[0](runCode('enum E { A }'))).toBeUndefined()
})

test('registerRuncodeGate：旧宿主无 guard → registered=false 不抛错；guard 注册抛错 → warn 且放行/可 dispose', () => {
  const noGuard = { tools: {}, on() { return () => {} }, logger: { warn() {} } }
  const h0 = registerRuncodeGate(noGuard)
  expect(h0.registered).toBe(false)
  expect(h0.available).toBe(true)
  expect(() => h0.dispose()).not.toThrow()
  const nullGuard = registerRuncodeGate({ tools: { guard() { return null } } })
  expect(nullGuard.registered).toBe(false) // 与拆出前 guardDispose !== null 的 registered 判据一致
  expect(() => nullGuard.dispose()).not.toThrow()
  const warns = []
  const broken = { tools: { guard() { throw new Error('boom') } }, logger: { warn(m) { warns.push(m) } } }
  const h1 = registerRuncodeGate(broken)
  expect(h1.registered).toBe(false)
  expect(warns.join('\n')).toContain('run_code 预检 guard 注册失败')
  expect(() => h1.dispose()).not.toThrow()
})

test('defend 组合保持现行行为：monitor 注册 guard 且台账记 S10；enforce 拒绝；dispose 同时释放 guard 与监听；旧导出仍可用', async () => {
  const a = fakeCtx()
  const handlers = {}
  const ctx = { ...a.ctx, on(ev, fn) { handlers[ev] = fn; return () => {} } }
  const h = registerDefend(ctx, d => d, { config: { defend: { mode: 'monitor' } } })
  expect(h.runcodeGuard).toEqual({ registered: true, available: true })
  expect(a.guards).toHaveLength(1)
  expect(a.guards[0](runCode('enum E { A }'))).toBeUndefined()
  let nexted = false
  await handlers['tools/pre-execute'](runCode('enum E { A }'), () => { nexted = true })
  expect(nexted).toBe(true)
  expect(h.ledger.stats.byCode[RUNCODE_ERASABLE_CODE]).toBe(1)
  expect(h.ledger.items[0]).toMatchObject({ seam: 'pre-execute', code: RUNCODE_ERASABLE_CODE, tier: 'block', tool: 'run_code' })
  h.dispose()
  expect(a.guards.disposed).toBe(1)
  const e = fakeCtx()
  const eh = registerDefend(e.ctx, d => d, { config: { defend: { mode: 'enforce' } } })
  expect(typeof e.guards[0](runCode('enum E { A }'))).toBe('string')
  expect(e.guards[0](runCode('enum E { A }', 'pwsh'))).toBeUndefined()
  expect(eh.report().recent).toEqual([]) // guard 拒绝不写台账；台账由 pre-execute 记（宿主按序先跑监听器）
})
