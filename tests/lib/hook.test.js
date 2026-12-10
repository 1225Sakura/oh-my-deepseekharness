// tests/lib/hook.test.js
// M3 c2-impl 验收（台账 m3-advance S9 逐条落槽）：
// C2 链路：确定性关键词检测（keywords.js 单一来源，零 LLM）→ 命中 → 模式状态写入 → state_read 实现读回一致
// C3 未命中 prompt 零成本直通（无状态写入、无注入）
// 监听器契约：每路径恰一次 next()、自身绝不抛错（写失败/会话锚缺失直通）
import { test, expect } from 'vitest'
import { stateKey } from '../../lib/state-domain.js'
import { projectKey } from '../../lib/memory.js'
const TABLE = (() => { const m = new Map(); return { get: k => m.get(k), put: async (k, v) => { m.set(k, v) }, delete: async k => m.delete(k), keys: () => [...m.keys()] } })()
const noStateWrites = cwd => expect(TABLE.keys().filter(k => k.startsWith(projectKey(cwd)))).toHaveLength(0)
import { join } from 'node:path'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import {
  stripNonActivating, detectKeyword, buildArmedState,
  writeModeState, readBackViaStateRead, renderActivationNotice, registerKeywordHook, LOOKOUT_TARGETS, HOOK_SOURCE, renderGuideNotice,
} from '../../lib/hook.js'

async function tmpWorkdir() {
  return await mkdtemp(join(tmpdir(), 'omd-hook-test-'))
}

// ---- 确定性关键词检测（零 LLM；注册表单一来源）----
test('detectKeyword：explicit 锚定形态命中（B1：返回带 hook 策略）', () => {
  expect(detectKeyword('用 ralph 做个任务')).toMatchObject({ target: 'ralph', trigger: 'ralph', intent: 'explicit', hook: { arm: true, match: 'anchored' } })
  expect(detectKeyword('ralph: 拉起循环')).toMatchObject({ target: 'ralph', hook: { arm: true } })
})

test('w-P1-2：deep-interview/ai-slop-cleaner 武装后句首命中、非句首解释性提及仍直通', () => {
  // 武装面：句首调用（含中文触发词）→ messageStart 命中
  expect(detectKeyword('深度访谈 这个需求')).toMatchObject({ target: 'deep-interview', hook: { arm: true, match: 'messageStart' } })
  expect(detectKeyword('deep interview 这个需求')).toMatchObject({ target: 'deep-interview', hook: { arm: true, match: 'messageStart' } })
  expect(detectKeyword('deslop 这个文件')).toMatchObject({ target: 'ai-slop-cleaner', hook: { arm: true, match: 'messageStart' } })
  // 守卫面：非句首/解释性提及不武装（S3 同款疑问守卫兜底）
  expect(detectKeyword('帮我深度访谈一下这个需求')).toBeNull()
  expect(detectKeyword('如何使用 deslop？')).toBeNull()
  expect(detectKeyword('什么是 ai-slop')).toBeNull()
})

test('S3 messageStart：autopilot 句首调用武装（含中文触发词）', () => {
  for (const t of ['autopilot 帮我做一个 demo', '帮我做一个落地页', '帮我实现一个 todo 应用', '全自动 重构这个模块', 'full auto build me a CLI'])
    expect(detectKeyword(t), t).toMatchObject({ target: 'autopilot', intent: 'natural', hook: { arm: true, match: 'messageStart' } })
})

test('S3 messageStart：解释性/疑问/非句首提及不武装', () => {
  for (const t of ['如何使用 autopilot？', 'autopilot 怎么用？', 'autopilot 是什么', '什么是 autopilot', '上文说 autopilot 怎样', '它能 autopilot 吗', 'autopilot 真的好用吗'])
    expect(detectKeyword(t), t).toBeNull()
})

