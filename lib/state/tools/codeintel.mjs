// lib/state/tools/codeintel.mjs
// 代码智能工具面（0.9.0 起全部走宿主缝）：
// - ast_grep_search / ast_grep_replace：实现拆至 ./codeintel-astgrep.mjs（本文件只装配）；
//   @ast-grep/napi 结构化语法检索/重写（动态 import，原生依赖缺席 → 显式报错，不静默降级）
// - lsp_query：宿主 ctx.lsp 能力缝的薄适配器（单工具 4 操作：definition/references/implementation/hover）。
//   0.9.0 决策「迁移到宿主 seam」：删除自研 vscode-jsonrpc 进程管理（~300 行 + 3 个可选依赖）；
//   语言服务器生命周期/注册表/崩溃重启全部归宿主 dsh-lsp-stdio 行的 config，omd 零进程管理。
//   缺席即显式降级（dsh 0.2.2-rc.5 实况：dsh-lsp / dsh-lsp-stdio 未随宿主分发，ctx.lsp 缝不存在）：
//   registerStateTools 不注册 omd_lsp_query（schema 不挂一个必然报错的工具），probe 记
//   codeIntel.detail 说明原因；本文件的 lspQuery 适配器只在缝在场时可达（缝缺席时被调用则显式报错）。
import { isAbsolute, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

import { LANG_EXT, makeAstGrepTools } from './codeintel-astgrep.mjs'
export { substituteRewrite, LANG_EXT } from './codeintel-astgrep.mjs'

/** omd 短操作名 → 宿主 LspOperation（seam 闭集，不可扩展；symbols/callHierarchy 不是 seam 操作）。 */
export const LSP_OPERATIONS = Object.freeze({
  definition: 'goToDefinition',
  references: 'findReferences',
  implementation: 'goToImplementation',
  hover: 'hover',
})

/** file: URI → 宿主平台路径；非 file: URI 返回 null（调用方保留原 URI）。 */
function fileUriToPath(uri) {
  try {
    const u = new URL(uri)
    if (u.protocol !== 'file:') return null
    return fileURLToPath(u)
  } catch { return null }
}

/**
 * 把 seam 返回的 location URI 相对化到 workspace 根。
 * 契约（dsh-lsp types.d.ts:70-74）：必须用 resolvedWorkspaceUri 做基准，不得用调用方的
 * 可能含符号链接的进程路径自行解析——执行平台可能与调用方不同。
 * 根外或非 file: URI 原样保留 URI（不伪造相对路径）。
 */
export function relativizeLocationUri(uri, resolvedWorkspaceUri) {
  const root = fileUriToPath(resolvedWorkspaceUri)
  const target = fileUriToPath(uri)
  if (!root || !target) return uri
  const rel = relative(root, target)
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return uri
  return rel.split(sep).join('/')
}

export function makeCodeIntelTools(env, opts = {}) {
  const lsp = env?.lsp ?? null // 宿主 ctx.lsp 缝（state-tools.buildEnv 经 tryGet 注入；缺席 null）

  // ---- ast-grep（委托 ./codeintel-astgrep.mjs；与 LSP 零共享）----
  const { astGrepSearch, astGrepReplace } = makeAstGrepTools(env, opts.loadNapi)

  // ---- LSP（宿主 seam 薄适配器）----

  function requireLsp() {
    if (env?.codeIntel?.lsp === false) throw new Error('lsp: 已配置禁用（codeIntel.lsp=false）')
    if (!lsp || typeof lsp.query !== 'function')
      throw new Error('lsp: 宿主 LSP 能力缝（ctx.lsp）不可用——omd 0.9.0 起不再自管语言服务器进程；'
        + 'dsh 0.2.2-rc.5 未随宿主分发 @deepseek-ai/dsh-lsp（seam）/ dsh-lsp-stdio（stdio 提供方），该工具在此宿主上不注册；'
        + '宿主后续版本提供 ctx.lsp 缝时自动启用（其 config 配 command/args/扩展名映射）')
  }

  /**
   * 单工具 4 操作。输入 1-based 游标（与原 lsp_definition/references 及宿主 dsh-tool-lsp 同款约定），
   * seam 契约是 0-based UTF-16，此处转换一次。
   */
  async function lspQuery({ cwd, operation, file, line, character }) {
    requireLsp()
    const seamOp = LSP_OPERATIONS[operation]
    if (!seamOp) throw new Error(`lsp: 未知操作 '${operation}'（合法: ${Object.keys(LSP_OPERATIONS).join('/')}）`)
    const abs = isAbsolute(file) ? file : join(cwd, file)
    const result = await lsp.query({
      operation: seamOp,
      filePath: abs,
      position: { line: line - 1, character: character - 1 },
      workspaceRoot: cwd,
    })
    if (result.kind === 'hover') {
      const h = result.hover
      return {
        operation, file,
        hover: h ? { contents: h.contents, ...(h.range ? { line: h.range.start.line + 1, character: h.range.start.character + 1 } : {}) } : null,
      }
    }
    const locations = result.locations.map(l => ({
      file: relativizeLocationUri(l.uri, result.resolvedWorkspaceUri),
      line: l.range.start.line + 1,
      character: l.range.start.character + 1,
      endLine: l.range.end.line + 1,
      endCharacter: l.range.end.character + 1,
    }))
    return { operation, file, count: locations.length, locations }
  }

  return { astGrepSearch, astGrepReplace, lspQuery, lspAvailable: Boolean(lsp && typeof lsp.query === 'function') && env?.codeIntel?.lsp !== false }
}

export function registerCodeIntelTools(server, env) {
  const t = makeCodeIntelTools(env)
  const jsonOut = (v) => ({ content: [{ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v) }] })
  const base = { cwd: z.string() }
  const astBase = { ...base, pattern: z.string(), lang: z.string(), paths: z.array(z.string()).optional() }

  server.registerTool('ast_grep_search', {
    description: 'ast-grep 结构化语法检索（$VAR/$$$VARS 元变量模式；按语言过滤文件；返回 file:line 命中，有界）',
    inputSchema: { ...astBase, maxResults: z.number().int().min(1).max(500).optional() },
  }, async a => jsonOut(await t.astGrepSearch(a)))

  server.registerTool('ast_grep_replace', {
    description: 'ast-grep 结构化重写（pattern 捕获 $VAR → rewrite 引用；dryRun 默认 true 只出计划不落盘）',
    inputSchema: { ...astBase, rewrite: z.string(), dryRun: z.boolean().optional(), maxResults: z.number().int().optional() },
  }, async a => jsonOut(await t.astGrepReplace(a)))

  // 注册面由 state-tools.registerStateTools 按能力探测门控（缝缺席不注册）；此处保持定义清单完整。
  server.registerTool('lsp_query', {
    description: 'LSP 语义查询（宿主 ctx.lsp 缝；单工具 4 操作：definition 跳转定义 / references 引用 / implementation 实现 / hover 悬停；'
      + 'line/character 为 1-based；locations 相对 workspace 根。仅宿主提供 ctx.lsp 缝时注册）',
    inputSchema: {
      operation: z.enum(['definition', 'references', 'implementation', 'hover']),
      file: z.string(),
      line: z.number().int().min(1),
      character: z.number().int().min(1),
    },
  }, async a => jsonOut(await t.lspQuery(a)))
}
