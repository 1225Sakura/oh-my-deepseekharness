// lib/state-tools.js
// 一期 dsh-native 改造（2026-11-16）：omd-state stdio MCP 子进程 → ctx.tools.register 进程内直注册。
// 单一来源不变：工具实现与 zod 输入 schema 仍由 lib/state/tools/*.mjs 的 registerXTools(env) 声明
// （原 MCP 绑定层原样保留）；本文件用收集器假 server 捕获 registerTool(name, meta, handler) 规格，
// 经 z.toJSONSchema 编译为宿主 defineTool 参数描述符后逐个 ctx.tools.register。
//
// 相比 MCP wire 面的体验增量：
// - cwd/sessionId 不再要求模型传入：execute 时从 exec.agent.session.header 自动派生
//   （cwd 保留为可选覆盖参数——多仓/worktree 锚场景显式传；sessionId 永不外露，杜绝跨会话冒名）；
// - 宿主对 args 先做 schema 校验（路径级违规信息），zod safeParse 保留精确校验语义；
// - 子进程/stdio/冒烟探针/reconnect/OMD_STATE_DIR env 传递整类故障域删除。
import { z } from 'zod'
import { openStateDomain } from './state-domain.js'
import { registerStateTools as registerStateToolsMcp } from './state/tools/state.mjs'
import { registerNotepadTools } from './state/tools/notepad.mjs'
import { registerPrdTools } from './state/tools/prd.mjs'
import { registerHandoffTools } from './state/tools/handoff.mjs'
import { registerTraceTools } from './state/tools/trace.mjs'
import { registerEventsTools } from './state/tools/events.mjs'
import { registerHudTools } from './state/tools/hud.mjs'
import { registerCodeIntelTools } from './state/tools/codeintel.mjs'

const REGISTRARS = [
  registerStateToolsMcp, registerNotepadTools, registerPrdTools, registerHandoffTools,
  registerTraceTools, registerEventsTools, registerHudTools,
  registerCodeIntelTools,
]

/**
 * 工具运行环境：与原 MCP server env 同形（工具模块契约不变；env 字符串中转已删）。
 * @param config 插件 Config（stateDir/codeIntel/team.staleAfterMs）
 * @param opts.lsp 宿主 ctx.lsp 缝（可选注入；缺席时 lsp_query 不注册——见 registerStateTools）
 */
export function buildEnv(config, opts = {}) {
  const teamStaleAfterMs = Number(config?.team?.staleAfterMs)
  return {
    stateDir: config?.stateDir ?? '.omd',
    codeIntel: config?.codeIntel ?? {},
    lsp: opts?.lsp ?? null,
    teamStaleAfterMs: Number.isFinite(teamStaleAfterMs) ? teamStaleAfterMs : undefined,
  }
}

/**
 * 收集器：假 server 捕获全部 registerTool 规格（名称/描述/zod 形状/处理器）。
 * 绑定层零改动——MCP SDK 的 registerTool 形态成为可替换传输缝。
 * 模块级容错：单个模块 makeXTools 抛错（如 env.table 缺席的 state/hud 依赖面）
 * 记入 failures 而非整体崩——storage 缺席时其余工具照常注册。
 */
export function collectSpecs(env, registrars = REGISTRARS) {
  const specs = []
  const failures = []
  const fakeServer = { registerTool: (name, meta, handler) => specs.push({ name, ...meta, handler }) }
  for (const register of registrars) {
    try {
      const before = specs.length
      register(fakeServer, env)
      if (specs.length === before) failures.push({ registrar: register.name || String(register), error: '注册了 0 个工具' })
    } catch (e) {
      failures.push({ registrar: register.name || String(register), error: String(e?.message ?? e) })
    }
  }
  return { specs, failures }
}

/** MCP 处理器返回形态（jsonOut）→ 结构化值；非 content 形状原样透传（防御）。 */
function unwrapContent(res) {
  const text = res?.content?.find(b => b?.type === 'text')?.text
  if (typeof text !== 'string') return res
  try { return JSON.parse(text) } catch { return text }
}

/** JSON Schema 节点 → 宿主参数描述符（宽类型面；精确校验仍由 zod safeParse 执行）。 */
function nodeToDescriptor(node) {
  const { description, type, enum: enums, items, additionalProperties } = node ?? {}
  const desc = description ? { description } : {}
  if (typeof type === 'string') {
    if (type === 'string')
      return { type: 'string', ...(Array.isArray(enums) && enums.length > 0 ? { enum: enums } : {}), ...desc }
    if (type === 'number' || type === 'integer') return { type: 'number', ...desc }
    if (type === 'boolean') return { type: 'boolean', ...desc }
    if (type === 'array')
      return { type: 'array', ...(items ? { items: nodeToDescriptor(items) } : {}), ...desc }
    if (type === 'object' && additionalProperties === false && node.properties) {
      const properties = {}
      for (const [k, v] of Object.entries(node.properties)) properties[k] = nodeToDescriptor(v)
      return { type: 'object', properties, additionalProperties: true, ...desc }
    }
  }
  return { type: 'json', ...desc } // 联合/record/未知形态一律任意 JSON 值
}

