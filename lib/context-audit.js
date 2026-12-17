// lib/context-audit.js
// 0.9.0 新能力：omd_context_audit——审计每次模型请求携带的固定负载（借鉴 dsh-context-doctor）：
// 工具 schema 字符、omd 协议段/运行时 context、技能目录（分层前后）、粗估 token，并给出可执行精简建议。
// 只读、同步、零副作用；token 估算优先走宿主 ctx.tokenMeter.estimateMessage（缺席用字符启发式）。
import { tierStats } from './skills.js'

/** 字符→token 启发式：CJK 每字 1 token，其余每 4 字符 1 token（与常见分词器量级一致，仅作相对比较）。 */
export function estimateTokens(text) {
  if (typeof text !== 'string' || text.length === 0) return 0
  let cjk = 0
  for (const ch of text) if (/\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}/u.test(ch)) cjk++
  return cjk + Math.ceil((text.length - cjk) / 4)
}

/** 协议段瘦身基线（三期实证 2368 字符；超 3KiB 视为膨胀，建议检查 protocol.js）。 */
export const PROTOCOL_BUDGET_CHARS = 3 * 1024

/**
 * S5（2026-12-17）：omd 自有工具 schema 的常驻预算（字符）。
 * 上限 6,500 对应默认配置实测 6,085（S4 关闭 8 个低频工具后；基线 8,410）留约 400 字符余量；
 * 下限 3,000 防误删致能力面塌缩。
 * **这是工程余量，不是文献阈值**：Anthropic 只给「tool selection accuracy degrades once you exceed
 * 30–50 available tools」的区间，arXiv 2605.24660（机会校正度量 BoR）亦未给出硬性工具数上限。
 */
export const OMD_TOOL_SCHEMA_BUDGET_CHARS = 6500
export const OMD_TOOL_SCHEMA_MIN_CHARS = 3000

/**
 * 单个工具 schema 的常驻字符：投影到宿主 ToolSchema 形状（name/description/parameters）后取 JSON 长度。
 * 口径说明：宿主 `ctx.tools.schemas()` 返回的正是 ToolSchema（{name, description, parameters}），
 * 故与 summarizeTools 的 `JSON.stringify(s)` 在生产环境等价；差异只在测试 mock 直接捕获 defineTool
 * 原始定义（含 output/isConcurrencySafe/execute 等模型不可见字段）时出现——本函数按模型可见面计。
 */
export function toolSchemaChars(s) {
  try {
    return JSON.stringify({ name: s?.name, description: s?.description, parameters: s?.parameters }).length
  } catch {
    return String(s?.description ?? '').length
  }
}

/** omd_ 前缀工具的 schema 常驻字符合计（与 summarizeTools 的 omdChars 同归因口径）。 */
export function sumToolSchemaChars(schemas) {
  let n = 0
  for (const s of Array.isArray(schemas) ? schemas : []) {
    if (typeof s?.name === 'string' && s.name.startsWith('omd_')) n += toolSchemaChars(s)
  }
  return n
}

/** 工具 schema 列表 → 按名字前缀分组统计（omd_ 前缀单独计，便于归因到本插件）。 */
export function summarizeTools(schemas) {
  const rows = []
  for (const s of Array.isArray(schemas) ? schemas : []) {
    const name = typeof s?.name === 'string' ? s.name : '(unnamed)'
    let chars = 0
    try { chars = JSON.stringify(s).length } catch { chars = String(s?.description ?? '').length }
    rows.push({ name, chars })
  }
  rows.sort((a, b) => b.chars - a.chars)
  const total = rows.reduce((n, r) => n + r.chars, 0)
  const omd = rows.filter(r => r.name.startsWith('omd_'))
  const omdChars = omd.reduce((n, r) => n + r.chars, 0)
  return { count: rows.length, chars: total, omdCount: omd.length, omdChars, topHeaviest: rows.slice(0, 8) }
}

/**
 * 纯函数审计。所有输入由调用方采集，便于测试注入与零 I/O。
 * @param opts.tools 宿主 ToolSchema[]（ctx.tools.schemas()）
 * @param opts.protocolText 协议段渲染文本
 * @param opts.runtimeText 运行时 context 渲染文本
 * @param opts.assets loadAssets 产物（技能分层统计）
 * @param opts.estimateMessage 宿主 tokenMeter.estimateMessage（可选；签名 (message)→tokens，本函数以 {text} 包装）
 */