test('detectKeyword：多词命中按注册表数组序（cancel 独占优先）', () => {
  const hit = detectKeyword('先 autopilot 一下，不对，cancelomd')
  expect(hit.target).toBe('cancel')
  expect(hit.trigger).toBe('cancelomd')
})

test('detectKeyword：未命中返回 null；退役词不触发（吞掉）', () => {
  expect(detectKeyword('普通任务，没有任何触发词')).toBeNull()
  expect(detectKeyword('ultrawork 这种退役词不触发')).toBeNull()
})

test('detectKeyword：代码块/行内代码/URL 内触发词确定性免疫', () => {
  expect(detectKeyword('看这个例子：\n```\nralph\n```\n就是这样')).toBeNull()
  expect(detectKeyword('配置键是 `ralph` 字面量')).toBeNull()
  expect(detectKeyword('文档在 https://example.com/ralph-docs 页面')).toBeNull()
})

test('detectKeyword：裸词/解释性提及/回显块不激活（B1 核心）', () => {
  expect(detectKeyword('什么是 ralph 模式？')).toBeNull()
  expect(detectKeyword('看这段回显 [RALPH LOOP - ITERATION 3] 就继续了')).toBeNull()
  expect(detectKeyword('历史注入 [MAGIC KEYWORD: ralph] 也别再自激')).toBeNull()
  // B1 复审具名钉：解释性问句（否定前导守卫，窗口含边界字符）
  expect(detectKeyword('如何使用 ralph？')).toBeNull()
  expect(detectKeyword('怎么用 wiki 查一下？')).toBeNull()
  // B1 复审具名钉：CJK 引用形态（排除集含「」等全角引号）
  expect(detectKeyword('「用 ralph 做」这种引用形态不武装')).toBeNull()
  expect(detectKeyword('帮我做个 code review 好吗')).toMatchObject({ target: 'review', hook: { injectGuide: true, arm: false } })
})

test('detectKeyword：tdd 键 review 同形态（injectGuide 注入，不武装状态；P1-W2-#8）', () => {
  expect(detectKeyword('这段逻辑用 tdd 写')).toMatchObject({ target: 'tdd', hook: { injectGuide: true, arm: false } })
  expect(detectKeyword('按 TDD 模式来一遍')).toMatchObject({ target: 'tdd', trigger: 'TDD 模式', intent: 'natural' })
  // 退役词口径回归：tdd 不是退役词（与 ultrawork 区分）
  expect(detectKeyword('ultrawork')).toBeNull()
})

test('行内指引第二句按目标分流，且只点名 omd 已发售技能（2026-12-10 评估轮：旧文案对 review/tdd 共用一句，点名了全仓不存在的上游技能）', () => {
  const tdd = renderGuideNotice({ entry: { target: 'tdd', intent: 'natural' } })
  const review = renderGuideNotice({ entry: { target: 'review', intent: 'natural' } })
  expect(tdd).toContain('[关键词指引: tdd]')
  expect(tdd).toContain('先约定接缝与期望值来源，再写第一个会红的测试。')
  expect(tdd).not.toContain('评审')
  expect(review).toContain('评审发现先取证再下结论')
  expect(review).not.toContain('接缝')
  for (const text of [tdd, review]) {
    expect(text).not.toMatch(/receiving-code-review|requesting-code-review/) // 上游技能名，omd 零命中
    expect(text.split('\n')).toHaveLength(2)
  }
  // 没有专属提示的目标只给第一句；原型键（constructor/toString）不得被当成目标命中（Map 查表）
  const plain = renderGuideNotice({ entry: { target: 'ai-slop-cleaner', intent: 'natural' } })
  expect(plain.split('\n')[1]).toMatch(/对应 skill。$/)
  expect(renderGuideNotice({ entry: { target: 'constructor', intent: 'natural' } }).split('\n')[1]).toMatch(/对应 skill。$/)
})

