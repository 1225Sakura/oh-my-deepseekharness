// tests/compat/host-seams.test.js
// 宿主 seam 存在性契约 + 客户端半边运行时依赖契约（缺口 6 / 8）。
// ① lib/index.js 硬 inject 的每个服务，其宿主包必须真实存在于已安装宿主树、版本 = 宿主版本，且包源码真的以
//    super(ctx, "<key>") 注册该服务名——peer 清单/ inject 清单与实装一一对应，无幻觉 seam；
//   inject 新增条目必须同步登记 SEAM_PACKAGE 映射（否则本测试红）。
// ② 退役 seam（settingsScope/settingsService/webRuntime/tools-discovery）零引用钉死。
// ③ lsp seam：宿主树有无 dsh-lsp 决定行为——缺席则 omd_lsp_query 不注册（skipped 回传）、在场则注册；
//   并把「dsh 0.2.2-rc.5 未随宿主分发 dsh-lsp」这一实况做成绊线（宿主分发后变红 → 提醒更新降级文案）。
// ④ package.json dsh.client.inject 的每个模块 id 必须仍能被宿主客户端 loader 解析：要么是第一方包的
//    lib/client.js 以 __ModuleLoader__.load({id:`<id>`}) 注册，要么是 web 前端 bundle 内联的静态模块
//    （"<id>": 键）。宿主改打包方式让 id 消失时，omd 的客户端条目会静默停在 pending（HUD 面板消失）——
//    本测试是唯一能提前变红的地方。
import { test, expect, describe } from 'vitest'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadV4Oracle, seamsRoot, hostVersion, loadHostModule } from '../helpers/host-oracle.mjs'
import { inject } from '../../lib/index.js'
import { registerStateTools } from '../../lib/state-tools.js'

const oracle = await loadV4Oracle()
const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'))
const unscope = name => name.replace('@deepseek-ai/', '')

// lib/index.js inject 服务名 → 提供它的宿主包（cordis 服务键 = 包内 super(ctx, key)）
const SEAM_PACKAGE = Object.freeze({
  tools: 'dsh-tools',
  skills: 'dsh-skill',
  systemPrompt: 'dsh-system-prompt',
  commands: 'dsh-commands',
  storage: 'dsh-storage',
  subagents: 'dsh-subagent',
})

