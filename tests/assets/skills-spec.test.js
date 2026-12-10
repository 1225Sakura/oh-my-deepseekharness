// tests/assets/skills-spec.test.js
// Agent Skills 开放标准合规门（https://agentskills.io/specification；规则与官方参考校验器 skills-ref
// src/skills_ref/validator.py 的 ALLOWED_FIELDS 严格白名单一致——多余顶层键在校验器里是**错误**）。
// 2026-12-09 首扫发现 omd 自有扩展键 when-to-use（48 技能）/ tier（13）在顶层，已迁到规范扩展位 metadata.omd-*。
// 解析用真加载器 lib/skills.js 的 parseFrontmatter（单一来源，不手抄第二份解析）。
import { test, expect, describe } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseFrontmatter, loadAssets, tierStats } from '../../lib/skills.js'
import { createRequire } from 'node:module'
import { locateHostRoot, ORACLE_SKIP_REQUESTED } from '../helpers/host-oracle.mjs'

/**
 * YAML 有效性 lint（不依赖宿主；2026-12-10 评审 M1）：规范把 frontmatter 定义为 YAML，官方校验器 skills-ref 也按 YAML 解析。
 * omd 自己的 parseFrontmatter 是逐行正则，看不见「未加引号的值里含 `: `」「以 * 等 YAML 指示符开头」这类错误——
 * 这里按规则钉住：顶层/嵌套的未加引号标量不得含 `: `、` #`，不得以 YAML 指示符开头。
 */