/**
 * zod 形状 → 宿主参数描述符表 + json 形态键清单。
 * - sessionId 剔除（execute 自动派生，模型面不可见——所有权冒名整类消除）；
 * - cwd 降为可选覆盖（缺省=会话工作区锚）；
 * - required 面随剔除/降级同步收缩；
 * - jsonKeys = type:'json' 的参数键（宿主/客户端链路会把嵌套对象字符串化传输——
 *   上游同款怪癖，state.mjs 绑定层注释「有意修正 OMC 字符串传输怪癖」的 DSH 重现，
 *   execute 侧须宽容 parse）。
 */
export function shapeToParameters(shape) {
  const jsonSchema = z.toJSONSchema(z.object(shape), { io: 'input', unrepresentable: 'any' })
  const required = new Set(jsonSchema.required ?? [])
  const parameters = {}
  const jsonKeys = []
  for (const [key, node] of Object.entries(jsonSchema.properties ?? {})) {
    if (key === 'sessionId') continue
    if (key === 'cwd') {
      parameters[key] = { type: 'string', description: '工作区绝对路径锚；缺省=当前会话工作区（多仓/worktree 场景显式传）' }
      continue
    }
    const base = nodeToDescriptor(node)
    if (base.type === 'json') jsonKeys.push(key)
    parameters[key] = required.has(key) ? { ...base, required: true } : base
  }
  return { parameters, jsonKeys }
}

/** 通用输出 render：字符串原样（hud 卡面），其余紧凑 JSON。 */
function renderSpecValue(_args, value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? null)
  return [{ type: 'text', text }]
}

/** 单个收集规格 → 宿主 defineTool（自动派生 + 双层校验 + jsonOut 解包 + 字符串化参数宽容 parse）。 */
function toNativeTool(spec, defineTool) {
  const zodShape = z.object(spec.inputSchema)
  const { parameters, jsonKeys } = shapeToParameters(spec.inputSchema)
  const jsonKeySet = new Set(jsonKeys)
  // 上游同款怪癖修正（state.mjs「OMC 字符串传输怪癖」DSH 重现）：json 形态参数若以
  // 字符串到达（客户端链路字符串化嵌套对象），先尝试 parse；parse 失败原样保留——
  // 让 zod 给出精确的类型报错，绝不静默吞掉畸形载荷。
  const coerce = (args) => {
    const out = { ...args }
    for (const key of jsonKeySet) {
      const v = out[key]
      if (typeof v === 'string') {
        const s = v.trim()
        if (s.startsWith('{') || s.startsWith('[')) {
          try { out[key] = JSON.parse(s) } catch { /* 保留原串，交给 zod 报精确错误 */ }
        }
      }
    }
    return out
  }
  return defineTool({
    name: `omd_${spec.name}`,
    description: spec.description,
    parameters,
    output: { schema: { type: 'json' }, render: renderSpecValue },
    async execute(args, exec) {
      const header = exec?.agent?.session?.header
      const cwd = typeof args?.cwd === 'string' && args.cwd.length > 0 ? args.cwd : header?.cwd
      if (typeof cwd !== 'string' || cwd.length === 0)
        throw new Error(`omd_${spec.name}: 无法确定工作区锚——当前会话未携带 cwd 且未显式传 cwd 参数`)
      const callArgs = coerce({ ...args, cwd, sessionId: header?.id })
      const parsed = zodShape.safeParse(callArgs)
      if (!parsed.success) {
        const issues = parsed.error.issues
          .map(i => `${i.path.join('.') || '(root)'}: ${i.message}`).join('；')
        throw new Error(`omd_${spec.name}: 参数校验失败——${issues}`)
      }
      const value = unwrapContent(await spec.handler(parsed.data))
      return value === undefined ? null : value
    },
  })
}

/**
 * 注册状态面工具（进程内）：storageDomain 域接入（openStateDomain）后 env.table 注入。
 * state×5 + hud×2 依赖 table；storage 缺席/打开失败 → 这两个模块降级（failures），
 * 其余工具照常注册。lsp_query 依赖宿主 ctx.lsp 缝，缺席时不注册（skipped 回传）。
 * 整体注册面失败（如 defineTool 抛错）由调用方 catch 降级。
 * @returns { count, tools, skipped, gatedOff, table, failures, status, detail, lspAvailable, lspSkipReason }（probeReport.stateTools 消费；gatedOff=配置默认关闭的工具族）
 */
