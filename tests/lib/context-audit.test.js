// tests/lib/context-audit.test.js
// 0.9.0 omd_context_audit：纯函数审计规则 + 注册面（schemas/assemble/tokenMeter 缺席均不崩）
import { test, expect } from 'vitest'
import { auditContext, estimateTokens, summarizeTools, registerContextAuditTool, PROTOCOL_BUDGET_CHARS } from '../../lib/context-audit.js'

const schema = (name, desc = '') => ({ name, description: desc, parameters: { type: 'object', properties: {} } })

test('estimateTokens：CJK 每字 1、ASCII 每 4 字符 1；空串 0', () => {
  expect(estimateTokens('')).toBe(0)
  expect(estimateTokens(undefined)).toBe(0)
  expect(estimateTokens('中文')).toBe(2)
  expect(estimateTokens('abcdefgh')).toBe(2)
  expect(estimateTokens('中文abcd')).toBe(3) // 2 + ceil(4/4)
})

test('summarizeTools：按字符降序、omd_ 归因、非数组安全', () => {
  const r = summarizeTools([schema('omd_a', 'x'.repeat(100)), schema('read', 'y'.repeat(300)), schema('omd_b', 'z'.repeat(50))])
  expect(r.count).toBe(3)
  expect(r.omdCount).toBe(2)
  expect(r.topHeaviest[0].name).toBe('read')
  expect(r.omdChars).toBeLessThan(r.chars)
  expect(summarizeTools(null).count).toBe(0)
})

test('auditContext：omd_* 占比 ≥20% 触发归因建议；扩展技能触发分层建议；无建议时给默认行', () => {
  const heavy = auditContext({
    tools: [schema('omd_a', 'x'.repeat(400)), schema('read', 'y'.repeat(100))],
    protocolText: 'p'.repeat(500),
    assets: { skills: [{ tier: 'extension', description: 'd'.repeat(200), summary: 's' }] },
  })
  expect(heavy.tools.omdChars / heavy.tools.chars).toBeGreaterThan(0.2)
  expect(heavy.advice.some(a => a.includes('omd_* 工具 schema 占'))).toBe(true)
  expect(heavy.advice.some(a => a.includes('技能目录'))).toBe(true)
  // 建议文案跟随 Agent Skills 规范（2026-12-09 迁移后的遗留漂移）：压缩建议指向 metadata.omd-summary，
  // 不再推荐规范外的顶层 summary:（官方校验器对顶层多余键报错）
  expect(heavy.advice.find(a => a.includes('技能目录'))).toContain('metadata.omd-summary')
  expect(heavy.advice.join('\n')).not.toMatch(/frontmatter `summary:`/)
  expect(heavy.advice.join('\n')).toContain('tools.trace/events 默认已关')
  expect(heavy.estimateMethod).toBe('heuristic')
  expect(heavy.estimateTokens).toBeGreaterThan(0)

  const lean = auditContext({ tools: [schema('read')], protocolText: 'ok', assets: { skills: [] } })
  expect(lean.advice).toEqual(['固定负载在预算内，无精简建议'])
})

test('auditContext：协议段超基线触发膨胀建议；runtimeContext >1500 触发公告建议；tokenMeter 优先', () => {
  const r = auditContext({
    tools: [],
    protocolText: 'p'.repeat(PROTOCOL_BUDGET_CHARS + 1),
    runtimeText: 'r'.repeat(1501),
    assets: { skills: [] },
    estimateMessage: () => 42,
  })
  expect(r.advice.some(a => a.includes('协议段') && a.includes('基线'))).toBe(true)
  expect(r.advice.some(a => a.includes('运行时 context'))).toBe(true)
  expect(r.estimateMethod).toBe('tokenMeter')
  expect(r.estimateTokens).toBe(42)
})

// mock 对齐宿主**真实** API：ctx.tools.getAll()（dsh-tools/src/index.ts:387）。
// 旧 mock 只给 schemas()——而 dsh 0.3.0-rc.3 **没有 schemas()**，于是「镜子」把一个在生产上恒空的
// 实现测成了绿的（2026-12-17 独立评审发现）。
function mockCtx({ schemas, assembly, meter, legacySchemasOnly = false } = {}) {
  const reg = []
  return {
    reg,
    ctx: {
      tools: legacySchemasOnly
        ? { register: d => reg.push(d), schemas: () => schemas ?? [] }
        : { register: d => reg.push(d), getAll: () => schemas ?? [] },
      systemPrompt: { assemble: async () => assembly ?? {} },
      ...(meter !== undefined ? { tokenMeter: { estimateMessage: meter } } : {}),
    },
  }
}

test('registerContextAuditTool：注册 omd_context_audit；execute 切片 omd 两段并审计；assemble 抛错不崩', async () => {
  const { ctx, reg } = mockCtx({
    schemas: [schema('omd_state_write', 'q'.repeat(80))],
    assembly: { sections: [{ name: 'oh-my-dsh:protocol', text: 'PROTO' }, { name: 'host:x', text: 'HOST' }], contexts: [{ name: 'oh-my-dsh:runtime', text: 'RUN' }] },
    meter: () => 7,
  })
  const r = registerContextAuditTool(ctx, d => d, { assets: { skills: [] }, config: {} })
  expect(r.name).toBe('omd_context_audit')
  expect(reg).toHaveLength(1)
  expect(reg[0].name).toBe('omd_context_audit')
  const out = await reg[0].execute({}, { agent: {} })
  expect(out.omd.protocolChars).toBe(5) // PROTO，不含 HOST
  expect(out.omd.runtimeChars).toBe(3)
  expect(out.tools.omdCount).toBe(1)
  expect(out.estimateTokens).toBe(7)

  const broken = mockCtx({})
  broken.ctx.systemPrompt.assemble = async () => { throw new Error('boom') }
  registerContextAuditTool(broken.ctx, d => d, { assets: { skills: [] } })
  const out2 = await broken.reg[0].execute({}, {})
  expect(out2.omd.protocolChars).toBe(0)
  expect(Array.isArray(out2.advice)).toBe(true)
})

