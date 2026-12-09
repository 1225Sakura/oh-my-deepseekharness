// tests/compat/throwaway-profile.test.js
// 验证脚本的破坏性边界（独立评审 2026-12-03 CRITICAL/HIGH 的回归钉）：
//   ① 守卫对同名/同目录/大小写/尾分隔符变体一律抛 FatalError；② cleanup 永不触碰源目录（即便被误调）；
//   ③ 真实 junction：清理只删链接，源 node_modules 完好。
import { test, expect, describe } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { FatalError, samePath, assertDistinctProfiles, cleanupThrowaway, isAncestorOrSelf, resolveSeamsDir } from '../../scripts/lib/throwaway-profile.mjs'

describe('assertDistinctProfiles：一次性 profile 不得与源 profile 同名或同目录', () => {
  test('同名 / 大小写变体 / 同目录不同写法 → FatalError；不同 → 通过', () => {
    const src = resolve(tmpdir(), 'omd-tp-src')
    const other = join(tmpdir(), 'omd-tp-test')
    const bad = [
      { sourceName: 'web', testName: 'web', sourceDir: src, testDir: other },
      { sourceName: 'web', testName: 'WEB', sourceDir: src, testDir: other },
      { sourceName: 'web', testName: 'webtest', sourceDir: src, testDir: src },
      { sourceName: 'web', testName: 'webtest', sourceDir: src, testDir: src + sep },
    ]
    if (process.platform === 'win32') bad.push({ sourceName: 'web', testName: 'webtest', sourceDir: src, testDir: src.toUpperCase() })
    for (const b of bad) expect(() => assertDistinctProfiles(b), JSON.stringify(b)).toThrow(FatalError)
    expect(() => assertDistinctProfiles({ sourceName: 'web', testName: 'webtest2', sourceDir: src, testDir: other })).not.toThrow()
  })
  test('穿越名一律拒绝：.. / . / a/b / a\\.. / 空串 / 前导点（复审 2026-12-03 HIGH：--test-profile .. 曾可抹掉整个 ~/.dsh）', () => {
    const src = resolve(tmpdir(), 'omd-tp-src')
    for (const name of ['..', '.', 'a/b', 'a\\..', '', '.web', '../web', 'web/', '/web', 'c:\\x'])
      expect(() => assertDistinctProfiles({ sourceName: 'web', testName: name, sourceDir: src, testDir: join(tmpdir(), 'omd-tp-x') }), JSON.stringify(name)).toThrow(FatalError)
    expect(() => assertDistinctProfiles({ sourceName: 'web', testName: 'webtest2', sourceDir: src, testDir: join(tmpdir(), 'omd-tp-x') })).not.toThrow()
    expect(() => assertDistinctProfiles({ sourceName: 'web', testName: 'web.test-2_x', sourceDir: src, testDir: join(tmpdir(), 'omd-tp-x') })).not.toThrow()
  })
  test('cleanupThrowaway：sourceDir 缺席 → 拒绝；testDir 是 sourceDir 祖先（如 ~/.dsh）→ 拒绝且不动任何文件', () => {
    const home = mkdtempSync(join(tmpdir(), 'omd-tp-home-'))
    const src = join(home, '.dsh', 'profiles', 'web')
    mkdirSync(src, { recursive: true })
    writeFileSync(join(home, '.dsh', 'credentials.yaml'), 'SECRET: keep')
    writeFileSync(join(src, 'package.json'), '{}')
    expect(cleanupThrowaway({ sourceDir: undefined, testDir: src, workDir: null }).skipped).toMatch(/source-dir 缺席/)
    expect(existsSync(join(src, 'package.json'))).toBe(true)
    for (const evil of [home, join(home, '.dsh'), join(home, '.dsh', 'profiles')]) {
      expect(isAncestorOrSelf(evil, src), evil).toBe(true)
      expect(cleanupThrowaway({ sourceDir: src, testDir: evil, workDir: null }).skipped, evil).toMatch(/祖先/)
    }
    expect(existsSync(join(home, '.dsh', 'credentials.yaml')), '凭据必须完好').toBe(true)
    expect(existsSync(join(src, 'package.json'))).toBe(true)
    expect(isAncestorOrSelf(join(home, '.dsh', 'profiles', 'other'), src)).toBe(false)
    rmSync(home, { recursive: true, force: true })
  })
  test('samePath：resolve 后比较；非字符串/空串 → false', () => {
    expect(samePath('a/../b', 'b')).toBe(true)
    expect(samePath('', 'x')).toBe(false)
    expect(samePath(undefined, 'x')).toBe(false)
  })
})

