// tests/lib/phase3-route-audit.test.js
// Phase 3 / STRUCT-003：9 条关键词路由 vs 原生 Skills modelInvocable 双通道矩阵（机制+本机存档只读）。
import { test, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { auditKeywordRoutes, SAMPLE_PROMPTS, ROUTE_AUDIT_SCHEMA } from '../../scripts/audit-keyword-routes.mjs'
import { KEYWORD_REGISTRY } from '../../lib/keywords.js'
import { HOOK_SOURCE } from '../../lib/sources.js'

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const ASSETS = join(ROOT, 'assets')
const NOW = new Date('2026-12-30T04:00:00.000Z')
const T = (min) => new Date(NOW.getTime() - (60 - min) * 60000)
const line = (type, time, data) => JSON.stringify({ type, time: time.getTime(), data })
const tmp = () => mkdtempSync(join(tmpdir(), 'omd-phase3-routes-'))

test('真实资产机制矩阵：当前 9 条路由（含 wiki；旧 ADR 记的 8 是文档漂移）全部同时具备确定性 hook 与 modelInvocable=true', async () => {
  const j = await auditKeywordRoutes({ sessionsRoot: join(tmpdir(), 'omd-no-such-sessions-for-test'), assetsRoot: ASSETS, now: NOW, includeTemp: false })
  expect(j.schema).toBe(ROUTE_AUDIT_SCHEMA)
  expect(j.scope).toMatchObject({ assetSkills: 50, assetRoles: 33 })
  expect(j.routes).toHaveLength(KEYWORD_REGISTRY.length)
  expect(j.routes.map(r => r.target)).toEqual(['cancel', 'ralph', 'autopilot', 'ralplan', 'deep-interview', 'ai-slop-cleaner', 'review', 'tdd', 'wiki'])
  expect(Object.keys(SAMPLE_PROMPTS)).toHaveLength(9)
  for (const r of j.routes) {
    expect(r.deterministicHook.matchedTarget, r.target).toBe(r.target)
    expect(r.deterministicHook.wouldFire, r.target).toBe(true)
    expect(r.assetSkill, r.target).toEqual({ present: true, modelInvocable: true, userInvocable: true })
    expect(r.overlap.deterministicHookFires, r.target).toBe(true)
    expect(r.overlap.nativeModelCanSeeSkill, r.target).toBe(false) // no runtime catalog in a missing-sessions fixture
    expect(r.disposition.confidence).toContain('mechanism-level')
  }
  expect(j.observed.runtimeCatalog.found).toBe(false)
  expect(j.mechanism.runtimeEvidence).toContain('no complete runtime skill-catalog observed')
  expect(j.mechanism.dualChannelRisk).toContain('asset-level only')
  expect(j.stateContractFindings).toEqual(['cancel', 'ai-slop-cleaner', 'wiki']) // arm:true 但不在五模式 MODE_LABELS
  const by = Object.fromEntries(j.routes.map(r => [r.target, r]))
  for (const t of ['ralph', 'autopilot', 'ralplan', 'deep-interview']) { expect(by[t].deterministicHook.armState).toBe(true); expect(by[t].deterministicHook.injectGuide).toBe(false); expect(by[t].disposition.action).toBe('keep-hard-route') }
  for (const t of ['review', 'tdd']) { expect(by[t].deterministicHook.armState).toBe(false); expect(by[t].deterministicHook.injectGuide).toBe(true); expect(by[t].deterministicHook.notice).toBe('guide'); expect(by[t].disposition.action).toBe('candidate-native-only') }
  expect(by['ai-slop-cleaner'].deterministicHook.notice).toBe('activation')
  expect(by.wiki.stateContractMismatch).toBe(true)
  expect(by.cancel.disposition.action).toBe('keep-hard-route')
  expect(j.routes.every(r => /禁用|不删除|不修改|只读/.test(j.limits.join(' ')))).toBe(true)
})

test('实测存档：最近真实 skill-catalog 全部可见；合成 hook notice + 后续 skill 加载可计共现；输出无正文/路径', async () => {
  const dir = tmp()
  try {
    const proj = join(dir, 'realproj', 'session-x')
    mkdirSync(proj, { recursive: true })
    const catalog = '<available_skills>\n' + KEYWORD_REGISTRY.map(e => '- `' + e.target + '`: test').join('\n') + '\n</available_skills>'
    const lines = [
      line('user/message', T(1), { source: { kind: 'skill-catalog' }, content: [{ type: 'text', text: catalog }] }),
      line('user/message', T(2), { source: { kind: HOOK_SOURCE }, content: [{ type: 'text', text: '[MAGIC KEYWORD: ralph] SECRET_MARKER_do_not_export' }] }),
      line('user/message', T(2.5), { source: { kind: 'skill-catalog', incomplete: true }, content: [{ type: 'text', text: '<available_skills>\n</available_skills>' }] }),
      line('tool/ptc-dispatch', T(3), { name: 'skill', arguments: { name: 'ralph' }, isError: false, content: [{ type: 'text', text: 'SECRET_MARKER_body' }] }),
      line('tool/call', T(4), { name: 'skill', arguments: JSON.stringify({ name: 'review' }) }),
      line('tool/call', T(4.5), { name: 'skill', arguments: JSON.stringify({ name: 'ralph' }) }),
      line('tool/call', T(5), { name: 'skill', arguments: JSON.stringify({ name: 'not-a-route' }) }),
    ]
    writeFileSync(join(proj, 'session.v4.jsonl'), lines.join('\n') + '\n', 'utf8')
    const j = await auditKeywordRoutes({ sessionsRoot: dir, assetsRoot: ASSETS, now: NOW, includeTemp: true })
    expect(j.observed.filesScanned).toBe(1)
    expect(j.observed.runtimeCatalog).toMatchObject({ found: true, skillCount: 9, at: T(1).toISOString() })
    expect(j.observed.catalogMessages).toBe(1)
    expect(j.observed.incompleteCatalogMessages).toBe(1)
    expect(j.mechanism.runtimeEvidence).toContain('9/9 route targets')
    for (const r of j.routes) {
      expect(r.nativeModelRoute.inLatestRuntimeCatalog, r.target).toBe(true)
      expect(r.overlap.bothChannelsVisible, r.target).toBe(true)
    }
    expect(j.observed.keywordNoticeMessages).toBe(1)
    expect(j.observed.noticeByTarget.ralph).toBe(1)
    expect(j.observed.skillLoadsToRouteTargets.ralph).toBe(2) // two later loads after one notice
    expect(j.observed.skillLoadsToRouteTargets.review).toBe(1)
    expect(j.observed.noticeThenSkillLoadPairsByTarget.ralph).toBe(1) // greedy 1:1, not confirmed causal
    expect(j.observed.noticeThenSkillLoadPairsByTarget.review).toBe(0)
    const text = JSON.stringify(j)
    expect(text).not.toContain('SECRET_MARKER')
    expect(text).not.toContain('realproj')
    expect(text).not.toContain('session-x')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('默认排除 Temp 合成会话：仅有临时目录样本时 real catalog 不成立，不会误当生产证据', async () => {
  const dir = tmp()
  try {
    const proj = join(dir, 'tproj', 'session-t')
    mkdirSync(proj, { recursive: true })
    const catalog = '<available_skills>\n' + KEYWORD_REGISTRY.map(e => '- `' + e.target + '`: test').join('\n') + '\n</available_skills>'
    const lines = [
      line('user/message', T(1), { source: { kind: 'skill-catalog' }, content: [{ type: 'text', text: catalog }] }),
      line('tool/ptc-dispatch', T(2), { name: 'skill', arguments: { name: 'ralph' } }),
    ]
    writeFileSync(join(proj, 'session.v4.jsonl'), lines.join('\n') + '\n', 'utf8')
    const j = await auditKeywordRoutes({ sessionsRoot: dir, assetsRoot: ASSETS, now: NOW, includeTemp: false })
    expect(j.observed.filesSkippedTemp).toBe(1)
    expect(j.observed.filesScanned).toBe(0)
    expect(j.observed.runtimeCatalog.found).toBe(false)
    expect(j.observed.skillLoadsToRouteTargets.ralph).toBe(0)
    for (const r of j.routes) expect(r.overlap.bothChannelsVisible, r.target).toBe(false)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
