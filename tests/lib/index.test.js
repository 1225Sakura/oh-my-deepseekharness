// tests/lib/index.test.js
import { test, expect } from 'vitest'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, setup, name, inject, Config } from '../../lib/index.js'

function mockCtx() {
  const reg = { sections: [], contexts: [], skills: [], commands: [], tools: [], effects: [] }
  return {
    reg,
    ctx: {
      systemPrompt: { section: (s) => reg.sections.push(s), context: (c) => reg.contexts.push(c) },
      skills: { register: (s) => reg.skills.push(s) },
      commands: { register: (c) => reg.commands.push(c) },
      tools: { register: (t) => reg.tools.push(t) },
      // 宿主真实 API 形状（§7-7 核验）：domain.open → Domain，table 同步 get / 异步 put+delete
      storage: {
        domain: {
          open: async () => ({
            table: () => ({ get() {}, async put() {}, async delete() {} }),
            async close() {},
          }),
        },
      },
      effect: (fn) => reg.effects.push(fn),
      on: () => {},
    },
  }
}

test('插件导出符合 cordis 约定', () => {
  expect(name).toBe('oh-my-dsh')
  expect(inject).toContain('systemPrompt')
  expect(inject).toContain('skills')
  expect(inject).toContain('commands')
  expect(inject).toContain('tools')
  // M1.1：storage 必须进 inject（cordis 未 inject 服务访问抛错；dsh-base 保证其存在）
  expect(inject).toContain('storage')
  expect(typeof Config.parse).toBe('function')
})

test('apply 全量注册：1 section + 1 context + skill + 3 命令 + 4 记忆工具 + 27 工具（默认：trace×4/events_read 配置关闭）', async () => {
  const { ctx, reg } = mockCtx()
  const assetsRoot = await mkdtemp(join(tmpdir(), 'omd-'))
  await mkdir(join(assetsRoot, 'skills', 'x'), { recursive: true })
  await writeFile(join(assetsRoot, 'skills', 'x', 'SKILL.zh.md'), '---\nname: x\ndescription: d\n---\nbody\n')
  await mkdir(join(assetsRoot, 'agents'), { recursive: true })
  await writeFile(join(assetsRoot, 'agents', 'r.zh.md'), '---\nname: omd-agent-r\ndescription: d\ntier: low\n---\nrole\n')
  // defineTool 经 opts 注入（计划任务 14 步骤 4 授权）：测试传 identity，实装默认 import @deepseek-ai/dsh-tools
  await apply(ctx, Config.parse({}), { assetsRoot, defineTool: (x) => x })
  expect(reg.sections).toHaveLength(1)
  expect(reg.contexts).toHaveLength(1)
  expect(reg.skills).toHaveLength(1)   // A2 契约：角色卡退出模型目录，仅技能注册（fixture 规模；真实 assets 是 50 技能+33 角色卡不注册）
  expect(reg.commands).toHaveLength(3)
  // S4（2026-12-17）：默认再关 8 个——诊断族 5（tools.diagnostics=false）+ omd_notepad_prune（tools.notepadPrune=false）
  // + omd_ast_grep_search/replace（codeIntel.astGrep=false）。38 定义 − lsp_query（mock 无 ctx.lsp 缝）− 5 默认关
  // （trace×4/events_read）− 8（S4 新增默认关）− omd_delegate（mock 无 subagents 缝）= 23。
  expect(reg.tools).toHaveLength(23)
  // 真实宿主上有 subagents 缝 → 默认注册 24（无缝）/ 25（有 lsp 缝）；本文件的 23/24 比真值各少 1（独立评审 2026-12-09 MEDIUM）
  // §7-2 核验：dsh-system-prompt 的 section/context 均强制有限 order；text 必须同步求值
  expect(Number.isFinite(reg.sections[0].order)).toBe(true)
  expect(Number.isFinite(reg.contexts[0].order)).toBe(true)
  expect(typeof reg.sections[0].text()).toBe('string')
  expect(typeof reg.contexts[0].text()).toBe('string')
  // domain close 已经 ctx.effect 注册（cordis 配置变更重放插件时 dispose）
  expect(reg.effects.length).toBeGreaterThan(0)
})

