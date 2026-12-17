// tests/compat/throwaway-profile.test.js
// 验证脚本的破坏性边界（独立评审 2026-12-03 CRITICAL/HIGH 的回归钉）：
//   ① 守卫对同名/同目录/大小写/尾分隔符变体一律抛 FatalError；② cleanup 永不触碰源目录（即便被误调）；
//   ③ 真实 junction：清理只删链接，源 node_modules 完好。
import { test, expect, describe } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, symlinkSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { FatalError, samePath, assertDistinctProfiles, cleanupThrowaway, isAncestorOrSelf, resolveSeamsDir, rmdirLink, reparsePointsUnder, linkOwnNodeModules, ensureOmdInTestProfile, readDefaultModel, withDefaultModel, readProviderModels, sweepStaleNodeModules, OMD_PKG } from '../../scripts/lib/throwaway-profile.mjs'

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

describe('一次性 profile 自带 node_modules（2026-12-17：宿主升级重写了 web profile，真实轮次门不得依赖「源 profile 恰好装着 omd」）', () => {
  const win = process.platform === 'win32'
  const mkSrc = () => {
    const src = mkdtempSync(join(tmpdir(), 'omd-tp-src-'))
    const nm = join(src, 'node_modules')
    for (const p of ['a/lib', OMD_PKG, '@sakura12/other']) mkdirSync(join(nm, p), { recursive: true })
    writeFileSync(join(nm, 'a', 'lib', 'index.js'), 'x')
    writeFileSync(join(nm, ...OMD_PKG.split('/'), 'package.json'), '{"name":"stale-link-in-source"}') // 升级后源里残留的旧链接（模拟：目录）
    writeFileSync(join(nm, '@sakura12', 'other', 'package.json'), '{}')
    writeFileSync(join(nm, '.modules.yaml'), 'layout: pnpm') // 顶层文件不参与解析
    return src
  }
  test.runIf(win)('linkOwnNodeModules：源的每个顶层目录一个 junction + 自己的 omd 指向工作树；顶层文件不复制；清理只摘链接、源与工作树完好', () => {
    const src = mkSrc(), repo = mkdtempSync(join(tmpdir(), 'omd-tp-repo-')), testDir = mkdtempSync(join(tmpdir(), 'omd-tp-test-'))
    writeFileSync(join(repo, 'package.json'), '{"name":"' + OMD_PKG + '"}')
    writeFileSync(join(testDir, 'package.json'), '{}')
    const r = linkOwnNodeModules({ sourceDir: src, testDir, extras: [{ name: OMD_PKG, target: repo }] })
    expect(r.linked).toBe(2) // a 与 @sakura12/other；@sakura12 目录让位给自己的条目
    expect(r.links).toHaveLength(3) // a、@sakura12/other、@sakura12/<omd>
    expect(existsSync(join(testDir, 'node_modules', 'a', 'lib', 'index.js'))).toBe(true) // 经 junction 可读
    expect(JSON.parse(readFileSync(join(testDir, 'node_modules', ...OMD_PKG.split('/'), 'package.json'), 'utf8')).name).toBe(OMD_PKG)
    expect(existsSync(join(testDir, 'node_modules', '@sakura12', 'other', 'package.json'))).toBe(true) // 源作用域里的其他包照常可用
    expect(existsSync(join(testDir, 'node_modules', '.modules.yaml'))).toBe(false)
    const c = cleanupThrowaway({ sourceDir: src, testDir, workDir: null })
    expect(c.skipped).toBeNull()
    expect(existsSync(testDir)).toBe(false)
    expect(existsSync(join(src, 'node_modules', 'a', 'lib', 'index.js')), '源 node_modules 必须完好').toBe(true)
    expect(JSON.parse(readFileSync(join(src, 'node_modules', ...OMD_PKG.split('/'), 'package.json'), 'utf8')).name, '源里残留的旧链接目录必须原样（自带条目不得写进源）').toBe('stale-link-in-source')
    expect(existsSync(join(repo, 'package.json')), '工作树必须完好').toBe(true)
    rmSync(src, { recursive: true, force: true }); rmSync(repo, { recursive: true, force: true })
  })
  test.runIf(win)('清理闸：node_modules 之外还藏着一个 junction → 拒绝递归删除、目录保留、链接目标完好；摘掉它之后才能删', () => {
    const src = mkSrc(), testDir = mkdtempSync(join(tmpdir(), 'omd-tp-test-'))
    mkdirSync(join(testDir, 'extra'))
    spawnSync('cmd', ['/c', 'mklink', '/J', join(testDir, 'extra', 'link'), join(src, 'node_modules', 'a')], { encoding: 'utf8' })
    expect(reparsePointsUnder(testDir)).toEqual([join(testDir, 'extra', 'link')])
    const c = cleanupThrowaway({ sourceDir: src, testDir, workDir: null })
    expect(c.skipped).toMatch(/重解析点.*extra/)
    expect(existsSync(testDir)).toBe(true)
    expect(existsSync(join(src, 'node_modules', 'a', 'lib', 'index.js'))).toBe(true)
    expect(rmdirLink(join(testDir, 'extra', 'link'))).toBe(true)
    expect(existsSync(join(src, 'node_modules', 'a', 'lib', 'index.js')), '摘链接不等于删目标').toBe(true)
    expect(cleanupThrowaway({ sourceDir: src, testDir, workDir: null }).skipped).toBeNull()
    rmSync(src, { recursive: true, force: true })
  })
  test.runIf(win)('rmdirLink：非链接 → false 且不删；链接 → true；reparsePointsUnder 递归且不跟随', () => {
    const d = mkdtempSync(join(tmpdir(), 'omd-tp-rl-'))
    writeFileSync(join(d, 'file.txt'), 'x')
    expect(rmdirLink(join(d, 'file.txt'))).toBe(false)
    expect(existsSync(join(d, 'file.txt'))).toBe(true)
    expect(rmdirLink(join(d, 'missing'))).toBe(true)
    expect(reparsePointsUnder(d)).toEqual([])
    rmSync(d, { recursive: true, force: true })
  })
  test('ensureOmdInTestProfile：源以 link: 装着且在位 → source、依赖不动；源没装 → own、补 link:<工作树> 与 bundle 条目（已有则不重复）', () => {
    const src = mkdtempSync(join(tmpdir(), 'omd-tp-src-'))
    const nm = join(src, 'node_modules', ...OMD_PKG.split('/'))
    const base = { name: 'dsh-profile-web', dependencies: { other: '1.0.0' }, dsh: { profile: { bundles: ['@deepseek-ai/dsh-base'], patchReload: 'live' } } }
    const none = ensureOmdInTestProfile({ sourceDir: src, pkg: base, repoRoot: 'D:\\omd\\' })
    expect(none.mode).toBe('own')
    expect(none.pkg.dependencies[OMD_PKG]).toBe('link:D:/omd')
    expect(none.pkg.dependencies.other).toBe('1.0.0')
    expect(none.pkg.dsh.profile.bundles).toEqual(['@deepseek-ai/dsh-base', OMD_PKG])
    expect(none.pkg.dsh.profile.patchReload).toBe('live')
    expect(base.dependencies[OMD_PKG]).toBeUndefined() // 不改入参
    mkdirSync(nm, { recursive: true }); writeFileSync(join(nm, 'package.json'), '{}')
    const linked = ensureOmdInTestProfile({ sourceDir: src, pkg: { ...base, dependencies: { ...base.dependencies, [OMD_PKG]: 'link:D:/elsewhere' } }, repoRoot: 'D:\\omd\\' })
    expect(linked.mode).toBe('source')
    expect(linked.pkg.dependencies[OMD_PKG]).toBe('link:D:/elsewhere')
    // 声明了 link: 但 node_modules 里不在位（升级把链接摘了）→ own
    rmSync(nm, { recursive: true, force: true })
    expect(ensureOmdInTestProfile({ sourceDir: src, pkg: { ...base, dependencies: { ...base.dependencies, [OMD_PKG]: 'link:D:/omd' } }, repoRoot: 'D:/omd' }).mode).toBe('own')
    rmSync(src, { recursive: true, force: true })
  })
  test('readDefaultModel / withDefaultModel：只改 agent-default-model 那一块的 provider 与 model，其余行逐字节不变；没有该块 → ok:false 原文', () => {
    const patch = [
      'models: []',
      '- id: agent-default-model',
      '  name: "@deepseek-ai/dsh-agent-default-model"',
      '  config:',
      '    provider: minimax-cn',
      '    model: MiniMax-M3',
      '- id: subagent-model-selection-settings',
      '  config:',
      '    allowedModels:',
      '      - provider: sakura',
      '        model: other-model', // 与要改写的值不同：跨块改写才会在这里露出来
    ].join('\r\n')
    expect(readDefaultModel(patch)).toEqual({ provider: 'minimax-cn', model: 'MiniMax-M3' })
    const r = withDefaultModel(patch, 'sakura', 'k3')
    expect(r.ok).toBe(true)
    expect(readDefaultModel(r.text)).toEqual({ provider: 'sakura', model: 'k3' })
    expect(r.text.split('\r\n').filter((l) => l.includes('model:'))).toEqual(['    model: k3', '        model: other-model']) // 后一块逐字不变
    expect(r.text.startsWith('models: []\r\n- id: agent-default-model\r\n  name: "@deepseek-ai/dsh-agent-default-model"\r\n  config:')).toBe(true)
    const providers = [
      '- id: llm-pi-ai', '  config:', '    providers:', '      sakura:', '        apiKeyEnv: SAKURA_API_KEY',
      '        fallbackRoutes:',
      '          - id: not-a-model', // provider 下别的同层列表：不是模型
      '        models:',
      '          - id: glm-5.4',
      '            name: glm-5.4',
      '          - id: MiniMax-M4   # 注释',
      '        extraRoutes:',
      '          - id: also-not-a-model', // models 之后的另一个同级列表
      '      minimax-cn:',
      '        models:',
      '          - id: MiniMax-M3',
      '',
    ].join('\n')
    expect(readProviderModels(providers, 'sakura')).toEqual(['glm-5.4', 'MiniMax-M4'])
    expect(readProviderModels(providers, 'minimax-cn')).toEqual(['MiniMax-M3'])
    expect(readProviderModels(providers, 'nope')).toEqual([])
    expect(readProviderModels(providers.replace('      sakura:', '      other:'), 'sakura')).toEqual([]) // 只认 providers 下的键
    const noBlock = withDefaultModel('- id: other\n  config:\n    provider: x\n', 'sakura', 'k3')
    expect(noBlock.ok).toBe(false)
    expect(readDefaultModel(noBlock.text)).toBeNull()
  })
})

