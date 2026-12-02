// tests/state/codeintel.test.js
// 代码智能工具面验收（0.9.0 LSP 迁宿主 seam 版）：
// ① ast_grep_search：元变量模式命中 file:line、语言过滤、跳过 node_modules/.omd、maxResults 有界
// ② ast_grep_replace：dryRun 只出计划不落盘；dryRun=false 应用且 $VAR/$$$VARS 替换正确（逆序编辑不漂移）
// ③ napi 缺席 → 显式报错（不静默降级成文本 grep）
// ④ lsp_query：宿主 ctx.lsp 缝薄适配器——4 操作映射、1-based→0-based 转换、locations 按 resolvedWorkspaceUri 相对化、
//    seam 缺席/配置禁用显式报错、非 file: URI 与根外 URI 原样保留
import { test, expect } from 'vitest'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { makeCodeIntelTools, substituteRewrite, LSP_OPERATIONS, relativizeLocationUri } from '../../lib/state/tools/codeintel.mjs'

async function fixture() {
  const cwd = await mkdtemp(join(tmpdir(), 'omd-ci-'))
  await mkdir(join(cwd, 'src'), { recursive: true })
  await mkdir(join(cwd, 'node_modules', 'junk'), { recursive: true })
  await writeFile(join(cwd, 'src', 'a.js'), 'function foo(a) { return a + 1 }\nconst x = foo(1)\nconsole.log(foo(2, 3))\n')
  await writeFile(join(cwd, 'src', 'b.js'), 'const y = foo(9)\n')
  await writeFile(join(cwd, 'src', 'c.ts'), 'const z: number = foo(5)\n')
  await writeFile(join(cwd, 'node_modules', 'junk', 'dep.js'), 'foo(0)\n')
  return cwd
}

// ---------- ① ast_grep_search ----------