const YAML_INDICATOR = /^[*&!%@|>#]|^[-?,:[{}]\s/
function yamlLint(frontmatter, path) {
  const problems = []
  for (const raw of frontmatter.split(/\r?\n/)) {
    const k = /^(\s*)([A-Za-z][A-Za-z0-9_-]*):(\s*)(.*)$/.exec(raw)
    if (!k) continue
    const v = k[4]
    if (v === '' || /^["']/.test(v)) continue // 空值或已加引号
    // YAML 规则（与 yaml@2 / js-yaml 实测一致）：未加引号的标量里「冒号+空白」或以冒号结尾 = 映射指示符；「空白+井号」= 注释起点
    if (/:\s/.test(v) || /:\s*$/.test(v)) problems.push(path + ': 未加引号的值含冒号（YAML 映射指示符）: ' + v.slice(0, 40))
    if (/\s#/.test(v)) problems.push(path + ': 未加引号的值含「空白+井号」（YAML 注释起点）: ' + v.slice(0, 40))
    if (YAML_INDICATOR.test(v)) problems.push(path + ': 未加引号的值以 YAML 指示符开头: ' + v.slice(0, 40))
  }
  return problems
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'skills')
const ALLOWED_FIELDS = ['allowed-tools', 'compatibility', 'description', 'license', 'metadata', 'name'] // 与校验器 ALLOWED_FIELDS 逐字一致
const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/ // 小写字母/数字/连字符；不首尾连字符；无连续连字符

function* skillFiles() {
  for (const d of readdirSync(ROOT, { withFileTypes: true })) {
    if (!d.isDirectory()) continue
    for (const f of readdirSync(join(ROOT, d.name)).filter(n => /^SKILL(\.zh)?\.md$/.test(n)).sort()) yield { dir: d.name, file: f, path: join(ROOT, d.name, f) }
  }
}

describe('Agent Skills 规范：assets/skills/**/SKILL*.md frontmatter', () => {
  test('每个技能目录都有 SKILL.md，且双语文件都过官方字段规则', () => {
    let count = 0
    const seen = new Set()
    for (const { dir, file, path } of skillFiles()) {
      count++
      const raw = readFileSync(path, 'utf8')
      const { meta } = parseFrontmatter(raw, path)
      // YAML 有效性（见 yamlLint）：规范按 YAML 解析 frontmatter
      expect(yamlLint(/^---\r?\n([\s\S]*?)\r?\n---/.exec(raw)[1], path), path + ' frontmatter 须是合法 YAML').toEqual([])
      // name：1–64 字符、小写字母/数字/连字符、不首尾连字符、无连续连字符、须与目录同名
      expect(typeof meta.name, path + ' name 是字符串').toBe('string')
      expect(meta.name.length, path + ' name 长度 1–64').toBeGreaterThanOrEqual(1)
      expect(meta.name.length, path + ' name 长度 1–64').toBeLessThanOrEqual(64)
      expect(meta.name, path + ' name 字符集/连字符规则').toMatch(NAME_RE)
      expect(meta.name, path + ' name 必须与目录同名').toBe(dir)
      // description：非空、≤1024
      expect(typeof meta.description, path + ' description 是字符串').toBe('string')
      expect(meta.description.trim().length, path + ' description 非空').toBeGreaterThan(0)
      expect(meta.description.length, path + ' description ≤1024').toBeLessThanOrEqual(1024)
      // 顶层键严格白名单（校验器：Unexpected fields in frontmatter = 错误）
      const extra = Object.keys(meta).filter(k => !ALLOWED_FIELDS.includes(k))
      expect(extra, path + ' 顶层键须在规范白名单内（扩展放 metadata）').toEqual([])
      // compatibility：如出现则 1–500 字符
      if (meta.compatibility !== undefined) {
        expect(meta.compatibility.length, path + ' compatibility 1–500').toBeGreaterThanOrEqual(1)
        expect(meta.compatibility.length, path + ' compatibility 1–500').toBeLessThanOrEqual(500)
      }
      // metadata：字符串→字符串映射
      if (meta.metadata !== undefined) {
        expect(Array.isArray(meta.metadata), path + ' metadata 是映射').toBe(false)
        for (const [k, v] of Object.entries(meta.metadata)) {
          expect(typeof k, path + ' metadata 键是字符串').toBe('string')
          expect(typeof v, path + ' metadata[' + k + '] 值是字符串').toBe('string')
        }
      }
      // 推荐项：正文 < 500 行（规范「Keep your main SKILL.md under 500 lines」）
      expect(raw.split(/\r?\n/).length, path + ' 行数 < 500（规范推荐）').toBeLessThan(500)
      seen.add(dir)
    }
    expect(seen.size, '技能目录数').toBe(50)
    expect(count).toBe(100)
  })

  test('omd 扩展键都在规范扩展位：每个技能 metadata.omd-when-to-use 非空；core 技能 metadata.omd-tier=core（与加载器 tierStats 一致）', async () => {
    let core = 0
    for (const { file, path } of skillFiles()) {
      const { meta } = parseFrontmatter(readFileSync(path, 'utf8'), path)
      expect(typeof meta.metadata?.['omd-when-to-use'], path + ' metadata.omd-when-to-use').toBe('string')
      expect(meta.metadata['omd-when-to-use'].trim().length, path + ' omd-when-to-use 非空').toBeGreaterThan(0)
      expect(meta['when-to-use'], path + ' 旧顶层 when-to-use 不得残留').toBeUndefined()
      expect(meta.tier, path + ' 旧顶层 tier 不得残留').toBeUndefined()
      if (file === 'SKILL.md' && meta.metadata['omd-tier'] === 'core') core++
    }
    expect(core).toBe(13)
    const assets = await loadAssets({ assetsRoot: join(ROOT, '..'), language: 'both' })
    expect(assets.errors).toEqual([])
    expect(tierStats(assets).core).toBe(13)
    expect(assets.skills.every(s => typeof s.whenToUse === 'string' && s.whenToUse.length > 0)).toBe(true)
  })
})

// ---- 宿主 yaml 真·解析 oracle（与 tests/compat 同口径：宿主缺席默认红，显式 OMD_HOST_ORACLE=skip 才跳）----
test('frontmatter 经宿主 yaml 解析器零错误（oracle：@deepseek-ai/dsh 依赖树里的 yaml）', async (t) => {
  if (ORACLE_SKIP_REQUESTED) { t.skip(true, 'OMD_HOST_ORACLE=skip——显式跳过宿主 oracle'); return }
  let YAML
  try { YAML = createRequire(join(locateHostRoot(), 'package.json'))('yaml') } catch { YAML = undefined }
  expect(YAML, '宿主树不可达或其依赖树里没有 yaml——兼容性门默认红；确无宿主的环境请显式 OMD_HOST_ORACLE=skip').toBeDefined()
  for (const { path } of skillFiles()) {
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(path, 'utf8'))[1]
    let doc
    try { doc = YAML.parse(fm) } catch (e) { throw new Error(path + ' 不是合法 YAML: ' + String(e.message).split('\n')[0]) }
    expect(typeof doc?.description, path + ' description 解析为字符串').toBe('string')
    // 全部标量都要与 omd 行解析器的读数一致——严格消费方会在「空白+井号」处截断未加引号的值，行解析器却读全文；
    // 只比对 description 曾漏掉 when-to-use 里的这类问题（2026-12-10 评审 N2）
    const meta = parseFrontmatter(readFileSync(path, 'utf8'), path).meta
    for (const [k, v] of Object.entries(doc)) {
      if (typeof v === 'string') expect(v, path + ' 解析后的 ' + k + ' 与行解析器一致').toBe(meta[k])
    }
    for (const [k, v] of Object.entries(doc.metadata ?? {})) expect(v, path + ' 解析后的 metadata.' + k + ' 与行解析器一致').toBe(meta.metadata?.[k])
  }
})