export function auditContext(opts = {}) {
  const tools = summarizeTools(opts.tools ?? [])
  const protocolChars = (opts.protocolText ?? '').length
  const runtimeChars = (opts.runtimeText ?? '').length
  const tiers = tierStats({ skills: opts.assets?.skills ?? [] })
  const fixedChars = tools.chars + protocolChars + runtimeChars + tiers.catalogChars
  const advice = []
  const pct = (a, b) => (b > 0 ? Math.round((100 * a) / b) : 0)

  if (tools.omdChars > 0 && pct(tools.omdChars, tools.chars) >= 20)
    advice.push(`omd_* 工具 schema 占 ${tools.omdChars}/${tools.chars} 字符（${pct(tools.omdChars, tools.chars)}%）——未用的能力面可在 Config 关闭（tools.trace/events 默认已关；codeIntel.astGrep/lsp=false；hudRoute=false 不影响 schema）`)
  if (tiers.extension > 0)
    advice.push(`技能目录 ${tiers.catalogChars} 字符：core ${tiers.core} 全文 + extension ${tiers.extension} 压缩摘要（分层已省 ${tiers.savedChars} 字符，${pct(tiers.savedChars, tiers.fullChars)}%）；再降可给长描述技能在 frontmatter 的 \`metadata.omd-summary\` 写一句话摘要（Agent Skills 规范扩展位——顶层自定义键不合规范）`)
  if (protocolChars > PROTOCOL_BUDGET_CHARS)
    advice.push(`协议段 ${protocolChars} 字符超 ${PROTOCOL_BUDGET_CHARS} 基线——检查 lib/protocol.js 是否回膨胀（路由细节应下沉工具描述）`)
  if (runtimeChars > 1500)
    advice.push(`运行时 context ${runtimeChars} 字符——降级公告/活跃模式快照偏长，检查 probe 降级项`)
  if (advice.length === 0) advice.push('固定负载在预算内，无精简建议')

  return {
    tools,
    omd: { protocolChars, runtimeChars, skillCatalogChars: tiers.catalogChars, coreSkills: tiers.core, extensionSkills: tiers.extension, savedChars: tiers.savedChars },
    fixedChars,
    estimateTokens: estimateTokens('x'.repeat(0)) + (typeof opts.estimateMessage === 'function' ? opts.estimateMessage({ text: 'x'.repeat(fixedChars) }) : estimateTokens('x'.repeat(fixedChars))),
    estimateMethod: typeof opts.estimateMessage === 'function' ? 'tokenMeter' : 'heuristic',
    advice,
  }
}

/**
 * 注册 omd_context_audit 工具。依赖 ctx.tools（核心服务恒在）与 ctx.systemPrompt（assemble 可同步渲染协议/context）。
 * 失败由调用方降级记 probeReport.contextAudit。
 * @param opts.assets loadAssets 产物（注册期快照；技能目录不随会话变）
 * @param opts.config 插件 Config
 */
export function registerContextAuditTool(ctx, defineTool, opts = {}) {
  const assets = opts.assets ?? { skills: [] }
  const config = opts.config ?? {}
  const tokenMeter = (() => { try { return ctx?.tokenMeter } catch { return undefined } })()
  const estimateMessage = typeof tokenMeter?.estimateMessage === 'function' ? (m) => Number(tokenMeter.estimateMessage(m)) : undefined

  ctx.tools.register(defineTool({
    name: 'omd_context_audit',
    description: '审计每次模型请求携带的固定负载：工具 schema 字符（含 omd_* 归因与最重 Top8）、协议段/运行时 context、'
      + '技能目录分层统计、粗估 token，并给出可执行精简建议。只读零副作用；autopilot/team 启动前或感觉"上下文变贵"时调用。',
    parameters: {},
    output: { schema: { type: 'json' }, render: (_a, v) => [{ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v ?? null) }] },
    isConcurrencySafe: () => true,
    async execute(_args, exec) {
      let tools = []
      try {
        // 宿主真实 API 是 ctx.tools.getAll()（dsh-tools/src/index.ts:387 getAll(scope?)）；
        // **ctx.tools.schemas() 在 dsh 0.3.0-rc.3 不存在**——ToolsService 只有 get(name, scope?) 与 getAll(scope?)。
        // 旧实现调 schemas() 会被 catch 静默回落 []，即本工具的工具 schema 统计在真实宿主上一直是空的
        // （2026-12-17 独立评审发现）。保留 schemas() 作旧宿主回退。
        const raw = typeof ctx.tools?.getAll === 'function'
          ? ctx.tools.getAll()
          : (typeof ctx.tools?.schemas === 'function' ? ctx.tools.schemas() : [])
        // 投影到宿主 ToolSchema 形状（模型可见面）：getAll() 返回 ToolDefinition（含 execute/output/
        // isConcurrencySafe 等模型不可见字段），直接 JSON.stringify 会高估常驻——与 S5 门禁的
        // sumToolSchemaChars 同口径。
        tools = (Array.isArray(raw) ? raw : []).map(d => ({ name: d?.name, description: d?.description, parameters: d?.parameters }))
      } catch { tools = [] }
      let protocolText = ''
      let runtimeText = ''
      try {
        // 与宿主同款 assemble：拿完整装配后按 section/context 名切片（只取 omd 两段，避免把宿主其它段算进来）
        const assembly = await ctx.systemPrompt.assemble({ agent: exec?.agent ?? {} })
        const all = [
          ...(assembly?.sections ?? []),
          ...(assembly?.contexts ?? []),
        ]
        for (const part of all) {
          const text = typeof part === 'string' ? part : (part?.text ?? '')
          const name = part?.name ?? ''
          if (name === 'oh-my-dsh:protocol') protocolText = text
          else if (name === 'oh-my-dsh:runtime') runtimeText = text
        }
      } catch { /* 装配失败按空文本审计，不阻断 */ }
      return auditContext({ tools, protocolText, runtimeText, assets, estimateMessage, config })
    },
  }))
  return { name: 'omd_context_audit' }
}