// M1.1 核心回归：storage 探测 ok 时记忆工具真实注册（修复前 inject 缺 storage →
// cordis 访问抛错 → 误判 unavailable → 记忆工具永远不注册）
test('storage ok → probeReport.storage=ok 且 4 个记忆工具真实注册（31 工具同场）', async () => {
  const { ctx, reg } = mockCtx()
  const assetsRoot = await mkdtemp(join(tmpdir(), 'omd-'))
  await mkdir(join(assetsRoot, 'skills', 'x'), { recursive: true })
  await writeFile(join(assetsRoot, 'skills', 'x', 'SKILL.zh.md'), '---\nname: x\ndescription: d\n---\nbody\n')
  await mkdir(join(assetsRoot, 'agents'), { recursive: true })
  const { probeReport } = await setup(ctx, Config.parse({}), { assetsRoot, defineTool: (x) => x })
  expect(probeReport.storage.status).toBe('ok')
  expect(probeReport.memoryTools.status).toBe('ok')
  expect(probeReport.stateTools.status).toBe('ok')
  expect(reg.tools.filter(t => t.name.startsWith('omd_memory_')).map(t => t.name).sort())
    .toEqual(['omd_memory_delete', 'omd_memory_get', 'omd_memory_list', 'omd_memory_set'])
  expect(reg.tools.filter(t => !t.name.startsWith('omd_memory_'))).toHaveLength(19) // 32 - lsp_query - 5 默认关 - 8 S4 默认关（mock ctx 无 lsp 缝）
  // hooksBridge unavailable 不进降级公告（二期前置项）
  expect(reg.contexts[0].text()).not.toContain('hooksBridge')
})

test('0.9.0 四新能力独立注册：probe 四项 ok（defend 带 mode=monitor）、五个工具名在册、hook 收到 lookout 注入', async () => {
  const { ctx, reg } = mockCtx()
  const assetsRoot = await mkdtemp(join(tmpdir(), 'omd-'))
  await mkdir(join(assetsRoot, 'skills', 'x'), { recursive: true })
  await writeFile(join(assetsRoot, 'skills', 'x', 'SKILL.zh.md'), '---\nname: x\ndescription: d\n---\nbody\n')
  await mkdir(join(assetsRoot, 'agents'), { recursive: true })
  // S4：本用例验证四新能力的**注册面**，故显式开 tools.diagnostics（默认关时它们不注册，见 S4-C2）。
  const { probeReport } = await setup(ctx, Config.parse({ tools: { diagnostics: true } }), { assetsRoot, defineTool: (x) => x })
  expect(probeReport.contextAudit.status).toBe('ok')
  expect(probeReport.lookout.status).toBe('ok')
  expect(probeReport.interventions.status).toBe('ok')
  expect(probeReport.defend.status).toBe('ok')
  expect(probeReport.defend.detail).toBe('mode=monitor')
  const names = reg.tools.map(t => t.name)
  for (const n of ['omd_context_audit', 'omd_lookout', 'omd_interventions', 'omd_defend_report', 'omd_defend_scan'])
    expect(names, n).toContain(n)
  // 状态面里 LSP 收敛为单工具；旧进程管理工具不再出现。0.9.1：mock ctx 无 ctx.lsp 缝 → omd_lsp_query 不注册（能力探测显式降级）
  expect(names).not.toContain('omd_lsp_query')
  expect(probeReport.codeIntel.detail).toContain('omd_lsp_query 未注册')
  expect(probeReport.codeIntel.detail).toContain('0.2.2-rc.5 未随宿主分发 dsh-lsp')
  for (const gone of ['omd_lsp_start', 'omd_lsp_stop', 'omd_lsp_status', 'omd_lsp_document_symbols', 'omd_lsp_diagnostics'])
    expect(names, gone).not.toContain(gone)
  // 降级公告不含四新能力（全 ok 不公告）
  const ctxText = reg.contexts[0].text()
  for (const k of ['contextAudit', 'lookout', 'interventions', 'defend']) expect(ctxText).not.toContain(k)
})

test('0.9.1 宿主 ctx.lsp 缝在场 → omd_lsp_query 注册（32 工具）、probe codeIntel 无降级 detail', async () => {
  const { ctx, reg } = mockCtx()
  ctx.lsp = { query: async () => ({ kind: 'hover', hover: null }) }
  const assetsRoot = await mkdtemp(join(tmpdir(), 'omd-'))
  await mkdir(join(assetsRoot, 'skills', 'x'), { recursive: true })
  await writeFile(join(assetsRoot, 'skills', 'x', 'SKILL.zh.md'), '---\nname: x\ndescription: d\n---\nbody\n')
  const { probeReport } = await setup(ctx, Config.parse({}), { assetsRoot, defineTool: (x) => x })
  expect(reg.tools.map(t => t.name)).toContain('omd_lsp_query')
  expect(reg.tools).toHaveLength(24) // S4：原 32 − 8 默认关；真值 25：mock 无 subagents 缝，omd_delegate 未注册
  expect(probeReport.codeIntel.detail ?? '').not.toContain('未注册')
})

