// tests/lib/protocol.test.js
import { readFileSync } from 'node:fs'
import { test, expect } from 'vitest'
import { KEYWORD_REGISTRY, RETIRED_KEYWORDS } from '../../lib/keywords.js'
import { renderProtocol } from '../../lib/protocol.js'
import { Config } from '../../lib/config.js'

test('注册表覆盖模式与 M2 关键词且 cancel 优先级最高、只匹配专有词', () => {
  expect(KEYWORD_REGISTRY[0].target).toBe('cancel')
  expect(KEYWORD_REGISTRY[0].triggers).toEqual(['cancelomd', 'stopomd'])
  for (const e of KEYWORD_REGISTRY) expect(e.target).toMatch(/^(cancel|ralph|autopilot|ralplan|deep-interview|review|tdd|ai-slop-cleaner|wiki)$/)
})

test('tdd 键与 review 同形态（P1-W2-#8：natural + injectGuide，不武装状态）', () => {
  const tdd = KEYWORD_REGISTRY.find(e => e.target === 'tdd')
  expect(tdd).toBeDefined()
  expect(tdd.triggers).toEqual(['tdd', 'TDD 模式'])
  expect(tdd.intent).toBe('natural')
  expect(tdd.hook).toEqual({ arm: false, injectGuide: true, match: 'token' })
})

test('w-P1-2：deep-interview/ai-slop-cleaner 武装为 messageStart（对齐 autopilot 形态）', () => {
  for (const key of ['deep-interview', 'ai-slop-cleaner']) {
    const e = KEYWORD_REGISTRY.find(x => x.target === key)
    expect(e).toBeDefined()
    expect(e.intent).toBe('natural')
    expect(e.hook).toEqual({ arm: true, match: 'messageStart' })
  }
})

test('退役词表包含 ultrawork 系列', () => {
  for (const w of ['ultrawork', 'ulw', 'uw', 'ccg']) expect(RETIRED_KEYWORDS).toContain(w)
})

test('RETIRED_NOTE 引用 compat 矩阵且该资产含 defer 台账 schema（fresh clone 恒绿）', async () => {
  const { RETIRED_NOTE } = await import('../../lib/keywords.js')
  expect(RETIRED_NOTE).toContain('docs/compat-retirement.md')
  // w-P2-5（P2-W3-4 软别名评估）：机制 b 采纳——逐词继任示例段（单行分段，消费方 lib/protocol.js:42 内嵌协议行）
  expect(RETIRED_NOTE).toContain('ultrawork → autopilot')
  expect(RETIRED_NOTE).toContain('ulw → autopilot')
  expect(RETIRED_NOTE).toContain('uw → autopilot')
  expect(RETIRED_NOTE).toContain('ccg → autopilot')
  expect(RETIRED_NOTE).toContain('`autopilot <你的任务>`')
  const { readFile } = await import('node:fs/promises')
  const { join, dirname } = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
  const doc = await readFile(join(root, 'docs/compat-retirement.md'), 'utf8')
  expect(doc).toContain('defer 台账 schema')
  expect(doc).toContain('计量处')
  expect(doc).toContain('merge-readiness')
})

test('team 不在注册表中（显式调用 only，规格 §3.0-4）', () => {
  expect(KEYWORD_REGISTRY.some(e => e.target === 'team')).toBe(false)
})

test('renderProtocol 保留关键词、硬约束与委派，移除角色表、probe 矩阵和 team 实现细节', () => {
  const config = Config.parse({})
  const probe = { core: { status: 'ok' } }
  const roles = [{ name: 'omd-agent-explore', tier: 'low' }, { name: 'omd-agent-planner', tier: 'high' }]
  const text = renderProtocol({ config, probeReport: probe, roles })
  for (const s of ['cancelomd', '什么是', '引号内', '回显块', '多关键词命中', 'team 无关键词触发',
    'leaf-guard', 'state_write', '互斥', '只能在主会话直接启动', '机械强制', '前台阻塞主会话', 'omd_delegate'])
    expect(text).toContain(s)
  expect(text).toMatch(/^\| \d+ \| ralph \| ralph \| explicit \|$/m)
  for (const s of ['## 模型路由表', '## 能力矩阵', '| core |', 'omd-agent-explore | low',
    'c5 team worktree 隔离', 'c6 run-state 镜像契约', 'c8 多仓锚定', 'team_write_tree_state'])
    expect(text).not.toContain(s)
  // native catalog 与全 ok probe 不再改变常驻协议正文。
  expect(renderProtocol({ config, probeReport: {}, roles: [] })).toBe(text)
})

