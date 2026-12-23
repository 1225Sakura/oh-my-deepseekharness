import { test, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Config } from '../../lib/config.js'
import { setup } from '../../lib/index.js'
import { loadAssets, registerAssets } from '../../lib/skills.js'
import { renderProtocol } from '../../lib/protocol.js'
import { OMD_TOOL_SCHEMA_BUDGET_CHARS, OMD_TOOL_SCHEMA_MIN_CHARS, sumToolSchemaChars } from '../../lib/context-audit.js'

const assetsRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets')
const skillDirs = readdirSync(join(assetsRoot, 'skills'), { withFileTypes: true })
  .filter(e => e.isDirectory()).map(e => e.name)

/** A4 门禁：常驻开销固化为不变量——任何超限改动直接红（对照 superpowers test-skill-size.sh）。 */

test('门禁：每条技能描述 ≤200 字符，双语（触发条件式，常驻目录预算）', async () => {
  for (const language of ['en', 'zh']) {
    const assets = await loadAssets({ assetsRoot, language })
    expect(assets.skills).toHaveLength(skillDirs.length)
    for (const s of assets.skills) {
      const chars = [...s.description].length
      expect(chars, language + ' ' + s.name + ' 描述超预算').toBeLessThanOrEqual(200)
      expect(s.description, s.name + ' 描述不得概括工作流清单').not.toMatch(/（[^）]{40,}）$/)
    }
  }
})

test('门禁：目录描述总量 ≤7000 字符，双语（50 条预算带，防 creep）', async () => {
  for (const language of ['en', 'zh']) {
    const assets = await loadAssets({ assetsRoot, language })
    const total = assets.skills.reduce((sum, s) => sum + [...s.description].length, 0)
    expect(total, language).toBeLessThanOrEqual(7000)
  }
})

test('门禁：每个 SKILL.md 与 SKILL.zh.md ≤20KB（compaction 截断线，双语遍历防 zh 盲区）', () => {
  for (const dir of skillDirs) {
    for (const file of ['SKILL.md', 'SKILL.zh.md']) {
      const p = join(assetsRoot, 'skills', dir, file)
      if (!statSyncSafe(p)) continue
      expect(statSync(p).size, dir + '/' + file).toBeLessThanOrEqual(20 * 1024)
    }
  }
})

function statSyncSafe(p) {
  try { statSync(p); return true } catch { return false }
}

// Phase 0（2026-12-23）：agentskills.io 剩余静态断言。
// 更完整的规范门已在 tests/assets/skills-spec.test.js（name 1–64/字符集/同名目录、<500 行、字段白名单）；
// 这里在预算门同文件再钉两条，保证只跑 context-budget 也能兜底。
test('门禁（agentskills.io）：name ≤64、小写连字符、与目录同名', async () => {
  const names = new Set(skillDirs)
  for (const language of ['en', 'zh']) {
    const assets = await loadAssets({ assetsRoot, language })
    for (const s of assets.skills) {
      expect([...s.name].length, s.name + ' name ≤64').toBeLessThanOrEqual(64)
      expect(s.name, s.name + ' name 字符集').toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      expect(names.has(s.name), s.name + ' 须有同名目录').toBe(true)
    }
  }
})

test('门禁（agentskills.io）：SKILL.md / SKILL.zh.md <500 行', () => {
  const offenders = []
  for (const dir of skillDirs) {
    for (const file of ['SKILL.md', 'SKILL.zh.md']) {
      const p = join(assetsRoot, 'skills', dir, file)
      if (!statSyncSafe(p)) continue
      const lines = readFileSync(p, 'utf8').split(/\r?\n/).length
      if (lines >= 500) offenders.push(dir + '/' + file + ' lines=' + lines)
    }
  }
  expect(offenders).toEqual([])
})

test('门禁：zh 覆盖不变量——每个技能必须有 SKILL.zh.md（zh 常驻面不被 en 回退静默接管）', () => {
  for (const dir of skillDirs) {
    expect(statSyncSafe(join(assetsRoot, 'skills', dir, 'SKILL.zh.md')), dir + ' 缺 zh 变体').toBe(true)
  }
})

test('门禁：角色卡不进模型目录（A2 契约，条目数=技能数）', async () => {
  const assets = await loadAssets({ assetsRoot, language: 'en' })
  const registered = []
  const ctx = { skills: { register: entry => registered.push(entry) } }
  registerAssets(ctx, assets)
  expect(registered).toHaveLength(assets.skills.length)
  expect(registered.some(e => e.name.startsWith('omd-agent-'))).toBe(false)
})

test('门禁：静态协议 ≤5120 字节（三期瘦身后 2368，路由表/守卫/互斥/状态契约最小面在位）', () => {
  const text = renderProtocol({ config: Config.parse({}) })
  const bytes = Buffer.byteLength(text, 'utf8')
  expect(bytes).toBeLessThanOrEqual(5120)
  expect(bytes).toBeGreaterThanOrEqual(2000) // 防止把协议误删到失去路由职责
})

