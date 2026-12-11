// tests/docs/parity-overview.test.js
// parity 总览计数守门（独立评审 2026-12-11 L6：70→71 的算术此前没有任何测试钉住）。
import { test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const DOC = join(dirname(fileURLToPath(import.meta.url)), '../../docs/feature-parity-audit.md')

test('parity 总览计数自洽：基数小计 = 已完成 + 不做/不适用（+ 将来拆出的 ⚠️/❌ 行）；评估全集 = 基数小计 + 各「评估行」', () => {
  const text = readFileSync(DOC, 'utf8')
  const head = text.indexOf('## 总览计数')
  expect(head).toBeGreaterThan(-1)
  const table = text.slice(head, text.indexOf('\n## ', head + 1))
  // 数字列加粗与否都认：新行忘了加粗不能被静默跳过（评审 2026-12-11 N1 的假绿之一）
  const rows = [...table.matchAll(/^\| ([^|]+?) \| ([^|]*?) \| \*{0,2}(\d+)\*{0,2} \|/gm)].map(m => ({ label: m[1].trim(), prev: m[2].trim(), n: Number(m[3]) }))
  const one = (label) => { const r = rows.find(x => x.label === label); expect(r, '缺行：' + label).toBeTypeOf('object'); return r.n }
  const sum = (re) => rows.filter(x => re.test(x.label)).reduce((a, x) => a + x.n, 0)
  const done = one('✅ 已完成'), notDo = one('🚫 决定不做 / 不适用'), base = one('**45 点基数小计**'), total = one('**评估全集**')
  expect(base).toBe(done + notDo + sum(/^(⚠️|❌)/))
  // 「新增评估行」= 除四个锚点行与 ⚠️/❌ 行以外的全部行（不靠标签子串：将来改了名字的新行也要进求和）
  const ANCHORS = ['✅ 已完成', '🚫 决定不做 / 不适用', '**45 点基数小计**', '**评估全集**']
  const added = rows.filter(x => ANCHORS.indexOf(x.label) < 0 && !/^(⚠️|❌)/.test(x.label))
  expect(added.length).toBeGreaterThanOrEqual(2) // 至少：U7-S1 批次 + 宿主投影缝评估行
  expect(total, '评估全集 ≠ 基数 + 各评估行：' + added.map(x => x.label + '=' + x.n).join('；')).toBe(base + added.reduce((a, x) => a + x.n, 0))
})
