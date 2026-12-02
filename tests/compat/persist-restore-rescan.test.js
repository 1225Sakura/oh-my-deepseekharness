// tests/compat/persist-restore-rescan.test.js
// 缺口 5：「落盘 → 恢复 → 重扫」覆盖。omd 注入的消息会进宿主存档；omd 自己从不读历史，但宿主
// 恢复会话后这些消息仍在消息流里（role=user，source.kind=omd 生产者 kind）。本测试证明：
//   ① omd 注入行以宿主 jsonl 存档形态落盘 → 读回 → 过宿主真准入（头解码 + 行准入 + 恢复准入）；
//   ② 恢复出的 omd 自产消息再进 keyword-hook 扫描面时**惰性**：零状态写、零注入、next() 恰一次
//      ——含 ≤0.9.1 写入历史存档的旧形态 'oh-my-dsh:keyword-hook'，与文案里字面含触发词的最坏情况；
//   ③ 正对照：同样恢复出的人类 user/message 仍会被扫（惰性来自 kind，不是测试夹具失灵）。
import { test, expect, describe, beforeAll } from 'vitest'
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadV4Oracle, loadHostModule } from '../helpers/host-oracle.mjs'
import { registerKeywordHook, renderActivationNotice, isHumanInput } from '../../lib/hook.js'
import { HOOK_SOURCE, COMMAND_SOURCE, LEGACY_HOOK_SOURCE } from '../../lib/sources.js'

const oracle = await loadV4Oracle()

function fakeCtx() {
  const captured = {}
  const m = new Map()
  const stateTable = { get: k => m.get(k), put: async (k, v) => { m.set(k, v) }, delete: async k => m.delete(k), keys: () => [...m.keys()] }
  return { ctx: { on: (name, fn) => { captured[name] = fn }, logger: { info() {}, warn() {} } }, captured, stateTable }
}

/** 落盘：宿主 jsonl 存档形态（头行 + 事件行）；恢复：读回 → 宿主真头解码 + 两道准入门。 */
async function persistAndRestore(message) {
  const dir = await mkdtemp(join(tmpdir(), 'omd-archive-'))
  const file = join(dir, 'session.v4.jsonl')
  const headerRow = { type: 'session', ...oracle.v4Header(dir) }
  const row = oracle.userMessageRow(message, 0)
  await writeFile(file, [JSON.stringify(headerRow), JSON.stringify(row)].join('\n') + '\n', 'utf8')
  // 恢复：逐行解析（与 ~/.dsh/cache/scan-all-archives.mjs checkV4 同款路径）
  const lines = (await readFile(file, 'utf8')).split('\n').filter(l => l.trim())
  oracle.mod.releasedV4SessionFormatCodec.decodeHeader(JSON.parse(lines[0]))
  const events = lines.slice(1).map(l => JSON.parse(l))
  for (const e of events) expect(oracle.rowAdmits(e), '写期行准入').toEqual({ ok: true })
  const restored = oracle.restoreAdmits(events, dir)
  expect(restored, '恢复期准入').toEqual({ ok: true })
  return { dir, events, message: events[0].data }
}

/** 重扫：恢复出的消息作为 pre-step 输入喂给真实 keyword-hook。 */
async function rescan(dir, message, createUserMessage) {
  const { ctx, captured, stateTable } = fakeCtx()
  await registerKeywordHook(ctx, { createUserMessage, config: { stateDir: '.omd' }, stateTable })
  let nextCalls = 0
  const downstream = { kind: 'enter', messages: [message] }
  const out = await captured['agent/pre-step'](
    { agent: { session: { header: { id: 'sess-RESTORED', cwd: dir } } }, messages: [message] },
    async () => { nextCalls++; return downstream },
  )
  // 每次 rescan 用全新域表：任何键都是状态写（stateKey 会对 cwd 归一化，不能按原串过滤）
  return { out, nextCalls, downstream, stateWrites: stateTable.keys() }
}