// ---------- S5（2026-12-17）：omd 工具 schema 常驻预算门禁 ----------
//
// 阈值锚定：上限 6,500 对应默认配置实测 6,085（S4 关闭 8 个低频工具后；基线 8,410）留约 400 字符余量；
// 下限 3,000 防误删致能力面塌缩。**这是工程余量而非文献阈值**——Anthropic 只给「tool selection accuracy
// degrades once you exceed 30–50 available tools」的区间，arXiv 2605.24660（机会校正度量 BoR）亦未给出
// 硬性工具数上限。统计口径 = lib/context-audit.js 的 sumToolSchemaChars（投影到宿主 ToolSchema 形状
// {name, description, parameters} 后取 JSON 长度），与 summarizeTools 的 omdChars 同归因。

/** 启动真实 setup() 的最小 mock 宿主；subagents 缝须提供 startActivation，否则 omd_delegate 不注册（lib/delegate.js:114）。 */
function mockHost() {
  const reg = { sections: [], contexts: [], skills: [], commands: [], tools: [], effects: [] }
  const ctx = {
    systemPrompt: { section: s => reg.sections.push(s), context: c => reg.contexts.push(c), assemble: async () => ({ sections: reg.sections, contexts: reg.contexts }) },
    skills: { register: s => reg.skills.push(s) },
    commands: { register: c => reg.commands.push(c) },
    tools: { register: t => reg.tools.push(t), schemas: () => reg.tools },
    storage: { domain: { open: async () => ({ table: () => ({ get() {}, async put() {}, async delete() {} }), async close() {} }) } },
    effect: fn => reg.effects.push(fn),
    on: () => {},
    logger: { warn() {}, info() {}, error() {} },
    subagents: { startActivation: async () => ({}), getProvider: () => ({}), resolveMaxDepth: () => undefined },
  }
  return { ctx, reg }
}

test('门禁：默认配置下 omd_* 工具 schema 常驻字符落在 [3000, 6500]（S5）', async () => {
  const { ctx, reg } = mockHost()
  await setup(ctx, Config.parse({}), { assetsRoot, defineTool: x => x })
  const chars = sumToolSchemaChars(reg.tools)
  expect(chars, 'omd 工具 schema 超预算').toBeLessThanOrEqual(OMD_TOOL_SCHEMA_BUDGET_CHARS)
  expect(chars, 'omd 工具 schema 低于下限——疑似误删致能力面塌缩').toBeGreaterThanOrEqual(OMD_TOOL_SCHEMA_MIN_CHARS)
})


test('门禁：Phase 2 Evidence Contract 净增 ≤415 chars（6,085 → ≤6,500，含 description）', async () => {
  const { ctx, reg } = mockHost()
  await setup(ctx, Config.parse({}), { assetsRoot, defineTool: x => x })
  const chars = sumToolSchemaChars(reg.tools)
  expect(chars - 6085, 'ADR-0006 r5 允许的净增只有 415 chars').toBeLessThanOrEqual(415)
  expect(chars).toBeLessThanOrEqual(OMD_TOOL_SCHEMA_BUDGET_CHARS)
})
test('门禁：预算常量值钉住（S5-C3——常量不可运行时改写，故负向验证改为断言常量值 + 直接调统计函数）', () => {
  expect(OMD_TOOL_SCHEMA_BUDGET_CHARS).toBe(6500)
  expect(OMD_TOOL_SCHEMA_MIN_CHARS).toBe(3000)
})

test('门禁：统计函数对人为超限集合确实报超限（S5-C3 负向验证：证明这道门禁真的会红）', () => {
  const overLimit = Array.from({ length: 40 }, (_, i) => ({ name: `omd_probe_${i}`, description: 'x'.repeat(400), parameters: {} }))
  expect(sumToolSchemaChars(overLimit)).toBeGreaterThan(OMD_TOOL_SCHEMA_BUDGET_CHARS)
  // 非 omd_ 前缀不计入（与 summarizeTools 的 omdChars 同归因口径）
  expect(sumToolSchemaChars([{ name: 'read', description: 'y'.repeat(9000), parameters: {} }])).toBe(0)
  expect(sumToolSchemaChars(null)).toBe(0) // 非数组安全
})

test('门禁：统计实现不硬编码工具名（S5-C4 自检——工具集合由 setup() 真实注册面决定，非清单）', () => {
  const src = readFileSync(fileURLToPath(import.meta.url), 'utf8')
  // 出现 8 个以上连续 'omd_xxx' 字面量的数组即视为硬编码清单（会让门禁测的是清单而非真实注册面）
  const hardcoded = src.match(/\[(?:\s*'omd_[a-z_]+'\s*,?){8,}\]/g) ?? []
  expect(hardcoded, '门禁源码出现硬编码的 omd_ 工具名数组').toEqual([])
})