describe.skipIf(oracle.skip)(`宿主 seam 存在性契约（已安装宿主 ${oracle.skip ? '?' : oracle.version}）`, () => {
  const seams = oracle.skip ? '' : oracle.seams

  test('inject 清单每项都登记了宿主包映射（新增 inject 必须同步登记）', () => {
    for (const svc of inject) expect(SEAM_PACKAGE, `inject 新增 ${svc} 未登记 SEAM_PACKAGE`).toHaveProperty(svc)
  })

  test('硬 inject 的 6 个 seam：宿主包存在、版本 = 宿主版本、源码以 super(ctx, key) 注册该服务', () => {
    const v = hostVersion(oracle.root)
    for (const [key, pkgName] of Object.entries(SEAM_PACKAGE)) {
      const dir = join(seams, pkgName)
      expect(existsSync(join(dir, 'package.json')), `宿主树缺 ${pkgName}（seam ${key} 已被宿主删除？）`).toBe(true)
      expect(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version, pkgName).toBe(v)
      const src = readFileSync(join(dir, 'lib', 'index.js'), 'utf8')
      expect(src, `${pkgName} 不再以 super(ctx, "${key}") 注册服务 ${key}`).toContain(`super(ctx, "${key}")`)
    }
  })

  test('inject 清单与 peerDependencies 对齐：每个硬 seam 包都在 peer 清单（非 optional）', () => {
    for (const pkgName of Object.values(SEAM_PACKAGE)) {
      const name = `@deepseek-ai/${pkgName}`
      expect(pkg.peerDependencies[name], `${name} 缺 peer`).toBeTypeOf('string')
      expect(pkg.peerDependenciesMeta?.[name]?.optional, `${name} 是硬 inject`).toBe(false)
    }
  })

  test('退役 seam 零引用（settingsScope/settingsService/webRuntime/tools-discovery）', () => {
    const RETIRED = /settingsScope|settingsService|webRuntime|tools-discovery/
    const libDir = fileURLToPath(new URL('../../lib/', import.meta.url)) // URL.pathname 会百分号编码——仓路径含空格/非 ASCII 时直接 ENOENT
    const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)])
    for (const f of walk(libDir)) {
      expect(readFileSync(f, 'utf8'), `${f} 引用了退役 seam`).not.toMatch(RETIRED)
    }
    expect(JSON.stringify(pkg)).not.toMatch(RETIRED)
  })

  test('lsp seam 按能力探测门控：ctx.lsp 缺席 → omd_lsp_query 不注册（skipped 回传）；在场 → 注册', async () => {
    const identity = d => d
    const mkCtx = (lsp) => ({
      tools: { register: () => {} },
      storage: { domain: { open: async () => ({ table: () => ({ get() {}, async put() {}, async delete() {} }), async close() {} }) } },
      ...(lsp ? { lsp } : {}),
    })
    const GATED5 = ['omd_trace_begin', 'omd_trace_event', 'omd_trace_summary', 'omd_trace_list', 'omd_events_read']
    const absent = await registerStateTools(mkCtx(null), identity, { config: { codeIntel: { lsp: true } } })
    expect(absent.lspAvailable).toBe(false)
    expect(absent.skipped).toHaveLength(9) // lsp 门控 + 5 个默认关 + S4 的 3 个（notepad_prune/ast_grep×2）；顺序无关
    expect(absent.skipped).toEqual(expect.arrayContaining(['omd_lsp_query', ...GATED5]))
    expect(absent.tools).not.toContain('omd_lsp_query')
    expect(absent.count).toBe(19) // 28 项定义清单 - 1 lsp 门控 - 5 配置默认关 - 3 S4 默认关
    expect(absent.gatedOff.map(g => g.configKey)).toEqual(expect.arrayContaining(['tools.trace', 'tools.events']))
    const present = await registerStateTools(mkCtx({ query: async () => ({ kind: 'hover', hover: null }) }), identity, { config: { codeIntel: { lsp: true } } })
    expect(present.lspAvailable).toBe(true)
    expect(present.skipped).toEqual(expect.arrayContaining(GATED5)) // lsp 在场；配置门控仍在
    expect(present.skipped).not.toContain('omd_lsp_query')
    expect(present.tools).toContain('omd_lsp_query')
    expect(present.count).toBe(20) // S4：原 23 − notepad_prune − ast_grep×2
    // 配置禁用同样不注册（codeIntel.lsp=false）
    const disabled = await registerStateTools(mkCtx({ query: async () => ({}) }), identity, { config: { codeIntel: { lsp: false } } })
    expect(disabled.skipped).toEqual(expect.arrayContaining(['omd_lsp_query', ...GATED5]))
    // 开关打开 → 默认关的全部回来（tools.trace / tools.events + S4 的 tools.notepadPrune / codeIntel.astGrep）
    const on = await registerStateTools(mkCtx({ query: async () => ({}) }), identity, { config: { codeIntel: { lsp: true, astGrep: true }, tools: { trace: true, events: true, notepadPrune: true } } })
    expect(on.skipped).toEqual([])
    expect(on.count).toBe(28)
    expect(on.gatedOff).toEqual([])
    expect(on.detail ?? '').not.toMatch(/默认关闭/)
  })

  test('dsh-subagent startActivation 契约：spec 是扁平对象（prompt/parent/agentOptions/maxDepth 顶层），运行时首行读 spec.parent.id', () => {
    // omd_delegate 的派发形状必须与已安装宿主一致（0.9.0 曾把字段嵌进 request:{} → 真宿主 TypeError，单测 stub 同样写错故绿灯）。
    const types = readFileSync(join(seams, 'dsh-subagent', 'lib', 'types', 'types.d.ts'), 'utf8');
    expect(types).toContain('interface SubagentActivationSpec extends Omit<SubagentStartRequest, \'label\' | \'signal\'>');
    const startReq = types.slice(types.indexOf('interface SubagentStartRequest'), types.indexOf('interface ResolvedSubagentStartRequest'));
    expect(startReq, 'prompt 是 SubagentStartRequest 顶层字段').toMatch(/readonly prompt: ContentBlock\[\];/);
    expect(startReq, 'parent 是 SubagentStartRequest 顶层字段').toMatch(/readonly parent: Agent;/);
    expect(startReq, 'maxDepth 是 SubagentStartRequest 顶层字段').toMatch(/readonly maxDepth\?: number;/);
    const specBlock = types.slice(types.indexOf('interface SubagentActivationSpec'), types.indexOf('interface SubagentActivation {'));
    expect(specBlock, 'spec 不得有 request 嵌套字段').not.toMatch(/readonly request\??:/);
    const runtime = readFileSync(join(seams, 'dsh-subagent', 'lib', 'index.js'), 'utf8');
    const body = runtime.slice(runtime.indexOf('async startActivation(spec)'));
    const fn = body.slice(0, body.indexOf('\n\t\t}\n') + 4);
    expect(fn, '宿主运行时读顶层 spec.parent').toMatch(/spec\.parent\.id/);
    expect(fn, '宿主运行时读顶层 spec.maxDepth').toMatch(/assertSubagentMaxDepth\(spec\.maxDepth\)/);
    expect(fn).not.toMatch(/spec\.request\b/);
  });

  test('dsh-subagent 运行时原型：omd_delegate 用到的方法都在、幻觉方法（list）不在，lib 不引用原型外方法', async () => {
    const mod = await loadHostModule(oracle.root, 'dsh-subagent')
    const rt = mod.SubagentRuntime ?? mod.default
    const proto = Object.getOwnPropertyNames(rt.prototype)
    for (const used of ['startActivation', 'getProvider', 'resolveMaxDepth']) expect(proto, 'omd_delegate 依赖 ' + used).toContain(used)
    expect(proto, 'list() 从未是宿主 API（0.9.x 的降级文案曾调用它）').not.toContain('list')
    expect(proto, 'legacy start() 在 0.2.2 线不存在').not.toContain('start')
    const delegateSrc = readFileSync(fileURLToPath(new URL('../../lib/delegate.js', import.meta.url)), 'utf8')
    expect(delegateSrc).not.toMatch(/subagents\.list\(/)
  })

  test('tierEffort 宿主契约：AgentOptions.reasoningEffort 可选且独立于 provider/model；in-process provider 声明 agentOptions 能力并合并到父选项之上', () => {
    const rt = readFileSync(join(seams, 'dsh-agent', 'lib', 'types', 'runtime-types.d.ts'), 'utf8')
    const block = rt.slice(rt.indexOf('export interface AgentOptions'), rt.indexOf('}', rt.indexOf('export interface AgentOptions')))
    expect(block).toMatch(/reasoningEffort\?: ReasoningEffortId \| undefined;/) // 可选：omd 只传 { reasoningEffort } 合法
    const spawn = readFileSync(join(seams, 'dsh-subagent-spawn-in-process', 'lib', 'index.js'), 'utf8')
    expect(spawn).toContain('agentOptions: true') // 能力声明：omd_delegate 走 agentOptions 下发模型/档位
    expect(spawn).toMatch(/merged over the parent/) // 合并语义：只配档位不配模型时 provider/model 继承父会话
  })

  test('宿主实况绊线：dsh 0.2.2-rc.5 未随宿主分发 dsh-lsp / dsh-lsp-stdio（分发后本测试变红 → 更新降级文案与 README）', () => {
    expect(existsSync(join(seams, 'dsh-lsp'))).toBe(false)
    expect(existsSync(join(seams, 'dsh-lsp-stdio'))).toBe(false)
  })
})