test('ast_grep_search：元变量命中带 file:line/kind/text，跳过 node_modules', async () => {
  const cwd = await fixture()
  try {
    const t = makeCodeIntelTools({ codeIntel: {} })
    const r = await t.astGrepSearch({ cwd, pattern: 'foo($A)', lang: 'javascript' })
    expect(r.count).toBe(2) // a.js 的 foo(1)；b.js 的 foo(9)——node_modules 不计
    expect(r.matches.every(m => m.file.startsWith('src/'))).toBe(true)
    const m0 = r.matches.find(m => m.file.endsWith('a.js'))
    expect(m0.line).toBe(2)
    expect(m0.kind).toBe('call_expression')
    expect(m0.text).toBe('foo(1)')
    expect(r.scannedFiles).toBe(2) // c.ts 不是 javascript 扩展
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('ast_grep_search：$$$ 元变量、paths 限定、maxResults 有界截断', async () => {
  const cwd = await fixture()
  try {
    const t = makeCodeIntelTools({ codeIntel: {} })
    const multi = await t.astGrepSearch({ cwd, pattern: 'foo($$$ARGS)', lang: 'javascript' })
    expect(multi.count).toBe(3) // foo(1) / foo(2,3) / foo(9)
    const only = await t.astGrepSearch({ cwd, pattern: 'foo($A)', lang: 'javascript', paths: ['src/b.js'] })
    expect(only.count).toBe(1)
    const bound = await t.astGrepSearch({ cwd, pattern: 'foo($$$ARGS)', lang: 'javascript', maxResults: 2 })
    expect(bound.count).toBe(2)
    expect(bound.truncated).toBe(true)
    await expect(t.astGrepSearch({ cwd, pattern: 'x()', lang: 'cobol' })).rejects.toThrow('未知语言')
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('ast_grep_search：typescript 扫描 .ts 文件', async () => {
  const cwd = await fixture()
  try {
    const t = makeCodeIntelTools({ codeIntel: {} })
    const r = await t.astGrepSearch({ cwd, pattern: 'foo($A)', lang: 'typescript' })
    expect(r.count).toBe(1)
    expect(r.matches[0].file).toBe('src/c.ts')
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

// ---------- ② ast_grep_replace ----------

test('ast_grep_replace：dryRun 不落盘；dryRun=false 应用 $A 替换且多命中不漂移', async () => {
  const cwd = await fixture()
  try {
    const t = makeCodeIntelTools({ codeIntel: {} })
    const file = join(cwd, 'src', 'b.js')
    const before = await readFile(file, 'utf8')

    const plan = await t.astGrepReplace({ cwd, pattern: 'foo($A)', rewrite: 'bar($A)', lang: 'javascript', paths: ['src/b.js'] })
    expect(plan.dryRun).toBe(true)
    expect(plan.editCount).toBe(1)
    expect(plan.edits[0]).toMatchObject({ file: 'src/b.js', before: 'foo(9)', after: 'bar(9)' })
    expect(await readFile(file, 'utf8')).toBe(before) // dryRun 不落盘

    const applied = await t.astGrepReplace({ cwd, pattern: 'foo($A)', rewrite: 'bar($A)', lang: 'javascript', paths: ['src/b.js'], dryRun: false })
    expect(applied.dryRun).toBe(false)
    expect(await readFile(file, 'utf8')).toBe('const y = bar(9)\n')
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('ast_grep_replace：同文件多命中逆序编辑不漂移 + $$$ 替换', async () => {
  const cwd = await fixture()
  try {
    await writeFile(join(cwd, 'src', 'multi.js'), 'foo(1)\nfoo(2, 3)\n')
    const t = makeCodeIntelTools({ codeIntel: {} })
    await t.astGrepReplace({ cwd, pattern: 'foo($$$ARGS)', rewrite: 'baz($$$ARGS)', lang: 'javascript', paths: ['src/multi.js'], dryRun: false })
    expect(await readFile(join(cwd, 'src', 'multi.js'), 'utf8')).toBe('baz(1)\nbaz(2, 3)\n')
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('substituteRewrite：单/多元变量与缺捕获兜底（匿名分隔符节点被过滤）', () => {
  const named = (t) => ({ text: () => t, isNamed: () => true })
  const anon = (t) => ({ text: () => t, isNamed: () => false })
  const fake = {
    getMatch: (n) => (n === 'A' ? named('x') : null),
    getMultipleMatches: (n) => (n === 'REST' ? [named('1'), anon(','), named('2')] : []),
  }
  expect(substituteRewrite(fake, 'bar($A, $$$REST)')).toBe('bar(x, 1, 2)')
  expect(substituteRewrite(fake, 'bar($MISSING)')).toBe('bar()')
})

// ---------- ③ napi 缺席显式报错 ----------

test('napi 加载失败 → 显式报错（不静默降级）；astGrep=false 配置禁用同样显式', async () => {
  const cwd = await fixture()
  try {
    const t = makeCodeIntelTools({ codeIntel: {} }, { loadNapi: async () => { throw new Error('mock: 原生绑定缺失') } })
    await expect(t.astGrepSearch({ cwd, pattern: 'foo($A)', lang: 'javascript' })).rejects.toThrow('mock: 原生绑定缺失')
    const disabled = makeCodeIntelTools({ codeIntel: { astGrep: false } })
    await expect(disabled.astGrepSearch({ cwd, pattern: 'foo($A)', lang: 'javascript' })).rejects.toThrow('禁用')
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('评审#3：astGrep=false 时 replace 同样显式禁用（search 不再独木难支）', async () => {
  const cwd = await fixture()
  try {
    const t = makeCodeIntelTools({ codeIntel: { astGrep: false } })
    await expect(t.astGrepReplace({ cwd, pattern: 'foo($A)', rewrite: 'bar($A)', lang: 'javascript' })).rejects.toThrow('禁用')
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

// ---------- ④ lsp_query（宿主 ctx.lsp 缝薄适配器） ----------

/** 假 seam：记录请求、按操作返回闭集结果；形状锚 dsh-lsp types.d.ts LspService/LspQueryResult。 */
function fakeLsp(respond) {
  const calls = []
  return {
    calls,
    async query(request) {
      calls.push(request)
      return respond(request)
    },
  }
}

test('lsp_query：4 操作映射到 seam 闭集；1-based 输入转 0-based；workspaceRoot=cwd；filePath 绝对化', async () => {
  const cwd = await fixture()
  try {
    const root = pathToFileURL(cwd).href
    const lsp = fakeLsp(r => ({ kind: 'locations', locations: [], resolvedWorkspaceUri: root }))
    const t = makeCodeIntelTools({ codeIntel: {}, lsp })
    expect(t.lspAvailable).toBe(true)
    for (const [short, seam] of Object.entries(LSP_OPERATIONS)) {
      const r = await t.lspQuery({ cwd, operation: short, file: 'src/a.js', line: 3, character: 8 })
      expect(r).toMatchObject({ operation: short, file: 'src/a.js', count: 0, locations: [] })
      const req = lsp.calls.at(-1)
      expect(req.operation).toBe(seam)
      expect(req.position).toEqual({ line: 2, character: 7 })
      expect(req.workspaceRoot).toBe(cwd)
      expect(req.filePath).toBe(join(cwd, 'src', 'a.js'))
    }
    // 绝对路径原样透传
    await t.lspQuery({ cwd, operation: 'definition', file: join(cwd, 'src', 'a.js'), line: 1, character: 1 })
    expect(lsp.calls.at(-1).filePath).toBe(join(cwd, 'src', 'a.js'))
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('lsp_query：locations 按 resolvedWorkspaceUri 相对化并转 1-based；根外/非 file: URI 原样保留', async () => {
  const cwd = await fixture()
  try {
    const root = pathToFileURL(cwd).href
    const lsp = fakeLsp(() => ({
      kind: 'locations',
      resolvedWorkspaceUri: root,
      locations: [
        { uri: pathToFileURL(join(cwd, 'src', 'a.js')).href, range: { start: { line: 0, character: 9 }, end: { line: 0, character: 12 } } },
        { uri: pathToFileURL(join(tmpdir(), 'elsewhere.js')).href, range: { start: { line: 5, character: 0 }, end: { line: 5, character: 3 } } },
        { uri: 'untitled:Untitled-1', range: { start: { line: 1, character: 0 }, end: { line: 1, character: 1 } } },
      ],
    }))
    const t = makeCodeIntelTools({ codeIntel: {}, lsp })
    const r = await t.lspQuery({ cwd, operation: 'references', file: 'src/a.js', line: 1, character: 10 })
    expect(r.count).toBe(3)
    expect(r.locations[0]).toEqual({ file: 'src/a.js', line: 1, character: 10, endLine: 1, endCharacter: 13 })
    expect(r.locations[1].file).toMatch(/^file:/) // 根外：保留 URI
    expect(r.locations[2].file).toBe('untitled:Untitled-1') // 非 file:：原样
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('lsp_query：hover 归一化（contents + 可选 range）；null hover 透传', async () => {
  const cwd = await fixture()
  try {
    let next = { contents: '```ts\nfunction foo(a: number): number\n```', range: { start: { line: 0, character: 9 }, end: { line: 0, character: 12 } } }
    const lsp = fakeLsp(() => ({ kind: 'hover', hover: next }))
    const t = makeCodeIntelTools({ codeIntel: {}, lsp })
    const r = await t.lspQuery({ cwd, operation: 'hover', file: 'src/a.js', line: 1, character: 10 })
    expect(r.hover).toEqual({ contents: next.contents, line: 1, character: 10 })
    next = null
    const r2 = await t.lspQuery({ cwd, operation: 'hover', file: 'src/a.js', line: 1, character: 10 })
    expect(r2.hover).toBeNull()
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('lsp_query：seam 抛 LspError（如 LSP_UNAVAILABLE）→ 原因透传不吞', async () => {
  const cwd = await fixture()
  try {
    const lsp = fakeLsp(() => { const e = new Error('no LSP provider handles "src/a.js"'); e.code = 'LSP_UNAVAILABLE'; throw e })
    const t = makeCodeIntelTools({ codeIntel: {}, lsp })
    await expect(t.lspQuery({ cwd, operation: 'definition', file: 'src/a.js', line: 1, character: 10 }))
      .rejects.toThrow('no LSP provider handles')
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('lsp_query：宿主未挂载 seam → lspAvailable=false 且显式可行动错误；codeIntel.lsp=false 同样显式', async () => {
  const cwd = await fixture()
  try {
    const absent = makeCodeIntelTools({ codeIntel: {} })
    expect(absent.lspAvailable).toBe(false)
    await expect(absent.lspQuery({ cwd, operation: 'definition', file: 'src/a.js', line: 1, character: 1 }))
      .rejects.toThrow(/宿主 LSP 能力缝.*不可用.*0\.2\.2-rc\.5 未随宿主分发 @deepseek-ai\/dsh-lsp/)
    const disabled = makeCodeIntelTools({ codeIntel: { lsp: false }, lsp: fakeLsp(() => ({ kind: 'locations', locations: [], resolvedWorkspaceUri: '' })) })
    expect(disabled.lspAvailable).toBe(false)
    await expect(disabled.lspQuery({ cwd, operation: 'definition', file: 'src/a.js', line: 1, character: 1 }))
      .rejects.toThrow('禁用')
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('lsp_query：非法操作名显式报错（闭集外的 symbols/diagnostics 不再是 omd 工具）', async () => {
  const cwd = await fixture()
  try {
    const t = makeCodeIntelTools({ codeIntel: {}, lsp: fakeLsp(() => ({ kind: 'hover', hover: null })) })
    await expect(t.lspQuery({ cwd, operation: 'documentSymbols', file: 'src/a.js', line: 1, character: 1 }))
      .rejects.toThrow(/未知操作 'documentSymbols'/)
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

test('relativizeLocationUri：纯函数边界——根内相对化、根外/非 file:/非法 URI 原样', () => {
  const root = pathToFileURL(join(tmpdir(), 'omd-root')).href
  expect(relativizeLocationUri(pathToFileURL(join(tmpdir(), 'omd-root', 'x', 'y.ts')).href, root)).toBe('x/y.ts')
  expect(relativizeLocationUri(pathToFileURL(join(tmpdir(), 'omd-root-other', 'y.ts')).href, root)).toMatch(/^file:/)
  expect(relativizeLocationUri('https://example.com/x', root)).toBe('https://example.com/x')
  expect(relativizeLocationUri('not a uri', root)).toBe('not a uri')
  expect(relativizeLocationUri(pathToFileURL(join(tmpdir(), 'omd-root', 'y.ts')).href, 'not a uri')).toMatch(/^file:/)
})