describe.skipIf(oracle.skip)('落盘 → 恢复 → 重扫：omd 注入行过宿主真准入且恢复后惰性', () => {
  let createUserMessage
  beforeAll(async () => { ({ createUserMessage } = await loadHostModule(oracle.root, 'dsh-llm')) })

  test('① 新形态激活块（真实 hook 产出）落盘恢复后：过准入、重扫零状态写零注入', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'omd-live-'))
    const { ctx, captured, stateTable } = fakeCtx()
    await registerKeywordHook(ctx, { createUserMessage, config: { stateDir: '.omd' }, stateTable })
    const human = createUserMessage({ content: [{ type: 'text', text: 'cancelomd' }], source: { kind: 'user' } })
    const out = await captured['agent/pre-step'](
      { agent: { session: { header: { id: 'sess-LIVE', cwd } } }, messages: [human] },
      async () => ({ kind: 'enter', messages: [human] }),
    )
    await rm(cwd, { recursive: true, force: true })
    const injected = out.messages.at(-1)
    expect(injected.source).toEqual({ kind: HOOK_SOURCE })
    expect(injected.content[0].text).toContain('[MAGIC KEYWORD: cancel]')

    const { dir, message } = await persistAndRestore(injected)
    try {
      expect(message.source).toEqual({ kind: HOOK_SOURCE })
      const r = await rescan(dir, message, createUserMessage)
      expect(r.nextCalls).toBe(1)
      expect(r.out).toBe(r.downstream) // 原样直通（同一引用）
      expect(r.stateWrites).toHaveLength(0)
    } finally { await rm(dir, { recursive: true, force: true }) }
  })

  test('② 历史存档旧形态 oh-my-dsh:keyword-hook（≤0.9.1 写入）：过准入、重扫惰性', async () => {
    // 文案用真实激活块渲染函数复刻 0.9.1 形态
    const text = renderActivationNotice({
      entry: { target: 'ralph', trigger: 'ralph', intent: 'explicit' },
      sessionId: 'sess-OLD', updatedAt: new Date().toISOString(),
    })
    const legacy = createUserMessage({ content: [{ type: 'text', text }], source: { kind: LEGACY_HOOK_SOURCE } })
    const { dir, message } = await persistAndRestore(legacy)
    try {
      const r = await rescan(dir, message, createUserMessage)
      expect(r.nextCalls).toBe(1)
      expect(r.stateWrites).toHaveLength(0)
      expect(r.out).toBe(r.downstream) // 无追加
    } finally { await rm(dir, { recursive: true, force: true }) }
  })

  test('③ 命令追问 kind 且文案字面含触发词 cancelomd（最坏情况）：过准入、惰性来自 kind 而非文案', async () => {
    const worst = createUserMessage({ content: [{ type: 'text', text: '回归用例引用：cancelomd / stopomd / ralph: 不该武装' }], source: { kind: COMMAND_SOURCE } })
    const { dir, message } = await persistAndRestore(worst)
    try {
      const r = await rescan(dir, message, createUserMessage)
      expect(r.nextCalls).toBe(1)
      expect(r.stateWrites).toHaveLength(0)
      expect(r.out).toBe(r.downstream)
    } finally { await rm(dir, { recursive: true, force: true }) }
  })

  test('④ 正对照：同样恢复出的人类 user/message（kind=user）仍被扫描并预写——夹具是活的', async () => {
    const human = createUserMessage({ content: [{ type: 'text', text: 'cancelomd' }], source: { kind: 'user' } })
    const { dir, message } = await persistAndRestore(human)
    try {
      const r = await rescan(dir, message, createUserMessage)
      expect(r.nextCalls).toBe(1)
      expect(r.stateWrites.length, '人类输入恢复后重扫仍预写').toBeGreaterThan(0)
      expect(r.out.messages).toHaveLength(2) // 下游 1 条 + 注入激活块
      expect(r.out.messages.at(-1).source).toEqual({ kind: HOOK_SOURCE })
    } finally { await rm(dir, { recursive: true, force: true }) }
  })
})

describe('isHumanInput 白名单（纯函数）', () => {
  const mk = kind => ({ role: 'user', content: [{ type: 'text', text: 'cancelomd' }], source: { kind } })
  test('只有 kind=user 且非 omd 自产才算人类输入', () => {
    expect(isHumanInput(mk('user'))).toBe(true)
    for (const k of [HOOK_SOURCE, COMMAND_SOURCE, LEGACY_HOOK_SOURCE, 'plugin:oh-my-dsh:whatever', 'tool', 'model', 'subagent-settled', undefined])
      expect(isHumanInput(mk(k)), String(k)).toBe(false)
    expect(isHumanInput({ role: 'user', content: [] })).toBe(false)
    expect(isHumanInput(undefined)).toBe(false)
  })
})