// ---- 刻板审查回归（报告二：守卫跨行误杀，verifier 实测复现后修复）----
test('detectKeyword：行首锚定不被上一行疑问词误杀（跨行回望修复）', () => {
  // 修复前：m.index=行首，slice(m.index-8) 读到上一行尾「配置？」→ 误判解释性提及直通
  expect(detectKeyword('这个怎么配置？\nralph: 跑任务')).toMatchObject({ target: 'ralph', hook: { arm: true } })
  expect(detectKeyword('如何使用它呢？\nralph: 继续')).toMatchObject({ target: 'ralph' })
  // 单行无疑问前缀照常武装
  expect(detectKeyword('ralph: 跑任务')).toMatchObject({ target: 'ralph' })
})

test('detectKeyword：「用 X」形态守卫窗口不跨行；本行疑问词仍拦截', () => {
  // 上一行疑问词不伤本行显式调用
  expect(detectKeyword('这个怎么配置？\n用 ralph 跑任务')).toMatchObject({ target: 'ralph' })
  // 本行疑问词仍视为解释性提及（守卫主防线不变）
  expect(detectKeyword('如何用 ralph 配置？')).toBeNull()
  expect(detectKeyword('怎么用 ralph 跑？')).toBeNull()
})


test('stripNonActivating：保留普通文本，剥离回显块/围栏/行内码/URL/裸反引号（B1 扩展）', () => {
  const s = stripNonActivating('前文 `code ralph` 中 https://x/ralph 尾\n```\nfenced ralph\n```\n回显 [RALPH LOOP - ITERATION 3] 与 [MAGIC KEYWORD: ralph] 残留 ` 反引号')
  expect(s).not.toContain('ralph')
  expect(s).not.toContain('RALPH LOOP')
  expect(s).not.toContain('MAGIC KEYWORD')
  expect(s).not.toContain('`')
  expect(s).toContain('前文')
})

// ---- 命中后的模式状态初值 ----
test('buildArmedState：激活契约四要素 + keyword_route 审计元数据', () => {
  const now = new Date('2026-09-22T12:00:00.000Z')
  const entry = { target: 'ralph', trigger: 'ralph', intent: 'explicit' }
  const s = buildArmedState({ entry, promptText: '用 ralph 做 X', now })
  expect(s.active).toBe(true)
  expect(s.started_at).toBe('2026-09-22T12:00:00.000Z')
  expect(s.current_phase).toBe('keyword-detected')
  expect(s.prompt_echo).toBe('用 ralph 做 X')
  expect(s.keyword_route).toEqual({ target: 'ralph', trigger: 'ralph', intent: 'explicit', source: 'keyword-hook' })
})

test('buildArmedState：prompt_echo 截断到 1200（state.mjs 写路径同款上限）', () => {
  const s = buildArmedState({ entry: { target: 'wiki', trigger: 'wiki', intent: 'explicit' }, promptText: 'x'.repeat(2000) })
  expect(s.prompt_echo.length).toBe(1200)
})

