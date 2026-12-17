// tests/compat/v4-admission.test.js
// 缺口 1：宿主 oracle 测试。omd 注入会话流的每条消息都必须过宿主 session format v4 准入——判定
// 不抄规则，直接调宿主真模块（tests/helpers/host-oracle.mjs）：
//   - 用宿主树里真的 `@deepseek-ai/dsh-llm`.createUserMessage（GUI 实际用的那份）驱动 lib/hook.js 真实代码
//     产出注入消息（不是手搓一个 message 对象）；
//   - 喂宿主 restoreReleasedV4Artifact（恢复期）与 assertV4RowAdmission（写期行）两道门。
// 负对照证明 oracle 真的会红：退役 {kind:'plugin'} 包装与裸字符串 source 都被宿主拒绝。
import { test, expect, describe } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadV4Oracle, loadHostModule } from '../helpers/host-oracle.mjs'
import { registerKeywordHook, HOOK_SOURCE } from '../../lib/hook.js'
import { OMD_SOURCE_KINDS, HOOK_SOURCE as HOOK, COMMAND_SOURCE, LEGACY_HOOK_SOURCE, OMD_SOURCE_PREFIX, isOmdSource, omdSource } from '../../lib/sources.js'

const oracle = await loadV4Oracle()

function fakeCtx() {
  const captured = {}
  const m = new Map()
  const stateTable = { get: k => m.get(k), put: async (k, v) => { m.set(k, v) }, delete: async k => m.delete(k), keys: () => [...m.keys()] }
  const ctx = {
    on: (name, fn) => { captured[name] = fn },
    logger: { info() {}, warn() {} },
  }
  return { ctx, captured, stateTable }
}
const userMsg = text => ({ role: 'user', content: [{ type: 'text', text }], source: { kind: 'user' } })