test('MCP smoke 从 ok 变 failure 时静态协议前缀逐字节稳定', () => {
  const config = Config.parse({})
  const before = renderProtocol({ config, probeReport: { mcpServer: { status: 'ok' } }, roles: [] })
  const after = renderProtocol({ config, probeReport: { mcpServer: { status: 'failure', detail: 'x'.repeat(1000) } }, roles: [] })
  expect(after).toBe(before)
  expect(after).not.toContain('mcpServer')
  expect(after).not.toContain('降级公告')
  expect(Buffer.byteLength(after, 'utf8')).toBeLessThanOrEqual(7 * 1024)
})

test('S8-C1/C2：协议路由表注记 omd_delegate 硬路由语义（细节已下沉工具描述）', () => {
  const text = renderProtocol({ config: Config.parse({}), probeReport: {}, roles: [] })
  expect(text).toContain('omd_delegate')
  expect(text).toContain('硬路由')
})

test('0.9.0 ralph 分工：协议明示 omd ralph（PRD+证据契约）与宿主原生 ralph 工具（轻量 fresh-agent）的边界；graph 残留清零', () => {
  const text = renderProtocol({ config: Config.parse({}), probeReport: {}, roles: [] })
  expect(text).toContain('ralph 分工')
  expect(text).toMatch(/omd ralph.*PRD.*证据契约/)
  expect(text).toMatch(/宿主原生 `ralph` 工具.*fresh-agent/)
  expect(text).toMatch(/不独立验证/)
  expect(text).not.toContain('graph 运行控制') // graph 运行时已退役，协议不再提及
})

test('renderProtocol 是同步函数且完整渲染遵守 2–7KiB 总字节预算（三期瘦身下限同步收缩）', () => {
  const roles = Array.from({ length: 33 }, (_, i) => ({ name: `omd-agent-${i}`, tier: 'high' }))
  const probeReport = { core: { status: 'failure', detail: 'x'.repeat(1000) } }
  const text = renderProtocol({ config: Config.parse({}), probeReport, roles })
  expect(typeof text).toBe('string')
  expect(Buffer.byteLength(text, 'utf8')).toBeGreaterThanOrEqual(2 * 1024)
  expect(Buffer.byteLength(text, 'utf8')).toBeLessThanOrEqual(7 * 1024)
})

test('终审修复 #1：状态契约的 MCP 伪调用是真实 schema 形状（cwd/sessionId 顶层必填、状态嵌套 state 键）', () => {
  const text = renderProtocol({ config: Config.parse({}), probeReport: {}, roles: [] })
  expect(text).toContain('cwd')
  expect(text).toContain('sessionId')
  expect(text).toContain('state: {')
  // 错误旧形状不得残留
  expect(text).not.toContain('{mode}-state.json')
})

test('一期 dsh-native：协议段工具引用统一带 omd_ 前缀（MCP 传输名已废除）', () => {
  const text = renderProtocol({ config: Config.parse({}), probeReport: {}, roles: [] })
  expect(text).toContain('omd_state_write')
  expect(text).toContain('omd_notepad_write_priority')
  // MCP wire 名不得残留；会话锚已自动派生，调用形状不再要求 cwd/sessionId 必填
  expect(text).not.toContain('mcp__omd-state__')
  expect(text).not.toContain('sessionId=当前会话 id')
})

test('终审修复 #3：协议段渲染 deep-interview 当前生效配置（模型无法读插件 Config）', () => {
  const text = renderProtocol({ config: Config.parse({}), probeReport: {}, roles: [] })
  expect(text).toContain('0.2')
  expect(text).toContain('10')
  expect(text).toContain('20')
  expect(text).toMatch(/deep-interview|deepInterview/)
  const custom = renderProtocol({ config: Config.parse({ deepInterview: { ambiguityThreshold: 0.7 } }), probeReport: {}, roles: [] })
  expect(custom).toContain('0.7')
})

