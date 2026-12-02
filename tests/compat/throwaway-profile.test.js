// tests/compat/throwaway-profile.test.js
// 验证脚本的破坏性边界（独立评审 2026-12-03 CRITICAL/HIGH 的回归钉）：
//   ① 守卫对同名/同目录/大小写/尾分隔符变体一律抛 FatalError；② cleanup 永不触碰源目录（即便被误调）；
//   ③ 真实 junction：清理只删链接，源 node_modules 完好。
import { test, expect, describe } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { FatalError, samePath, assertDistinctProfiles, cleanupThrowaway } from '../../scripts/lib/throwaway-profile.mjs'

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
  test('samePath：resolve 后比较；非字符串/空串 → false', () => {
    expect(samePath('a/../b', 'b')).toBe(true)
    expect(samePath('', 'x')).toBe(false)
    expect(samePath(undefined, 'x')).toBe(false)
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