test('codeIntel.lsp=false 且宿主有缝 → probe 如实报「配置禁用」（不冒充「宿主未提供缝」）；lsp_query 不注册', async () => {
  const { ctx, reg } = mockCtx()
  ctx.lsp = { query: async () => ({ kind: 'hover', hover: null }) }
  const assetsRoot = await mkdtemp(join(tmpdir(), 'omd-'))
  await mkdir(join(assetsRoot, 'skills', 'x'), { recursive: true })
  await writeFile(join(assetsRoot, 'skills', 'x', 'SKILL.zh.md'), '---\nname: x\ndescription: d\n---\nbody\n')
  const { probeReport } = await setup(ctx, Config.parse({ codeIntel: { lsp: false } }), { assetsRoot, defineTool: (x) => x })
  expect(reg.tools.map(t => t.name)).not.toContain('omd_lsp_query')
  expect(probeReport.codeIntel.detail).toContain('配置禁用')
  expect(probeReport.codeIntel.detail).not.toContain('宿主未提供')
})

test('0.9.0 四新能力任一失败独立降级：probe 记 failure、其余与插件本体不受影响', async () => {
  const { ctx, reg } = mockCtx()
  // 令 contextAudit 失败：schemas 抛错在 execute 期才发生，注册期失败面是 ctx.tools.register 抛——只对 omd_context_audit 抛
  const origRegister = ctx.tools.register
  ctx.tools.register = (t) => { if (t.name === 'omd_context_audit') throw new Error('audit boom'); return origRegister(t) }
  const assetsRoot = await mkdtemp(join(tmpdir(), 'omd-'))
  await mkdir(join(assetsRoot, 'skills', 'x'), { recursive: true })
  await writeFile(join(assetsRoot, 'skills', 'x', 'SKILL.zh.md'), '---\nname: x\ndescription: d\n---\nbody\n')
  await mkdir(join(assetsRoot, 'agents'), { recursive: true })
  // S4：本用例验证 contextAudit 注册失败的**独立降级**，故显式开 tools.diagnostics（默认关时根本不注册）。
  const { probeReport } = await setup(ctx, Config.parse({ tools: { diagnostics: true } }), { assetsRoot, defineTool: (x) => x })
  expect(probeReport.contextAudit.status).toBe('failure')
  expect(probeReport.contextAudit.detail).toContain('audit boom')
  expect(probeReport.lookout.status).toBe('ok')
  expect(probeReport.interventions.status).toBe('ok')
  expect(probeReport.defend.status).toBe('ok')
  // 降级公告含 contextAudit
  expect(reg.contexts[0].text()).toContain('contextAudit')
})

test('核心服务缺失时 apply 启动即报错（规格 §6.1 例外条款）', async () => {
  const { ctx } = mockCtx()
  delete ctx.systemPrompt
  await expect(apply(ctx, Config.parse({}), { assetsRoot: '/nonexistent' })).rejects.toThrow()
})

test('D5-A 接线：web 宿主上 apply 注册的 hud.json 路由，经 index.js 装配的 hudContext 可达（detail.context 五字段齐全，无降级告警）', async () => {
  const { ctx } = mockCtx()
  let route = null
  ctx.webServer = { register: (r) => { route = r; return () => {} } }
  ctx.effect = (fn) => { fn(); return () => {} } // 立即执行托管注册（宿主语义）
  // 夹具补齐：HUD 读状态面要枚举 keys（mockCtx 的极简表没有 keys）
  ctx.storage = { domain: { open: async () => ({ table: () => ({ get() {}, keys: () => [], async put() {}, async delete() {} }), async close() {} }) } }
  const warns = []
  ctx.logger = { info() {}, warn: (m) => warns.push(String(m)) }
  const assetsRoot = await mkdtemp(join(tmpdir(), 'omd-'))
  try {
    await mkdir(join(assetsRoot, 'skills', 'x'), { recursive: true })
    await writeFile(join(assetsRoot, 'skills', 'x', 'SKILL.zh.md'), '---\nname: x\ndescription: d\n---\nbody\n')
    await mkdir(join(assetsRoot, 'agents'), { recursive: true })
    await apply(ctx, Config.parse({ hudPreset: 'full' }), { assetsRoot, defineTool: (x) => x })
    expect(route, 'hud 路由已注册').not.toBeNull()
    const res = { writeHead(code, h) { this.status = code; this.headers = h }, end(b) { this.body = b } }
    await route.handler({ method: 'GET', url: '/oh-my-dsh/hud.json?cwd=' + encodeURIComponent(assetsRoot) }, res)
    expect(res.status, String(res.body)).toBe(200)
    const payload = JSON.parse(res.body)
    expect(payload.detail.context).toEqual({ protocolChars: expect.any(Number), skills: 1, core: 0, extension: 1, catalogChars: 1 })
    expect(payload.detail.context.protocolChars).toBeGreaterThan(100) // 与注入同源的 renderProtocol({config})
    expect(payload.card).toContain('上下文: 协议段')
    expect(warns.filter(w => /HUD 上下文面缺席/.test(w))).toEqual([])
  } finally { await rm(assetsRoot, { recursive: true, force: true }) }
})