export async function registerStateTools(ctx, defineTool, opts = {}) {
  let table = null
  let openError = null
  try {
    if (ctx?.storage) table = await openStateDomain(ctx)
  } catch (e) { openError = String(e?.message ?? e) }
  // 宿主 LSP 缝 feature-detect：cordis 对未 inject 服务的属性访问抛错 = 缺席（delegate 同款 tryGet 纪律）
  let lsp = null
  try { lsp = typeof ctx?.lsp?.query === 'function' ? ctx.lsp : null } catch { lsp = null }
  // probeReport.codeIntel.lsp 消费：宿主缝在場且未被配置禁用。lspSkipReason 区分两个成因（评审 2026-12-03：
  // 「配置禁用」不得被报成「宿主未提供缝」）—— seam-absent / config-disabled / null（已注册）
  const lspSeamPresent = Boolean(lsp && typeof lsp.query === 'function')
  const lspConfigDisabled = opts.config?.codeIntel?.lsp === false
  const lspAvailable = lspSeamPresent && !lspConfigDisabled
  const lspSkipReason = lspAvailable ? null : (lspConfigDisabled ? 'config-disabled' : 'seam-absent')
  const { specs, failures } = collectSpecs({ ...buildEnv(opts.config, { lsp }), table })
  const tools = []
  const skipped = []
  // 配置门控（工具面瘦身，2026-12-09）：低使用工具族默认不注册——每个工具的定义都进每次请求的 schema，
  // dogfooding 六个月 trace×4 零使用、events_read 仅个位数。定义仍在 collectSpecs 的 28 项清单（文档计数契约不变）。
  const toolsCfg = opts.config?.tools ?? {}
  // 显式集合而非前缀匹配（独立评审 2026-12-09 LOW）：未来新增的 trace_* 工具默认注册，要门控必须显式入表
  const GATED_TOOLS = Object.freeze({ trace_begin: 'trace', trace_event: 'trace', trace_summary: 'trace', trace_list: 'trace', events_read: 'events', notepad_prune: 'notepadPrune' })
  const gatedFamily = name => (Object.hasOwn(GATED_TOOLS, name) ? GATED_TOOLS[name] : null)
  // S4（2026-12-17）：ast_grep_* 走 codeIntel 命名空间（不是 tools.*），故单列一张表。
  // 依据：全量语料 3,198 会话实测两族零调用；证据强度低（0.9.0 新增，窗口约 1 周）。
  const CODEINTEL_GATED = Object.freeze({ ast_grep_search: 'astGrep', ast_grep_replace: 'astGrep' })
  const gatedOff = []
  for (const spec of specs) {
    const fam = gatedFamily(spec.name)
    if (fam && toolsCfg[fam] !== true) {
      skipped.push(`omd_${spec.name}`)
      gatedOff.push({ tool: `omd_${spec.name}`, family: fam, configKey: `tools.${fam}` })
      continue
    }
    const ciFam = Object.hasOwn(CODEINTEL_GATED, spec.name) ? CODEINTEL_GATED[spec.name] : null
    if (ciFam && opts.config?.codeIntel?.[ciFam] !== true) {
      skipped.push(`omd_${spec.name}`)
      gatedOff.push({ tool: `omd_${spec.name}`, family: ciFam, configKey: `codeIntel.${ciFam}` })
      continue
    }
    // 能力探测显式降级（宿主 seam 契约，dsh 0.2.2-rc.5 实况）：lsp_query 只在宿主 ctx.lsp 缝在场且
    // 未被配置禁用时注册。缝缺席（dsh-lsp / dsh-lsp-stdio 未随 0.2.2-rc.5 宿主分发）时注册一个必然
    // 报错的工具只会污染 schema 并诱导模型空耗一轮。定义仍留在 collectSpecs 的 28 项清单（文档计数
    // 契约不变）；降级原因由 index.js probeReport.codeIntel.detail 公告。
    if (spec.name === 'lsp_query' && !lspAvailable) { skipped.push(`omd_${spec.name}`); continue }
    ctx.tools.register(toNativeTool(spec, defineTool))
    tools.push(`omd_${spec.name}`)
  }
  let status
  let detail
  if (failures.length === 0) {
    status = 'ok'
  } else if (table === null) {
    status = 'skipped'
    detail = `storageDomain 域未接入${openError ? `（${openError}）` : ''}——state/hud 依赖面 ${failures.length} 模块缺席，其余 ${tools.length} 个照常`
  } else {
    status = 'failure'
    detail = failures.map(f => `${f.registrar}: ${f.error}`).join('；')
  }
  if (!detail && gatedOff.length)
    detail = `默认关闭 ${gatedOff.length} 个（Config 可开）：${[...new Set(gatedOff.map(g => g.configKey))].map(k => `${gatedOff.filter(g => g.configKey === k).map(g => g.tool).join('/')}（${k}=true）`).join('、')}`
  return { count: tools.length, tools, skipped, gatedOff, table, failures, status, detail, lspAvailable, lspSkipReason }
}