// ---------- 2026-12-17 独立评审发现的回归：宿主真实 API 是 getAll() 而非 schemas() ----------

test('回归：宿主真实 API getAll() 被使用（schemas() 在 dsh 0.3.0-rc.3 不存在，旧实现恒回落 []）', async () => {
  // 真实形状：getAll() 返回 ToolDefinition（含 execute/output 等模型不可见字段）
  const def = { name: 'omd_state_write', description: 'd'.repeat(50), parameters: { a: 1 }, output: { schema: {} }, isConcurrencySafe: () => true, execute: async () => {} }
  const { ctx, reg } = mockCtx({ schemas: [def], assembly: {} })
  registerContextAuditTool(ctx, d => d, { assets: { skills: [] }, config: {} })
  const out = await reg[0].execute({}, { agent: {} })
  expect(out.tools.count).toBe(1)
  expect(out.tools.omdCount).toBe(1)
  expect(out.tools.topHeaviest[0].name).toBe('omd_state_write')
  // 投影到 ToolSchema 形状（模型可见面）：不得把 execute/output 算进常驻字符
  const projected = JSON.stringify({ name: def.name, description: def.description, parameters: def.parameters }).length
  expect(out.tools.omdChars).toBe(projected)
  expect(out.tools.omdChars).toBeLessThan(JSON.stringify(def).length)
})

test('回归：只有 schemas() 的旧宿主仍能工作（回退路径）；两者都无则不崩', async () => {
  const legacy = mockCtx({ schemas: [schema('omd_x', 'y'.repeat(40))], assembly: {}, legacySchemasOnly: true })
  registerContextAuditTool(legacy.ctx, d => d, { assets: { skills: [] }, config: {} })
  const out = await legacy.reg[0].execute({}, { agent: {} })
  expect(out.tools.omdCount).toBe(1)

  const none = { reg: [], ctx: { tools: { register: d => none.reg.push(d) }, systemPrompt: { assemble: async () => ({}) } } }
  registerContextAuditTool(none.ctx, d => d, { assets: { skills: [] }, config: {} })
  const out2 = await none.reg[0].execute({}, { agent: {} })
  expect(out2.tools.count).toBe(0)
  expect(Array.isArray(out2.advice)).toBe(true)
})

// ---------- Phase 0（2026-12-23）：中文 token 低估 + assemble 全段 ----------

test('回归（Phase 0）：token 估值用真实文本，不再以 x.repeat 把中文当 ASCII 低估', () => {
  const cjk = '中'.repeat(120)
  const r = auditContext({ tools: [], protocolText: cjk, assets: { skills: [] } })
  expect(r.estimateMethod).toBe('heuristic')
  expect(r.estimateTokens, '旧实现 x.repeat → 约 31；真实文本应 ≥120').toBeGreaterThanOrEqual(120)
  let seen = ''
  const withMeter = auditContext({ tools: [], protocolText: cjk, assets: { skills: [] }, estimateMessage: (m) => { seen = m.text; return 77 } })
  expect(seen).toContain(cjk)
  expect(withMeter.estimateTokens).toBe(77)
})

test('回归（Phase 0）：assemble 传 agent/session/scope；保留宿主段与 oh-my-dsh:* 全段并量 run_code schema', async () => {
  const reg = []
  const agent = { session: { id: 'sess' } }
  let seenContext = null
  const assembly = {
    sections: [
      { name: 'host:persona', text: '主'.repeat(50) },
      { name: 'oh-my-dsh:protocol', text: '协'.repeat(20) },
    ],
    contexts: [
      { name: 'host:context', text: 'h'.repeat(40) },
      { name: 'oh-my-dsh:runtime', text: '运'.repeat(10) },
    ],
    tools: [{ name: 'run_code', description: 'r'.repeat(300), parameters: {} }],
  }
  const ctx = {
    tools: { register: d => reg.push(d), getAll: () => [{ name: 'run_code', description: 'r'.repeat(300), parameters: {} }] },
    systemPrompt: { assemble: async (c) => { seenContext = c; return assembly } },
  }
  registerContextAuditTool(ctx, d => d, { assets: { skills: [] }, config: {} })
  const out = await reg[0].execute({}, { agent })
  expect(seenContext.agent).toBe(agent)
  expect(seenContext.scope).toBe(agent)
  expect(seenContext.session).toBe(agent.session)
  expect(out.omd.protocolChars).toBe(20)
  expect(out.omd.runtimeChars).toBe(10)
  expect(out.prompt.parts).toHaveLength(4)
  expect(out.prompt.chars).toBe(120)
  expect(out.prompt.omdChars).toBe(30)
  expect(out.prompt.hostChars).toBe(90)
  expect(out.prompt.parts.find(p => p.name === 'host:persona').owner).toBe('host')
  expect(out.prompt.parts.find(p => p.name === 'oh-my-dsh:protocol').owner).toBe('omd')
  expect(out.tools.runCodeChars).toBeGreaterThan(0)
  expect(out.tools.runCodeChars).toBe(out.prompt.runCodeChars)
  expect(out.prompt.assemblyToolsCount).toBe(1)
})