describe.skipIf(oracle.skip)('客户端半边运行时依赖契约（dsh.client.inject 在宿主客户端可解析）', () => {
  const seams = oracle.skip ? '' : oracle.seams
  const assetsDir = join(seams, 'dsh-web-frontend', 'dist', 'assets')
  const frontendJs = existsSync(assetsDir)
    ? readdirSync(assetsDir).filter(f => f.endsWith('.js')).map(f => readFileSync(join(assetsDir, f), 'utf8'))
    : []

  test('前置：宿主 web 前端 bundle 可定位', () => {
    expect(frontendJs.length).toBeGreaterThan(0)
  })

  test('package.json dsh.client.inject 非空且每项在宿主客户端可解析（包模块注册或前端内联静态模块键）', () => {
    const ids = pkg.dsh?.client?.inject
    expect(Array.isArray(ids)).toBe(true)
    expect(ids.length).toBeGreaterThan(0)
    expect(pkg.dsh.client.platform).toBe('web')
    for (const id of ids) {
      const clientJs = join(seams, unscope(id), 'lib', 'client.js')
      const asPackage = existsSync(clientJs) && readFileSync(clientJs, 'utf8').includes(`__ModuleLoader__.load({id:\`${id}\``)
      const asStaticModule = frontendJs.some(text => text.includes(`"${id}":`))
      expect(asPackage || asStaticModule, `${id} 在宿主客户端不可解析（非包模块、非前端静态模块）——omd HUD 面板会静默 pending`).toBe(true)
    }
  })

  test('lib/client.js 的 cordis 服务 inject（slots/sidebarRightTabs）逐项由已声明的 inject 模块提供', () => {
    const clientSrc = readFileSync(new URL('../../lib/client.js', import.meta.url), 'utf8')
    const m = clientSrc.match(/exports\.inject\s*=\s*\[([^\]]*)\]/)
    expect(m, 'lib/client.js 缺 exports.inject').not.toBeNull()
    const services = [...m[1].matchAll(/['"]([A-Za-z]+)['"]/g)].map(x => x[1])
    expect(services.sort()).toEqual(['sidebarRightTabs', 'slots'])
    const declared = pkg.dsh.client.inject
    // sidebarRightTabs：第一方包 dsh-client-ui-sidebar-right 的 client.js 提供该服务并拥有 omd 用的槽位名
    const sidebarRight = readFileSync(join(seams, 'dsh-client-ui-sidebar-right', 'lib', 'client.js'), 'utf8')
    expect(declared).toContain('@deepseek-ai/dsh-client-ui-sidebar-right')
    expect(sidebarRight).toContain('sidebarRightTabs')
    expect(sidebarRight).toContain('sidebar.right.pane.tab') // lib/client.js 注册的槽位（slots.inject / slots.register）
    // slots：0.2.2 线是前端内联静态模块（非 npm 包），0.2.3 起成真包（自己的 lib/client.js 注册 id）——
    // 形态无关地钉「可解析」：包注册 或 前端内联键，二者必有其一；槽位名契约由上一行覆盖（预飞行 2026-12-09 实测两线皆绿）
    expect(declared).toContain('@deepseek-ai/dsh-client-ui-slots')
    const slotsPkg = join(seams, 'dsh-client-ui-slots', 'lib', 'client.js')
    const asPackage = existsSync(slotsPkg) && readFileSync(slotsPkg, 'utf8').includes(`__ModuleLoader__.load({id:\`@deepseek-ai/dsh-client-ui-slots\``)
    const asInline = frontendJs.some(t => t.includes('"@deepseek-ai/dsh-client-ui-slots":'))
    expect(asPackage || asInline, 'slots 模块既非包注册也非前端内联——HUD 面板会静默 pending').toBe(true)
    console.log('INFO  slots 形态: ' + (asPackage ? 'package' : 'inline-static-module'))
    expect(clientSrc).toContain("slots.inject('sidebar.right.pane.tab'")
  })
})
