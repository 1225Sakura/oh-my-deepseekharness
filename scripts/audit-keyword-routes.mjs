#!/usr/bin/env node
// scripts/audit-keyword-routes.mjs
// Phase 3（STRUCT-003）：关键词路由硬触发 vs 宿主原生 Skills modelInvocable 双通道审计（本地只读）。
// 产出矩阵：每条路由的匹配形态/是否预写模式状态/是否仅注入指引；对应 skill 在资产里的 invocation 与真实宿主最近一次
// skill-catalog（model-facing）是否可见；本机真实会话里该 skill 的加载次数与可观测的 hook notice 共现。
// 只输出机制与聚合计数，不输出会话正文；敏感观察仅作历史背景，不作为删改技能/角色的依据。
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { KEYWORD_REGISTRY } from '../lib/keywords.js'
import { detectKeyword } from '../lib/hook.js'
import { loadAssets } from '../lib/skills.js'
import { MODE_LABELS } from '../lib/hud.js'
import { HOOK_SOURCE, LEGACY_HOOK_SOURCE } from '../lib/sources.js'
import { defaultSessionsRoot } from './phase3-usage-inventory.mjs'
import { decodeSessionBufferDetailed, isTempSessionPath, listSessionArchives, scanJsonLines } from './lib/session-archive.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
export const DEFAULT_ROOT = resolve(HERE, '..')
export const ROUTE_AUDIT_SCHEMA = 'omd.phase3.keyword-route-overlap.v1'

// 每条路由一个确定性触发样例（由 lib/hook.detectKeyword 原样判定，避免手写谓词与实现漂移）。
export const SAMPLE_PROMPTS = Object.freeze({
  cancel: 'cancelomd',
  ralph: 'ralph: 示例任务',
  autopilot: 'autopilot 完成一个示例任务',
  ralplan: 'ralplan: 示例主题',
  'deep-interview': 'deep interview 澄清一个示例需求',
  'ai-slop-cleaner': 'deslop this sample module',
  review: '请做 code review',
  tdd: 'tdd 模式：先写测试',
  wiki: 'wiki: 示例知识页',
})

// 机制层的初步处置（须待 28 天窗口与独立批准后才可改变默认路由；本脚本不修改任何路由/技能）。
export const DISPOSITIONS = Object.freeze({
  cancel: { action: 'keep-hard-route', note: '独占优先级控制词（cancelomd/stopomd）必须确定性生效；但当前 arm:true 会写非五模式状态，需另案校正状态语义。' },
  ralph: { action: 'keep-hard-route', note: '显式 ralph:/用 ralph 锚定 + 状态预写是编排语义，原生 catalog 不能替代。' },
  autopilot: { action: 'keep-hard-route', note: '句首自然触发 + 状态预写是编排入口，保留硬路由。' },
  ralplan: { action: 'keep-hard-route', note: '显式锚定 + 共识规划状态预写，保留硬路由。' },
  'deep-interview': { action: 'keep-hard-route', note: '句首自然触发 + 状态预写，保留硬路由。' },
  'ai-slop-cleaner': { action: 'candidate-native-only', note: '非五模式却 arm:true 写状态（契约不一致）；原生 catalog 可发现 skill，候选交回模型按需加载并校正 hook。' },
  review: { action: 'candidate-native-only', note: '仅行内指引、不预写状态；skill 本身 modelInvocable 且描述含触发语义，候选移除重复指引交回原生按需加载。' },
  tdd: { action: 'candidate-native-only', note: '仅行内指引、不预写状态；skill 本身 modelInvocable，候选交回原生按需加载。' },
  wiki: { action: 'candidate-native-only', note: '非五模式却 arm:true 写状态（契约不一致）；原生 catalog 可发现 skill，候选交回原生按需加载并校正 hook。' },
})

const asObject = (a) => { if (a && typeof a === 'object' && !Array.isArray(a)) return a; if (typeof a === 'string') { try { const p = JSON.parse(a); return p && typeof p === 'object' && !Array.isArray(p) ? p : null } catch { return null } } return null }
const fmt = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null)