// ---- C2 链路（单测级）：写 → state_read 自身实现读回一致 ----
test('writeModeState → readBackViaStateRead：state_read 实现读回与写入逐字段一致', async () => {
  const cwd = await tmpWorkdir()
  try {
    const now = new Date('2026-09-22T12:30:00.000Z')
    const entry = { target: 'ralph', trigger: 'ralph', intent: 'explicit' }
    const state = buildArmedState({ entry, promptText: '用 ralph 做 Y', now })
    const file = await writeModeState({ stateTable: TABLE, cwd, sessionId: 'sess-RB1', mode: 'ralph', state, now })
expect(file).toBe(stateKey(cwd, 'ralph', 'sess-RB1'))
    const back = await readBackViaStateRead({ stateTable: TABLE, cwd, sessionId: 'sess-RB1', mode: 'ralph' })
    expect(back).toEqual({
      ...state,
      _meta: { mode: 'ralph', sessionId: 'sess-RB1', updatedAt: '2026-09-22T12:30:00.000Z', updatedBy: 'sess-RB1' },
    })
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('writeModeState：非法 sessionId 被 SAFE_ID 前置拒绝（G6 域安全）', async () => {
  await expect(writeModeState({
    stateTable: TABLE, cwd: 'C:/tmp', sessionId: '../escape', mode: 'ralph',
    state: buildArmedState({ entry: { target: 'ralph', trigger: 'ralph', intent: 'explicit' } }),
  })).rejects.toThrow(/unsafe sessionId/)
})

// ---- 监听器三态与契约 ----
function fakeCtx() {
  const captured = {}
  const warns = []
  const infos = []
  const ctx = {
    on: (event, fn) => { captured[event] = fn },
    logger: { warn: (m) => warns.push(m), info: (m) => infos.push(m) },
  }
  return { ctx, captured, warns, infos }
}

const fakeCreateUserMessage = (msg) => ({ role: 'user', ...msg })
const userMsg = (text) => ({ source: { kind: 'user' }, content: [{ type: 'text', text }] })

test('监听器：未命中 → 恰一次 next() 直通，零状态写零注入（C3）', async () => {
  const cwd = await tmpWorkdir()
  const { ctx, captured } = fakeCtx()
  await registerKeywordHook(ctx, { createUserMessage: fakeCreateUserMessage, config: { stateDir: '.omd' }, stateTable: TABLE })
  try {
    let nextCalls = 0
    const downstream = { kind: 'enter', messages: [userMsg('普通任务')] }
    const out = await captured['agent/pre-step'](
      { agent: { session: { header: { id: 'sess-MISS', cwd } } }, messages: [userMsg('只回复 OK-MISS，没有触发词')] },
      async () => { nextCalls++; return downstream },
    )
    expect(nextCalls).toBe(1)
    expect(out).toBe(downstream)
    noStateWrites(cwd)
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('监听器：空 messages → 直通（inbox.claim 消耗语义，后续 step 不重触发）', async () => {
  const { ctx, captured } = fakeCtx()
  await registerKeywordHook(ctx, { createUserMessage: fakeCreateUserMessage, config: { stateDir: '.omd' }, stateTable: TABLE })
  let nextCalls = 0
  const downstream = { kind: 'enter', messages: [] }
  const out = await captured['agent/pre-step'](
    { agent: { session: { header: { id: 's', cwd: 'C:/tmp' } } }, messages: [] },
    async () => { nextCalls++; return downstream },
  )
  expect(nextCalls).toBe(1)
  expect(out).toBe(downstream)
})

test('监听器：命中 → 模式状态落盘 + 下游注入 [MAGIC KEYWORD] 激活块（C2 正例）', async () => {
  const cwd = await tmpWorkdir()
  const { ctx, captured, infos } = fakeCtx()
  await registerKeywordHook(ctx, { createUserMessage: fakeCreateUserMessage, config: { stateDir: '.omd' }, stateTable: TABLE })
  try {
    const downstream = { kind: 'enter', messages: [userMsg('cancelomd')] }
    const out = await captured['agent/pre-step'](
      { agent: { session: { header: { id: 'sess-HIT1', cwd } } }, messages: [userMsg('cancelomd')] },
      async () => ({ ...downstream }),
    )
    // 状态落盘且经 state_read 实现读回一致
    const back = await readBackViaStateRead({ stateTable: TABLE, cwd, sessionId: 'sess-HIT1', mode: 'cancel' })
    expect(back.active).toBe(true)
    expect(back._meta).toMatchObject({ mode: 'cancel', sessionId: 'sess-HIT1', updatedBy: 'sess-HIT1' })
    // 注入块：恰追加一条，含路由指引与 expectUpdatedAt 续写锚
    expect(out.messages.length).toBe(downstream.messages.length + 1)
    const injected = out.messages.at(-1)
    expect(injected.content[0].text).toContain('[MAGIC KEYWORD: cancel]')
    expect(injected.content[0].text).toContain(`expectUpdatedAt=${back._meta.updatedAt}`)
    expect(injected.source).toEqual({ kind: HOOK_SOURCE }) // v4：对象形态（原断言编码了裸字符串缺陷）；准入由宿主真模块判定（tests/compat/v4-admission.test.js）
    // 命中日志行（e2e 证据面）
    expect(infos.some(l => l.includes('[keyword-hook] hit trigger=\'cancelomd\''))).toBe(true)
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('0.9.0 lookout 注入：autopilot 命中 → 激活块附带飞行前扫描摘要；lookout 抛错 → 不注入不影响激活；非目标模式不调 lookout', async () => {
  expect([...LOOKOUT_TARGETS].sort()).toEqual(['autopilot', 'ralph'])
  const cwd = await tmpWorkdir()
  const calls = []
  const lookout = async (args) => { calls.push(args); return { findings: [{ severity: 'warn', code: 'workspace.dirty', message: '工作树有未提交改动' }], summary: { block: 0, warn: 1, info: 0 } } }
  const { ctx, captured } = fakeCtx()
  await registerKeywordHook(ctx, { createUserMessage: fakeCreateUserMessage, config: { stateDir: '.omd' }, stateTable: TABLE, lookout })
  try {
    const out = await captured['agent/pre-step'](
      { agent: { session: { header: { id: 'sess-LO', cwd } } }, messages: [userMsg('autopilot 帮我做一个字数统计工具')] },
      async () => ({ kind: 'enter', messages: [userMsg('autopilot 帮我做一个字数统计工具')] }),
    )
    const injected = out.messages.at(-1).content[0].text
    expect(injected).toContain('[MAGIC KEYWORD: autopilot]')
    expect(injected).toContain('lookout：0 block / 1 warn / 0 info')
    expect(injected).toContain('⚠ [workspace.dirty] 工作树有未提交改动')
    expect(calls).toHaveLength(1)
    expect(calls[0].brief).toContain('字数统计工具')
    expect(calls[0].cwd).toBe(cwd)

    // 抛错 → 激活块无 lookout 段，但激活照常
    const { ctx: ctx2, captured: captured2 } = fakeCtx()
    await registerKeywordHook(ctx2, { createUserMessage: fakeCreateUserMessage, config: { stateDir: '.omd' }, stateTable: TABLE, lookout: async () => { throw new Error('scan boom') } })
    const out2 = await captured2['agent/pre-step'](
      { agent: { session: { header: { id: 'sess-LO2', cwd } } }, messages: [userMsg('ralph: 同步徽章')] },
      async () => ({ kind: 'enter', messages: [userMsg('ralph: 同步徽章')] }),
    )
    const injected2 = out2.messages.at(-1).content[0].text
    expect(injected2).toContain('[MAGIC KEYWORD: ralph]')
    expect(injected2).not.toContain('lookout：')

    // 非目标模式（cancel）→ 不调 lookout
    const { ctx: ctx3, captured: captured3 } = fakeCtx()
    const calls3 = []
    await registerKeywordHook(ctx3, { createUserMessage: fakeCreateUserMessage, config: { stateDir: '.omd' }, stateTable: TABLE, lookout: async (a) => { calls3.push(a); return { findings: [], summary: { block: 0, warn: 0, info: 0 } } } })
    await captured3['agent/pre-step'](
      { agent: { session: { header: { id: 'sess-LO3', cwd } } }, messages: [userMsg('cancelomd')] },
      async () => ({ kind: 'enter', messages: [] }),
    )
    expect(calls3).toHaveLength(0)
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('监听器：会话锚缺失 → warn 直通，无状态写无注入', async () => {
  const { ctx, captured, warns } = fakeCtx()
  await registerKeywordHook(ctx, { createUserMessage: fakeCreateUserMessage, config: { stateDir: '.omd' }, stateTable: TABLE })
  const downstream = { kind: 'enter', messages: [] }
  const out = await captured['agent/pre-step'](
    { agent: undefined, messages: [userMsg('ralph: 做事')] },
    async () => downstream,
  )
  expect(out).toBe(downstream)
  expect(warns.some(l => l.includes('会话锚缺失'))).toBe(true)
})

test('监听器：状态写失败（非法 sessionId）→ warn 直通不抛错，下游原样', async () => {
  const cwd = await tmpWorkdir()
  const { ctx, captured, warns } = fakeCtx()
  await registerKeywordHook(ctx, { createUserMessage: fakeCreateUserMessage, config: { stateDir: '.omd' }, stateTable: TABLE })
  try {
    const downstream = { kind: 'enter', messages: [] }
    const out = await captured['agent/pre-step'](
      { agent: { session: { header: { id: 'bad/session', cwd } } }, messages: [userMsg('ralph: 做事')] },
      async () => downstream,
    )
    expect(out).toBe(downstream)
    expect(warns.some(l => l.includes('处理失败'))).toBe(true)
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('监听器：命中但下游 reject → 状态已落盘、不注入（诚实留痕）', async () => {
  const cwd = await tmpWorkdir()
  const { ctx, captured } = fakeCtx()
  await registerKeywordHook(ctx, { createUserMessage: fakeCreateUserMessage, config: { stateDir: '.omd' }, stateTable: TABLE })
  try {
    const out = await captured['agent/pre-step'](
      { agent: { session: { header: { id: 'sess-REJ', cwd } } }, messages: [userMsg('ralph: 做事')] },
      async () => ({ kind: 'reject' }),
    )
    expect(out).toEqual({ kind: 'reject' })
    const back = await readBackViaStateRead({ stateTable: TABLE, cwd, sessionId: 'sess-REJ', mode: 'ralph' })
    expect(back.active).toBe(true)
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('registerKeywordHook：宿主缺 ctx.on → 显式报错（index.js 降级路径的触发面）', async () => {
  await expect(registerKeywordHook({}, { createUserMessage: fakeCreateUserMessage, config: {} })).rejects.toThrow(/ctx\.on/)
})

// ---- 注入块模板 ----
test('renderActivationNotice：确定性模板（模式/触发词/sessionId/expectUpdatedAt 齐全）', () => {
  const text = renderActivationNotice({
    entry: { target: 'ralph', trigger: 'ralph: 任务', intent: 'explicit' },
    sessionId: 'sess-N1', updatedAt: '2026-09-22T13:00:00.000Z',
  })
  expect(text).toContain('[MAGIC KEYWORD: ralph]')
  expect(text).toContain('sess-N1')
  expect(text).toContain('expectUpdatedAt=2026-09-22T13:00:00.000Z')
})

// ---- B1 语义收窄（监听器级）：裸词直通 / 来源过滤 / review 指引面 / 防盲覆写 ----
test('监听器：裸词/解释性提及 → 直通无状态写（B1 语义收窄）', async () => {
  const cwd = await tmpWorkdir()
  const { ctx, captured } = fakeCtx()
  await registerKeywordHook(ctx, { createUserMessage: fakeCreateUserMessage, config: { stateDir: '.omd' }, stateTable: TABLE })
  try {
    const downstream = { kind: 'enter', messages: [userMsg('什么是 ralph 模式？')] }
    const out = await captured['agent/pre-step'](
      { agent: { session: { header: { id: 'sess-B1', cwd } } }, messages: [userMsg('什么是 ralph 模式？')] },
      async () => downstream,
    )
    expect(out).toBe(downstream)
    noStateWrites(cwd)
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('监听器：assistant 来源不参与检测（B1 来源过滤）', async () => {
  const cwd = await tmpWorkdir()
  const { ctx, captured } = fakeCtx()
  await registerKeywordHook(ctx, { createUserMessage: fakeCreateUserMessage, config: { stateDir: '.omd' }, stateTable: TABLE })
  try {
    const downstream = { kind: 'enter', messages: [] }
    const out = await captured['agent/pre-step'](
      { agent: { session: { header: { id: 'sess-SRC', cwd } } }, messages: [{ role: 'assistant', content: [{ type: 'text', text: 'cancelomd' }] }] },
      async () => downstream,
    )
    expect(out).toBe(downstream)
    noStateWrites(cwd)
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('监听器：review 命中 → 只注入行内指引块，不写模式状态（note 纪律）', async () => {
  const cwd = await tmpWorkdir()
  const { ctx, captured } = fakeCtx()
  await registerKeywordHook(ctx, { createUserMessage: fakeCreateUserMessage, config: { stateDir: '.omd' }, stateTable: TABLE })
  try {
    const downstream = { kind: 'enter', messages: [userMsg('帮我做个 code review')] }
    const out = await captured['agent/pre-step'](
      { agent: { session: { header: { id: 'sess-REV', cwd } } }, messages: [userMsg('帮我做个 code review')] },
      async () => ({ ...downstream }),
    )
    expect(out.messages.length).toBe(downstream.messages.length + 1)
    const injected = out.messages.at(-1)
    expect(injected.content[0].text).toContain('未激活任何模式状态')
    noStateWrites(cwd)
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('监听器：tool 来源文本块不参与检测（B1 复审：role 过滤挡不住 tool 形态的双保险钉）', async () => {
  const cwd = await tmpWorkdir()
  const { ctx, captured } = fakeCtx()
  await registerKeywordHook(ctx, { createUserMessage: fakeCreateUserMessage, config: { stateDir: '.omd' }, stateTable: TABLE })
  try {
    const downstream = { kind: 'enter', messages: [] }
    const out = await captured['agent/pre-step'](
      { agent: { session: { header: { id: 'sess-TOOL', cwd } } }, messages: [{ role: 'user', content: [{ type: 'text', text: 'cancelomd', source: { kind: 'tool' } }] }] },
      async () => downstream,
    )
    expect(out).toBe(downstream)
    noStateWrites(cwd)
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('监听器：同会话同名模式已 active → 跳过重置与注入（B1 防盲覆写）', async () => {
  const cwd = await tmpWorkdir()
  const { ctx, captured } = fakeCtx()
  await registerKeywordHook(ctx, { createUserMessage: fakeCreateUserMessage, config: { stateDir: '.omd' }, stateTable: TABLE })
  try {
    const now = new Date('2026-09-22T12:00:00.000Z')
    await writeModeState({
      stateTable: TABLE, cwd, sessionId: 'sess-DUP', mode: 'cancel',
      state: { active: true, started_at: now.toISOString(), current_phase: 'running', prompt_echo: '运行中勿动', keyword_route: { target: 'cancel', trigger: 'cancelomd', source: 'other' } }, now,
    })
    const before = await readBackViaStateRead({ stateTable: TABLE, cwd, sessionId: 'sess-DUP', mode: 'cancel' })
    const downstream = { kind: 'enter', messages: [userMsg('cancelomd')] }
    const out = await captured['agent/pre-step'](
      { agent: { session: { header: { id: 'sess-DUP', cwd } } }, messages: [userMsg('cancelomd')] },
      async () => ({ ...downstream }),
    )
    expect(out.messages.length).toBe(downstream.messages.length) // 零注入
    const after = await readBackViaStateRead({ stateTable: TABLE, cwd, sessionId: 'sess-DUP', mode: 'cancel' })
    expect(after).toEqual(before) // 状态零重置
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

// ---- 回归（session format v4，docs/dsh-017-adapt-audit.md §3）----
// 缺陷史：repo 曾以裸字符串 source（HOOK_SOURCE 常量本身）注入会话消息，v4 恢复期准入抛
// SessionFormatError。修复=回流 { kind } 对象形态。
// 2026-12 兼容加固：旧版测试把 v4 准入四分支手抄一份（还引用过期行号 :126）——宿主规则变了它不会红。
// 真准入判定（restoreReleasedV4Artifact + assertV4RowAdmission 两道门）移交给
// tests/compat/v4-admission.test.js 的宿主真模块 oracle；本测试只保留结构断言（单一来源 HOOK_SOURCE）。
test('回归 v4：注入消息 source 恰为 { kind: HOOK_SOURCE } 对象形态（真准入见 tests/compat）', async () => {
  const cwd = await tmpWorkdir()
  const { ctx, captured } = fakeCtx()
  await registerKeywordHook(ctx, { createUserMessage: fakeCreateUserMessage, config: { stateDir: '.omd' }, stateTable: TABLE })
  try {
    const downstream = { kind: 'enter', messages: [userMsg('ralph: 拉起循环')] }
    const out = await captured['agent/pre-step'](
      { agent: { session: { header: { id: 'sess-V4', cwd } } }, messages: [userMsg('ralph: 拉起循环')] },
      async () => downstream,
    )
    const injected = out.messages[out.messages.length - 1]
    expect(injected.source).toEqual({ kind: HOOK_SOURCE })
    expect(HOOK_SOURCE).toBe('plugin:oh-my-dsh:keyword-hook') // 宿主第三方生产者约定 plugin:<name>
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('回归 v4 扫描面：子代理回报（producer kind 消息）含触发词 → 零状态写零注入', async () => {
  const cwd = await tmpWorkdir()
  const { ctx, captured } = fakeCtx()
  await registerKeywordHook(ctx, { createUserMessage: fakeCreateUserMessage, config: { stateDir: '.omd' }, stateTable: TABLE })
  try {
    // 模拟子代理回报消息：role='user' 但 source.kind 为 producer kind（非人类输入）
    const reportMsg = { role: 'user', source: { kind: 'subagent-settled' }, content: [{ type: 'text', text: 'A8 裁决证据：keywords.js cancel 条目(cancelomd/stopomd, 独占优先)' }] }
    const downstream = { kind: 'enter', messages: [reportMsg] }
    let nextCalls = 0
    const out = await captured['agent/pre-step'](
      { agent: { session: { header: { id: 'sess-REPORT', cwd } } }, messages: [reportMsg] },
      async () => { nextCalls++; return downstream },
    )
    expect(nextCalls).toBe(1)
    expect(out).toBe(downstream)          // 恰一次 next() 原样直通
    noStateWrites(cwd)
  } finally { await rm(cwd, { recursive: true, force: true }) }
})


// ---- C3 注册期预检（二期②改造）：域表缺席显式告警 + 确定性直通（静默失效 → 可诊断降级）----
test('C3 注册期预检：stateTable 缺席 → 注册期恰一次显式告警，命中路径确定性直通（零 per-hit 刷屏、零预写）', async () => {
  const cwd = await tmpWorkdir()
  const { ctx, captured, warns } = fakeCtx()
  await registerKeywordHook(ctx, { createUserMessage: fakeCreateUserMessage, config: { stateDir: '.omd' } }) // 无 stateTable
  try {
    expect(warns).toHaveLength(1) // 注册期恰一次
    expect(warns[0]).toContain('storageDomain 域未接入')
    expect(warns[0]).toContain('确定性直通')
    const downstream = { kind: 'enter', messages: [userMsg('cancelomd')] }
    let nextCalls = 0
    const out = await captured['agent/pre-step'](
      { agent: { session: { header: { id: 'sess-ABS1', cwd } } }, messages: [userMsg('cancelomd')] },
      async () => { nextCalls++; return { ...downstream } },
    )
    // 确定性直通：next 恰一次、零注入
    expect(nextCalls).toBe(1)
    expect(out.messages.length).toBe(downstream.messages.length)
    // per-hit 降噪：命中后无新增告警刷屏
    expect(warns).toHaveLength(1)
  } finally { await rm(cwd, { recursive: true, force: true }) }
})