test('终审修复 #4：状态契约含 get_goal 前置指引', () => {
  const text = renderProtocol({ config: Config.parse({}), probeReport: {}, roles: [] })
  expect(text).toMatch(/update_goal.*get_goal|get_goal.*update_goal/s)
})

test('三期瘦身：c3 路由细节已下沉 omd_delegate 工具描述，协议不再承载（防回归膨胀）', () => {
  const text = renderProtocol({ config: Config.parse({}), probeReport: {}, roles: [] })
  for (const s of ['taskType=routine/standard/critical', '表上限权威', '禁止运行中重路由',
    '[routing] dispatch=<id>', 'fallback 审计记入权威 run-state', '会话默认档 medium'])
    expect(text).not.toContain(s)
  // 硬路由语义本体在工具描述里单源存活（协议只留指针）
  const delegateSrc = readFileSync(new URL('../../lib/delegate.js', import.meta.url), 'utf8')
  for (const s of ['表上限', '档位', '不可解析 id'])
    expect(delegateSrc).toContain(s)
})

test('S3 瘦身：关键词 hook 段与技能分层段移出协议（实现叙述归 hook 命中注入 / 宿主已渲染目录），协议保留激活命脉', () => {
  const text = renderProtocol({ config: Config.parse({}), probeReport: {}, roles: [] })
  // 正向行为断言（S3-C3）：激活命脉三件套在场
  expect(text).toContain('| 优先级 | 模式 | 触发词 | 意图要求 |')
  expect(text).toContain('## 模式硬约束')
  expect(text).toContain('## 状态契约')
  // 被删两块不得回归（S3-C1 防膨胀）
  expect(text).not.toContain('关键词 hook（原生拦截点）')
  expect(text).not.toContain('## 技能分层')
  // 实现叙述细节不再常驻：这些事实由 lib/hook.js 的 renderActivationNotice 在命中瞬间重新注入
  expect(text).not.toContain('agent/pre-step')
  expect(text).not.toContain('[MAGIC KEYWORD')
  expect(text).not.toContain('零成本直通')
})

test('S6：协议含「## 外部检索通道（DSH）」段且行数 ≤14；五要点齐备', () => {
  const text = renderProtocol({ config: Config.parse({}), probeReport: {}, roles: [] })
  const lines = text.split('\n')
  const i = lines.findIndex(l => l.startsWith('## 外部检索通道（DSH）'))
  expect(i, '缺 ## 外部检索通道（DSH）段').toBeGreaterThanOrEqual(0)
  const j = lines.findIndex((l, k) => k > i && l.startsWith('## '))
  const section = lines.slice(i, j < 0 ? lines.length : j)
  expect(section.length, '外部检索通道段超 14 行').toBeLessThanOrEqual(14)
  // 五要点（与宿主 tool:web_search 段「web_search 之后跟 web_fetch」同向，不另立取页次序）
  expect(text).toContain('web_search / web_fetch = 宿主 dsh-tool-web')
  expect(text).toContain('read_page / x_search = modsearch bundle')
  expect(text).toContain('tools.web_search({ queries: [...] })')
  expect(text).toContain('工具列表里没有 read_page 时用 web_fetch')
  expect(text).toContain('检索即成本')
  expect(text).toContain('引用宿主实际返回的 URL')
})