export async function auditKeywordRoutes({ sessionsRoot, assetsRoot, now = new Date(), includeTemp = false }) {
  const assets = await loadAssets({ assetsRoot, language: 'zh' })
  const skillByName = new Map(assets.skills.map(s => [s.name, s]))
  const targets = KEYWORD_REGISTRY.map(e => e.target)
  const targetSet = new Set(targets)
  const skillLoads = Object.fromEntries(targets.map(t => [t, 0]))
  const noticeByTarget = Object.fromEntries(targets.map(t => [t, 0]))
  const noticeThenSkillLoadPairs = Object.fromEntries(targets.map(t => [t, 0]))
  let latestCatalog = null, catalogMessages = 0, incompleteCatalogMessages = 0
  let filesScanned = 0, filesSkippedTemp = 0, filesUnreadable = 0, filesTornTail = 0, linesParsed = 0, minTime = Infinity, maxTime = -Infinity
  const archives = listSessionArchives(sessionsRoot)
  for (const a of archives) {
    if (!includeTemp && isTempSessionPath(a.path)) { filesSkippedTemp++; continue }
    let raw
    try { const d = decodeSessionBufferDetailed(readFileSync(a.path), { zstd: a.path.endsWith('.zstd') }); raw = d.text; if (d.tornStart !== undefined) filesTornTail++ } catch { filesUnreadable++; continue }
    filesScanned++
    const events = []
    const st = scanJsonLines(raw, (r) => {
      const t = Number(r?.time)
      if (Number.isFinite(t)) { if (t < minTime) minTime = t; if (t > maxTime) maxTime = t; if (t > now.getTime()) return }
      if (r.type === 'user/message') {
        const d = r.data || {}
        const kind = d.source?.kind
        if (kind === HOOK_SOURCE || kind === LEGACY_HOOK_SOURCE) {
          const txt = Array.isArray(d.content) ? d.content.map(b => (typeof b?.text === 'string' ? b.text : '')).join('\n') : ''
          let m = /\[MAGIC KEYWORD: ([^\]]+)\]/.exec(txt)
          const role = m ? 'activation' : (/\[关键词指引: ([^\]]+)\]/.exec(txt)?.[0] ? 'guide' : null)
          if (!m) m = /\[关键词指引: ([^\]]+)\]/.exec(txt)
          if (m && targetSet.has(m[1])) { noticeByTarget[m[1]]++; events.push({ role, target: m[1], t }) }
        } else if (kind === 'skill-catalog' && Array.isArray(d.content)) {
          const incomplete = d.incomplete === true || d.source?.incomplete === true
          if (incomplete) { incompleteCatalogMessages++; return }
          const txt = d.content.map(b => (typeof b?.text === 'string' ? b.text : '')).join('\n')
          const names = [...txt.matchAll(/^- `([^`]+)`:/gm)].map(m => m[1])
          if (names.length) { catalogMessages++; if (!latestCatalog || t > latestCatalog.t) latestCatalog = { t, names: [...new Set(names)] } }
        }
      } else if (r.type === 'tool/call' || r.type === 'tool/ptc-dispatch') {
        const d = r.data || {}
        if (d.name === 'skill') {
          const args = asObject(d.arguments)
          const nm = args?.name ?? args?.skill
          if (typeof nm === 'string' && targetSet.has(nm)) { skillLoads[nm]++; events.push({ role: 'skill', target: nm, t }) }
        }
      }
    })
    linesParsed += st.parsed
    // Greedy 1:1 pairing: each notice pairs with at most one later same-target skill load in this archive; not causal.
    const skillEvents = events.filter(e => e.role === 'skill')
    const usedSkill = new Set()
    for (const n of events.filter(e => e.role !== 'skill').sort((a, b) => a.t - b.t)) {
      const idx = skillEvents.findIndex((s, i) => !usedSkill.has(i) && s.target === n.target && s.t >= n.t)
      if (idx >= 0) { usedSkill.add(idx); noticeThenSkillLoadPairs[skillEvents[idx].target]++ }
    }
  }
  const runtimeNames = new Set(latestCatalog?.names ?? [])
  const visibleTargetCount = latestCatalog ? targets.filter(t => runtimeNames.has(t)).length : null
  const runtimeEvidence = latestCatalog ? `complete runtime model-facing skill-catalog at ${fmt(latestCatalog.t)} exposes ${visibleTargetCount}/${targets.length} route targets (${runtimeNames.size} skills total)` : 'no complete runtime skill-catalog observed in supplied local corpus; only asset-level modelInvocable is known'
  const modeNames = new Set(Object.keys(MODE_LABELS))
  const routes = KEYWORD_REGISTRY.map((e) => {
    const sample = SAMPLE_PROMPTS[e.target] ?? e.triggers[0]
    const hit = detectKeyword(sample)
    const hook = { match: e.hook?.match ?? null, armState: e.hook?.arm === true, injectGuide: e.hook?.injectGuide === true, wouldFire: hit?.target === e.target, notice: hit?.target === e.target ? (e.hook?.arm ? 'activation' : e.hook?.injectGuide ? 'guide' : 'none') : 'none' }
    const s = skillByName.get(e.target)
    const modelInvocable = s?.invocation?.modelInvocable === true
    const runtimeVisible = latestCatalog ? runtimeNames.has(e.target) : null
    const declaredStateMode = modeNames.has(e.target)
    const stateContractMismatch = hook.armState && !declaredStateMode
    const bothChannels = hook.wouldFire && modelInvocable === true && runtimeVisible === true
    return {
      target: e.target, triggers: e.triggers, intent: e.intent,
      deterministicHook: { ...hook, samplePrompt: sample, matchedTarget: hit?.target ?? null },
      assetSkill: s ? { present: true, modelInvocable, userInvocable: s.invocation?.userInvocable === true } : { present: false, modelInvocable: false, userInvocable: false },
      declaredStateMode, stateContractMismatch,
      nativeModelRoute: { assetInvocable: modelInvocable, inLatestRuntimeCatalog: runtimeVisible },
      overlap: { deterministicHookFires: hook.wouldFire, nativeModelCanSeeSkill: modelInvocable && runtimeVisible === true, bothChannelsVisible: bothChannels },
      observed: { skillLoads: skillLoads[e.target], hookNoticeMessages: noticeByTarget[e.target], noticeThenSkillLoadPairs: noticeThenSkillLoadPairs[e.target] },
      disposition: { ...(DISPOSITIONS[e.target] ?? { action: 'review-required', note: '未登记路由：需人工补充审计结论。' }), confidence: 'mechanism-level; final routing decision awaits 28-day usage window' },
    }
  })
  return {
    schema: ROUTE_AUDIT_SCHEMA, generatedAt: now.toISOString(),
    scope: { routes: 'lib/keywords.js KEYWORD_REGISTRY', assetSkills: assets.skills.length, assetRoles: assets.roles.length, nativeModelCatalog: 'host user/message source.kind=skill-catalog' },
    mechanism: { hostSkillVisibility: 'all omd skills registered with invocation.modelInvocable=true (lib/skills.js)', runtimeEvidence, dualChannelRisk: latestCatalog ? 'keyword hook deterministic path and native model-facing skill catalog are both visible for targets present in the catalog; loading is model-mediated after hook notice' : 'asset-level only: hook and modelInvocable=true; no complete runtime catalog in supplied corpus, so live visibility is unconfirmed' },
    observed: { filesConsidered: archives.length, filesScanned, filesSkippedTemp, filesUnreadable, filesTornTail, linesParsed, span: { from: fmt(minTime), to: fmt(maxTime) }, runtimeCatalog: latestCatalog ? { found: true, at: fmt(latestCatalog.t), skillCount: runtimeNames.size, visibleTargets: Object.fromEntries(targets.map(t => [t, runtimeNames.has(t)])) } : { found: false, at: null, skillCount: 0, visibleTargets: Object.fromEntries(targets.map(t => [t, null])) }, catalogMessages, incompleteCatalogMessages, keywordNoticeMessages: Object.values(noticeByTarget).reduce((a, b) => a + b, 0), noticeByTarget, skillLoadsToRouteTargets: skillLoads, noticeThenSkillLoadPairsByTarget: noticeThenSkillLoadPairs, limit: '历史频次为本机全部非临时会话的机制背景；hook notice 未必持久化到 v4 存档；notice→skill 配对仅同归档时间先后 1:1 共现、非因果；不据此作删除/改名决定。' },
    routes,
    stateContractFindings: routes.filter(r => r.stateContractMismatch).map(r => r.target),
    limits: [
      'modelInvocable 来自 assets 加载结果；真实可见性来自最近一条本机 user/message(kind=skill-catalog) 的解析，非模型实际选择概率。',
      'deterministicHook 由 lib/hook.detectKeyword 对固定样例实测；不是对真实模型的端到端复跑。',
      '历史会话只含本机 ~/.dsh/sessions；合成/开发会话可能混入（默认排除 Temp 根）；仅作背景，不是 28 天正式样窗。',
      '本审计只读；不修改 KEYWORD_REGISTRY、hook、skill 调用策略或任何资产。',
    ],
  }
}

function parseArgs(argv) {
  const out = { includeTemp: false, sessions: null, assets: null, out: null, at: null }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--include-temp') out.includeTemp = true
    else if (a === '--help' || a === '-h') out.help = true
    else if (a === '--sessions' || a === '--assets' || a === '--out' || a === '--at') { if (i + 1 >= argv.length) throw new Error('missing value for ' + a); out[a.slice(2)] = argv[++i] }
    else throw new Error('unknown argument: ' + a)
  }
  return out
}

export async function main(argv = process.argv.slice(2)) {
  const a = parseArgs(argv)
  if (a.help) { process.stdout.write('audit-keyword-routes.mjs [--sessions dir] [--assets dir] [--out file] [--at iso] [--include-temp]\n'); return 0 }
  const now = a.at ? new Date(a.at) : new Date()
  if (!Number.isFinite(now.getTime())) throw new Error('invalid --at timestamp')
  const report = await auditKeywordRoutes({ sessionsRoot: a.sessions || defaultSessionsRoot(), assetsRoot: a.assets || join(DEFAULT_ROOT, 'assets'), now, includeTemp: a.includeTemp })
  const text = JSON.stringify(report, null, 2) + '\n'
  if (a.out) { mkdirSync(dirname(resolve(a.out)), { recursive: true }); writeFileSync(a.out, text, 'utf8') } else process.stdout.write(text)
  return 0
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
if (invokedDirectly) main().catch((e) => { process.stderr.write('audit-keyword-routes: ' + (e?.message ?? e) + '\n'); process.exitCode = 1 })