describe.skipIf(oracle.skip)('宿主真准入 oracle：omd 注入消息过 session format v4 两道门（写期行 + 恢复期）', () => {
  let createUserMessage
  test('前置：宿主可定位，且其 dsh-llm 真模块可加载（0.2.x / 0.3.x 线；具体版本的钉死归 package-peer-range 对真宿主断言）', async () => {
    expect(oracle.version).toMatch(/^0\.(2|3)\./) // 0.3.0 线 2026-12-17 经预飞行纳入
    ;({ createUserMessage } = await loadHostModule(oracle.root, 'dsh-llm'))
    expect(typeof createUserMessage).toBe('function')
  })

  async function hookInjection(prompt) {
    const cwd = await mkdtemp(join(tmpdir(), 'omd-v4-'))
    const { ctx, captured, stateTable } = fakeCtx()
    await registerKeywordHook(ctx, { createUserMessage, config: { stateDir: '.omd' }, stateTable })
    try {
      const out = await captured['agent/pre-step'](
        { agent: { session: { header: { id: 'sess-V4-ORACLE', cwd } } }, messages: [userMsg(prompt)] },
        async () => ({ kind: 'enter', messages: [userMsg(prompt)] }),
      )
      return { cwd, injected: out.messages.at(-1) }
    } finally { await rm(cwd, { recursive: true, force: true }) }
  }

  test('keyword-hook 激活块（explicit 命中，宿主真 createUserMessage 产出）过两道门', async () => {
    const { cwd, injected } = await hookInjection('ralph: 拉起循环')
    expect(injected.role).toBe('user')
    expect(typeof injected.id).toBe('string') // 宿主 createMessage 赋的稳定身份
    expect(injected.source).toEqual({ kind: HOOK_SOURCE })
    const r = oracle.mustAdmit(injected, '激活块', cwd)
    expect(r.rowGate.ok).toBe(true)
    expect(r.restoreGate.ok).toBe(true)
  })

  test('review 行内指引块（injectGuide 路径）同样过两道门', async () => {
    const { cwd, injected } = await hookInjection('帮我做个 code review 好吗')
    expect(injected.content[0].text).toContain('[关键词指引: review]')
    expect(injected.source).toEqual({ kind: HOOK_SOURCE })
    oracle.mustAdmit(injected, '行内指引块', cwd)
  })

  test('omd 全部生产者 kind（含 ≤0.9.1 旧形态）以 { kind } 对象形态过两道门', () => {
    expect(OMD_SOURCE_KINDS).toEqual([HOOK, COMMAND_SOURCE, LEGACY_HOOK_SOURCE])
    for (const kind of OMD_SOURCE_KINDS) {
      const msg = createUserMessage({ content: [{ type: 'text', text: `kind=${kind}` }], source: omdSource(kind) })
      const r = oracle.mustAdmit(msg, `kind=${kind}`)
      expect(r.rowGate.ok && r.restoreGate.ok).toBe(true)
    }
  })

  test('负对照：退役 v3 包装 {kind:"plugin", plugin} 被两道门拒绝，宿主原话固定', () => {
    const msg = createUserMessage({ content: [{ type: 'text', text: 'x' }], source: { kind: 'plugin', plugin: 'oh-my-dsh' } })
    const r = oracle.admits(msg)
    expect(r.rowGate.ok).toBe(false)
    expect(r.restoreGate.ok).toBe(false)
    expect(r.rowGate.error.message).toBe('format v4 message requires a producer-owned source kind')
    expect(r.restoreGate.error.message).toBe('format v4 message requires a producer-owned source kind')
  })

  test('负对照：裸字符串 source（wave-1 缺陷形态）过写期行门、被恢复期门拒——所以两道门都必须测', () => {
    const msg = createUserMessage({ content: [{ type: 'text', text: 'x' }], source: 'oh-my-dsh:keyword-hook' })
    const r = oracle.admits(msg)
    expect(r.rowGate.ok, '写期行准入只拒 {kind:plugin} 对象，裸字符串漏过').toBe(true)
    expect(r.restoreGate.ok).toBe(false)
    expect(r.restoreGate.error.message).toBe('format v4 message requires a producer-owned source kind')
    // mustAdmit 的失败形态：抛出宿主原话（宿主规则变化时测试真的会红）
    expect(() => oracle.mustAdmit(msg, '裸字符串')).toThrow(/宿主 restore 准入拒绝.*producer-owned source kind/)
  })

  test('oracle 会红：同一条 omd 消息把 source 换成 {kind:"plugin"} 后 mustAdmit 抛宿主原话', async () => {
    const { injected } = await hookInjection('ralph: 拉起循环')
    const retired = { ...injected, source: { kind: 'plugin', plugin: 'oh-my-dsh' } }
    expect(() => oracle.mustAdmit(retired, '退役形态')).toThrow(/宿主 row 准入拒绝.*producer-owned source kind/)
  })
})

describe('lib/sources.js 单一来源（纯函数，不依赖宿主）', () => {
  test('生产者 kind 遵循宿主第三方约定 plugin:<name> 家族前缀；旧形态只读识别', () => {
    expect(OMD_SOURCE_PREFIX).toBe('plugin:oh-my-dsh:')
    expect(HOOK).toBe('plugin:oh-my-dsh:keyword-hook')
    expect(COMMAND_SOURCE).toBe('plugin:oh-my-dsh:command-followup')
    expect(LEGACY_HOOK_SOURCE).toBe('oh-my-dsh:keyword-hook')
    expect(HOOK_SOURCE).toBe(HOOK) // hook.js re-export 与单一来源同值
  })
  test('isOmdSource：家族前缀 + 旧形态 → true；user/tool/model/空/非字符串 → false', () => {
    for (const k of [...OMD_SOURCE_KINDS, 'plugin:oh-my-dsh:future-surface']) expect(isOmdSource(k), k).toBe(true)
    for (const k of ['user', 'tool', 'model', 'plugin', 'plugin:file-mount', '', undefined, null, 42, { kind: HOOK }])
      expect(isOmdSource(k), String(k)).toBe(false)
  })
  test('omdSource：只接受 omd kind，产出 { kind } 对象（绝不裸字符串）', () => {
    expect(omdSource(HOOK)).toEqual({ kind: HOOK })
    expect(() => omdSource('user')).toThrow(/不是 omd 生产者 kind/)
    expect(() => omdSource('plugin')).toThrow(/不是 omd 生产者 kind/)
  })
})