test('S8：外部检索通道段含批量/失败降级/并发闸/单轮预算（S8-C1/C2/C3）', () => {
  const text = renderProtocol({ config: Config.parse({}), probeReport: {}, roles: [] })
  // C1(a) 批量上限——DSH 依据：dsh-tool-web/lib/index.js:967 `searchMaxQueries: z.number().default(10)`
  expect(text).toContain('10 个 query')
  expect(text).toContain('批量而非多轮')
  // C1(b) 批量失败中止——依据：dsh-tool-web/src/search.ts:253-258「A failed search aborts its siblings,
  // and this function waits for every search to settle before rethrowing the first failure」+ :285-292
  expect(text).toContain('批量中任一查询失败会中止其余并抛掉已得结果')
  expect(text).toContain('降级为逐个')
  // C1(c) 并发闸——依据：dsh-web-search-deepseek/src/provider.ts:1-5「Each search costs a model turn」
  expect(text).toContain('并发检索度 <= 2')
  // C2 PTC 批量：合并为一次 tools.web_search 而非开多个 run_code 程序
  expect(text).toContain('run_code')
  expect(text).toContain('合并为一次')
  // C3 单轮预算三项 + 超时降级 + 超限即停
  expect(text).toContain('检索轮数 <= 3')
  expect(text).toContain('取页次数 <= 5')
  expect(text).toContain('60,000 字符')
  expect(text).toContain('超时即降级而非重试')
  expect(text).toContain('超限即停并向用户报告')
  // 硬约束（S2）：协议文本不得含源文件行号引用——上述 DSH 依据只写在测试注释里，不进渲染文本
  expect(text).not.toMatch(/[\w./-]+\.(?:js|ts|mjs|cjs|md|json|yml):\d+/)
})

test('S9：协议含 run_code 纪律四点（禁列与 stripTypeScriptTypes 实测拒绝集合一致）', () => {
  const text = renderProtocol({ config: Config.parse({}), probeReport: {}, roles: [] })
  expect(text).toContain('## run_code 纪律')
  // (1) erasable TypeScript 禁列——实测依据（node v24.24.0 node:module.stripTypeScriptTypes）：
  //     REJECT enum / namespace / parameter property / import equals（ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX）
  //     ALLOW type annotation / interface / type alias / satisfies / as cast
  expect(text).toContain('只写 erasable TypeScript')
  expect(text).toContain('禁 enum / namespace / 参数属性 / import = require')
  // (2) 顶层 await 合法；顶层 return **不合法**——实测：程序体内顶层 return 被工具拒绝，
  //     原始错误 'Return statement is not allowed here'；宿主 scoped-repl-evaluator.d.ts:8
  //     「Use the last top-level expression statement as the completion value」
  expect(text).toContain('顶层 await 合法')
  expect(text).toContain('顶层 return 不合法')
  expect(text).toContain('结果取最后一个顶层表达式语句')
  // (3)(4)
  expect(text).toContain('子工具调用必须 await')
  expect(text).toContain('单次程序先单工具、确认后再并发')
  // 硬约束（S2）：协议文本不得含源文件行号引用——上述依据只写在测试注释里
  expect(text).not.toMatch(/[\w./-]+\.(?:js|ts|mjs|cjs|md|json|yml):\d+/)
})

test('team 技能承载宿主工作法与五阶段纪律，双语正文均可独立执行', async () => {
  const { readFile } = await import('node:fs/promises')
  const { join, dirname } = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
  const zh = await readFile(join(root, 'assets/skills/team/SKILL.zh.md'), 'utf8')
  const en = await readFile(join(root, 'assets/skills/team/SKILL.md'), 'utf8')
  for (const doc of [zh, en]) {
    // 0.9.0 dsh 0.2.2 契约：队员原语是 subagent/subagent_fork（可命名），send_message 按名寻址；
    // spawn_teammate 是幻觉名（宿主无此工具）——断言其不再出现
    for (const tool of ['subagent', 'send_message', 'list_agents', 'team_task_create', 'team_task_update',
      'wait_agent', 'interrupt_agent', 'omd_handoff_write', 'omd_state_write', 'omd_state_clear'])
      expect(doc).toContain(tool)
    expect(doc).not.toContain('spawn_teammate')
    expect(doc).toContain('agent:') // send_message 按名寻址形状
    expect(doc).toMatch(/五阶段|five-stage/)
    expect(doc).toMatch(/team-plan/)
    expect(doc).toMatch(/team-fix/)
    expect(doc).toMatch(/叶子执行者|leaf executor/)
    expect(doc).toMatch(/互斥|mutual exclusion/)
    // interrupt_agent 默认关闭的事实必须写明（宿主 0.2.2-rc.1 subagent-interrupt-default）
    expect(doc).toMatch(/默认关闭|[Dd]isabled by default/)
  }
  expect(zh).toContain('运行时就是宿主')
  expect(zh).toContain('交接文档')
  expect(en).toMatch(/the runtime IS the host/i)
  expect(en).toContain('handoff docs')
})