// ---------- E2/E3（2026-12-21）：web 通道公告按 agent scope 现采；webLane 不进通用降级列表 ----------

test('E2/E3：PTC root（getAll(agent) 只返回 run_code）下不误报外部检索缺席/未就绪；webLane 不进通用降级列表', async () => {
  const { ctx, reg } = mockCtx()
  const assetsRoot = await mkdtemp(join(tmpdir(), 'omd-'))
  try {
    await mkdir(join(assetsRoot, 'skills', 'x'), { recursive: true })
    await writeFile(join(assetsRoot, 'skills', 'x', 'SKILL.zh.md'), '---\nname: x\ndescription: d\n---\nbody\n')
    await mkdir(join(assetsRoot, 'agents'), { recursive: true })
    const { probeReport } = await setup(ctx, Config.parse({}), { assetsRoot, defineTool: (x) => x })
    // probe.webLane 仍在（供 /omd-doctor 参考），但运行时公告不再用它
    expect(probeReport.webLane).toBeDefined()
    // E3：webLane 不进通用降级列表（否则同一件事公告两遍）
    expect(reg.contexts[0].text()).not.toContain('webLane')
    // E2：模拟 PTC root —— getAll(agent) 只返回 run_code 程序入口；get 只认 run_code
    ctx.tools.getAll = (scope) => (scope ? [{ name: 'run_code' }] : [{ name: 'web_search' }, { name: 'web_fetch' }])
    ctx.tools.get = (name) => (name === 'run_code' ? { name } : undefined)
    const text = reg.contexts[0].text({ agent: { session: { header: { cwd: assetsRoot } } } })
    expect(text).not.toContain('外部检索')
    expect(text).not.toContain('已注册但本路由未就绪')
    expect(text).not.toContain('web_search')
    expect(text).not.toContain('web_fetch')
    expect(text).not.toContain('webLane')
  } finally { await rm(assetsRoot, { recursive: true, force: true }) }
})

test('E2：原生 root 下按 ctx.tools.get(name, agent) 现采 —— 真正的缺席才报缺席（且 webLane 不重复公告）', async () => {
  const { ctx, reg } = mockCtx()
  const assetsRoot = await mkdtemp(join(tmpdir(), 'omd-'))
  try {
    await mkdir(join(assetsRoot, 'skills', 'x'), { recursive: true })
    await writeFile(join(assetsRoot, 'skills', 'x', 'SKILL.zh.md'), '---\nname: x\ndescription: d\n---\nbody\n')
    await mkdir(join(assetsRoot, 'agents'), { recursive: true })
    await setup(ctx, Config.parse({}), { assetsRoot, defineTool: (x) => x })
    // 原生 root：getAll(agent) 不含 run_code；web_search/web_fetch 可用，read_page/x_search 真缺席
    const defs = { web_search: { name: 'web_search' }, web_fetch: { name: 'web_fetch' } }
    ctx.tools.getAll = () => [{ name: 'read' }]
    ctx.tools.get = (name, scope) => (scope ? defs[name] : (defs[name] ?? undefined))
    const text = reg.contexts[0].text({ agent: { session: { header: { cwd: assetsRoot } } } })
    expect(text).toContain('外部检索')
    expect(text).toContain('web_search/web_fetch 可用')
    expect(text).toContain('read_page/x_search 缺席')
    expect(text).toContain('read_page 缺席时用 web_fetch 取原文')
    expect(text).not.toContain('webLane')
  } finally { await rm(assetsRoot, { recursive: true, force: true }) }
})
