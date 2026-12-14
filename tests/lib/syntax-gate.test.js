// tests/lib/syntax-gate.test.js
// 全量语法门：对 lib/、bin/、scripts/、tests/ 下每个源文件跑 `node --check`，另给手写客户端包钉尾部哨兵。
// tests/ 也在内（2026-12-14）：测试文件解析失败时 vitest 只会静默少跑——当天一个多敲的右括号让 hud-route 的 10 条测试整文件消失。
// 起因（2026-12-12）：用读工具整读 900 行的 lib/client.js 再整写，读结果被静默截断，写出的包缺尾（语法错），
// 且被宿主热推到了在线 GUI。client.js 有 vm 加载测试能抓到这类截断，但 lib/ 与 scripts/ 里没有加载测试的文件
// 此前无人把关（独立评审建议：先补这道便宜的全量门）。
import { test, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, dirname, extname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SOURCE_EXT = new Set(['.js', '.mjs', '.cjs'])

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue
    const p = join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (SOURCE_EXT.has(extname(e.name))) out.push(p)
  }
  return out
}

test('语法门：lib/、bin/、scripts/、tests/ 下每个源文件都能通过 node --check', () => {
  const files = ['lib', 'bin', 'scripts', 'tests'].flatMap((d) => (existsSync(join(ROOT, d)) ? walk(join(ROOT, d)) : [])) // 目录缺席不算错
  expect(files.length).toBeGreaterThan(10)
  const broken = []
  for (const f of files) {
    try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }) } catch (e) {
      broken.push(relative(ROOT, f) + ': ' + String(e.stderr || e.message).split('\n').filter(Boolean).slice(-1)[0])
    }
  }
  expect(broken, broken.join('\n')).toEqual([])
})

test('lib/client.js 尾部哨兵：以收尾的 "});" 加换行结束，末 10 行含导出与 return（整写被截断即红）', () => {
  const src = readFileSync(join(ROOT, 'lib', 'client.js'), 'utf8')
  expect(src.endsWith('});\n')).toBe(true)
  const tail = src.trimEnd().split('\n').slice(-10).join('\n')
  for (const s of ['exports.HudPanel = HudPanel;', 'return module.exports;']) expect(tail).toContain(s)
})