describe('评审修复（2026-12-17）：残留清理与 cleanup 的链接边界', () => {
  const win = process.platform === 'win32'
  const mkSrc = () => { // 源 node_modules：一个真包目录 + 一个链接条目（模拟 pnpm 的链接布局）
    const src = mkdtempSync(join(tmpdir(), 'omd-tp-src-'))
    mkdirSync(join(src, 'node_modules', 'realpkg'), { recursive: true })
    writeFileSync(join(src, 'node_modules', 'realpkg', 'index.js'), 'x')
    spawnSync('cmd', ['/c', 'mklink', '/J', join(src, 'node_modules', 'linkedpkg'), join(src, 'node_modules', 'realpkg')], { encoding: 'utf8' })
    return src
  }
  test.runIf(win)('sweepStaleNodeModules：残留 profile 的 node_modules 是指向源的整体 junction → 只删这个链接，源里的链接条目完好；真目录布局 → 摘子树链接', () => {
    const src = mkSrc(), stale = mkdtempSync(join(tmpdir(), 'omd-tp-stale-'))
    spawnSync('cmd', ['/c', 'mklink', '/J', join(stale, 'node_modules'), join(src, 'node_modules')], { encoding: 'utf8' })
    expect(existsSync(join(stale, 'node_modules', 'realpkg', 'index.js'))).toBe(true)
    expect(sweepStaleNodeModules(stale)).toEqual([])
    expect(existsSync(join(stale, 'node_modules'))).toBe(false)
    expect(existsSync(join(src, 'node_modules', 'linkedpkg')), '源里的链接条目必须还在').toBe(true) // 旧实现会把它删掉
    expect(existsSync(join(src, 'node_modules', 'realpkg', 'index.js'))).toBe(true)
    mkdirSync(join(stale, 'node_modules', '@scope'), { recursive: true })
    spawnSync('cmd', ['/c', 'mklink', '/J', join(stale, 'node_modules', '@scope', 'x'), join(src, 'node_modules', 'realpkg')], { encoding: 'utf8' })
    expect(sweepStaleNodeModules(stale)).toEqual([])
    expect(existsSync(join(stale, 'node_modules', '@scope', 'x'))).toBe(false)
    expect(existsSync(join(src, 'node_modules', 'realpkg', 'index.js'))).toBe(true)
    expect(sweepStaleNodeModules(stale)).toEqual([])
    rmSync(stale, { recursive: true, force: true }); rmSync(src, { recursive: true, force: true })
  })
  test.runIf(win)('cleanupThrowaway：testDir 本身是指向源的 junction → 拒绝（按链接判），源完好；悬空的 node_modules junction → 删链接并清目录；拒绝时打 WARNING', () => {
    const src = mkSrc(), holder = mkdtempSync(join(tmpdir(), 'omd-tp-holder-'))
    spawnSync('cmd', ['/c', 'mklink', '/J', join(holder, 'evil'), src], { encoding: 'utf8' })
    const warned = []
    const origErr = console.error; console.error = (m) => { warned.push(String(m)); origErr(m) }
    let r
    try { r = cleanupThrowaway({ sourceDir: src, testDir: join(holder, 'evil'), workDir: null }) } finally { console.error = origErr }
    expect(r.skipped).toMatch(/本身是链接/)
    expect(warned.some((w) => w.includes(r.skipped))).toBe(true)
    expect(existsSync(join(src, 'node_modules', 'linkedpkg')), '源里的链接条目必须还在').toBe(true)
    expect(existsSync(join(src, 'node_modules', 'realpkg', 'index.js'))).toBe(true)
    spawnSync('cmd', ['/c', 'rmdir', join(holder, 'evil')], { encoding: 'utf8' }) // 只删链接
    expect(existsSync(join(src, 'node_modules', 'realpkg', 'index.js'))).toBe(true)
    const d = mkdtempSync(join(tmpdir(), 'omd-tp-dangling-'))
    spawnSync('cmd', ['/c', 'mklink', '/J', join(d, 'node_modules'), join(d, 'nope')], { encoding: 'utf8' })
    expect(existsSync(join(d, 'node_modules'))).toBe(false)
    expect(cleanupThrowaway({ sourceDir: src, testDir: d, workDir: null }).skipped).toBeNull()
    expect(existsSync(d)).toBe(false)
    expect(existsSync(join(src, 'node_modules', 'realpkg', 'index.js'))).toBe(true)
    rmSync(holder, { recursive: true, force: true }); rmSync(src, { recursive: true, force: true })
  })

  test.runIf(win)('链接型 test profile：守卫在任何文件改动之前拒绝（FatalError，不清理）；残留清理对它也拒绝且不动目标里的链接；文件型 symlink 用 unlink 删掉', () => {
    const src = mkSrc(), holder = mkdtempSync(join(tmpdir(), 'omd-tp-holder-'))
    spawnSync('cmd', ['/c', 'mklink', '/J', join(holder, 'evil'), src], { encoding: 'utf8' })
    const evil = join(holder, 'evil')
    expect(() => assertDistinctProfiles({ sourceName: 'web', testName: 'webprobe', sourceDir: src, testDir: evil })).toThrow(/本身是链接/) // 组合反例（最终复审）：经 junction 进去后 nm 是源的真目录
    expect(sweepStaleNodeModules(evil)).toEqual([evil])
    expect(existsSync(join(src, 'node_modules', 'linkedpkg')), '源里的链接条目必须还在').toBe(true)
    expect(existsSync(join(src, 'node_modules', 'realpkg', 'index.js'))).toBe(true)
    // 文件型 symlink：rmdir 删不掉，要走 unlink
    const d = mkdtempSync(join(tmpdir(), 'omd-tp-sym-'))
    writeFileSync(join(d, 'target.txt'), 'x')
    let made = true
    try { symlinkSync(join(d, 'target.txt'), join(d, 'link.txt'), 'file') } catch { made = false } // 无特权时建不了文件型 symlink：只跳过这一段
    if (made) {
      expect(existsSync(join(d, 'link.txt'))).toBe(true)
      expect(rmdirLink(join(d, 'link.txt'))).toBe(true)
      expect(existsSync(join(d, 'link.txt'))).toBe(false)
      expect(existsSync(join(d, 'target.txt'))).toBe(true)
    }
    spawnSync('cmd', ['/c', 'rmdir', evil], { encoding: 'utf8' })
    rmSync(holder, { recursive: true, force: true }); rmSync(d, { recursive: true, force: true }); rmSync(src, { recursive: true, force: true })
  })
})

