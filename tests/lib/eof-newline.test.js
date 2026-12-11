// tests/lib/eof-newline.test.js
// 行尾换行门（2026-12-11）：编辑工具在文件末尾做定点编辑会吞掉最后的换行——同一批里反复出现（评审连续四轮点名）。
// 约定：仓内所有受版本控制的文本源文件以一个换行结束；新增文件类型请加进 TEXT_RE。
import { test, expect, describe } from 'vitest'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const TEXT_RE = /\.(?:[cm]?js|ts|md|json|yml|yaml|txt)$/i

describe('行尾换行', () => {
  test('git 跟踪的文本文件都以换行结束', async () => {
    const { stdout } = await promisify(execFile)('git', ['ls-files', '-z'], { cwd: ROOT, maxBuffer: 64 << 20 })
    const files = stdout.split('\0').filter(Boolean).filter(f => TEXT_RE.test(f))
    expect(files.length).toBeGreaterThan(40)
    const offenders = []
    for (const f of files) {
      let buf
      try { buf = readFileSync(join(ROOT, f)) } catch { continue }
      if (buf.length === 0) continue
      if (buf[buf.length - 1] !== 0x0A) offenders.push(f)
    }
    expect(offenders, '以下文件缺行尾换行（编辑工具在文件末尾编辑后会吞掉）：').toEqual([])
  })
})