describe('resolveSeamsDir：宿主 seam 目录解析（嵌套=全局安装；平铺=npm --prefix 临时安装/预飞行）', () => {
  const mk = (layout) => {
    const d = mkdtempSync(join(tmpdir(), 'omd-seams-'))
    const seams = layout === 'nested' ? join(d, 'dsh', 'node_modules', '@deepseek-ai') : join(d, 'node_modules', '@deepseek-ai')
    mkdirSync(join(seams, 'dsh-session-format-v3-to-v4', 'lib'), { recursive: true })
    writeFileSync(join(seams, 'dsh-session-format-v3-to-v4', 'lib', 'index.js'), 'export {}')
    const hostRoot = layout === 'nested' ? join(d, 'dsh') : join(d, 'node_modules', '@deepseek-ai', 'dsh')
    mkdirSync(hostRoot, { recursive: true })
    writeFileSync(join(hostRoot, 'package.json'), '{}')
    return { d, seams, hostRoot }
  }
  for (const layout of ['nested', 'flat']) test(layout + ' 布局可解析', () => {
    const { d, seams, hostRoot } = mk(layout)
    try { expect(resolveSeamsDir(hostRoot)).toBe(seams) } finally { rmSync(d, { recursive: true, force: true }) }
  })
  test('两种布局都没有 v4 准入模块 → FatalError（不静默回落）', () => {
    const d = mkdtempSync(join(tmpdir(), 'omd-seams-'))
    try { expect(() => resolveSeamsDir(d)).toThrow(FatalError) } finally { rmSync(d, { recursive: true, force: true }) }
  })
})

describe('cleanupThrowaway：永不触碰源目录', () => {
  test('源目录里有文件，误把源目录当 testDir 传入 → 拒绝并保留文件', () => {
    const src = mkdtempSync(join(tmpdir(), 'omd-tp-src-'))
    writeFileSync(join(src, 'cordis.yml'), 'keep')
    const r = cleanupThrowaway({ sourceDir: src, testDir: src, workDir: null })
    expect(r.skipped).toMatch(/拒绝清理/)
    expect(existsSync(join(src, 'cordis.yml'))).toBe(true)
    rmSync(src, { recursive: true, force: true })
  })
  test('testDir 是源目录的大小写/尾分隔符变体 → 同样拒绝', () => {
    const src = mkdtempSync(join(tmpdir(), 'omd-tp-src-'))
    writeFileSync(join(src, 'keep.txt'), 'x')
    const variants = [src + sep, src + sep + sep]
    if (process.platform === 'win32') variants.push(src.toUpperCase(), src.toLowerCase())
    for (const v of variants) {
      const r = cleanupThrowaway({ sourceDir: src, testDir: v, workDir: null })
      expect(r.skipped, v).toBeTruthy()
      expect(existsSync(join(src, 'keep.txt')), v).toBe(true)
    }
    rmSync(src, { recursive: true, force: true })
  })
  test.runIf(process.platform === 'win32')('真实 junction：清理只删链接，源 node_modules 完好；一次性目录与临时工作区被删', () => {
    const src = mkdtempSync(join(tmpdir(), 'omd-tp-src-'))
    const srcNm = join(src, 'node_modules')
    mkdirSync(join(srcNm, 'realpkg', 'lib'), { recursive: true })
    writeFileSync(join(srcNm, 'realpkg', 'lib', 'index.js'), 'x')
    const testDir = mkdtempSync(join(tmpdir(), 'omd-tp-test-'))
    writeFileSync(join(testDir, 'package.json'), '{}')
    const work = mkdtempSync(join(tmpdir(), 'omd-tp-work-'))
    const mk = spawnSync('cmd', ['/c', 'mklink', '/J', join(testDir, 'node_modules'), srcNm], { encoding: 'utf8' })
    expect(existsSync(join(testDir, 'node_modules', 'realpkg', 'lib', 'index.js')), mk.stderr).toBe(true)
    const r = cleanupThrowaway({ sourceDir: src, testDir, workDir: work })
    expect(r.skipped).toBeNull()
    expect(existsSync(testDir)).toBe(false)
    expect(existsSync(work)).toBe(false)
    expect(existsSync(join(srcNm, 'realpkg', 'lib', 'index.js')), '源 node_modules 必须完好').toBe(true)
    rmSync(src, { recursive: true, force: true })
  })
})
