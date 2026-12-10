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

function mockCtx({ schemas, assembly, meter } = {}) {
  const reg = []
  return {
    reg,
    ctx: {
      tools: { register: d => reg.push(d), schemas: () => schemas ?? [] },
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
