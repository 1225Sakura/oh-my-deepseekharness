// tests/docs/model-id-examples.test.js
// 用户可见示例里的模型 id 绊线：DeepSeek API 的 V3 时代名（deepseek-chat / deepseek-reasoner）已不在官方名录
// （api-docs.deepseek.com 2026-12-09 实取：deepseek-flash = V4.1-Flash，deepseek-v4-pro = V4-Pro；旧名 deepseek-v4-flash 仍接受）。
// 历史评审/台账文档记录的是当时事实，不在扫描范围；测试夹具里的假路由（glm-5.3-flash 等）不对外，也不在范围。
import { test, expect, describe } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const RETIRED = /deepseek-(chat|reasoner)\b/
const files = ['README.md', 'lib/delegate.js', 'lib/config.js', ...readdirSync(join(ROOT, 'assets', 'skills', 'omd-setup')).map(f => 'assets/skills/omd-setup/' + f), ...readdirSync(join(ROOT, 'assets', 'agents')).map(f => 'assets/agents/' + f)]

describe('模型 id 示例：用户可见面不含退役的 DeepSeek V3 时代名', () => {
  test('README / 工具与 Config 描述 / omd-setup / 角色卡 零 deepseek-chat、deepseek-reasoner', () => {
    expect(files.length).toBeGreaterThan(60)
    const offenders = []
    for (const f of files) {
      const text = readFileSync(join(ROOT, f), 'utf8')
      text.split(/\r?\n/).forEach((line, i) => { if (RETIRED.test(line)) offenders.push(f + ':' + (i + 1) + ': ' + line.trim().slice(0, 120)) })
    }
    expect(offenders, '改用现行 id（deepseek-flash / deepseek-v4-pro）或与部署无关的占位').toEqual([])
  })
  test('README 的示例确已指向现行 id', () => {
    const readme = readFileSync(join(ROOT, 'README.md'), 'utf8')
    expect(readme).toContain('deepseek/deepseek-v4-pro')
    expect(readme).toContain('deepseek-v4-pro')
  })
})
