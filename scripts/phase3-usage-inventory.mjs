#!/usr/bin/env node
// scripts/phase3-usage-inventory.mjs
// Phase 3（STRUCT-003，ADR-0003）≥4 周只读脱敏用量盘点。
// 设计纪律：
// - 只读本机 ~/.dsh/sessions 的 DSH v4 JSONL(.zstd) 存档；不写回、不联网、不上传。
// - 输出仅聚合计数（工具调用、50 技能按名、33 角色按名）；不输出会话正文、prompt、参数或路径。
// - 默认排除宿主/测试临时工作区的合成语料（路径含 AppData/Local/Temp 或 /tmp/）。
// - 计数口径：tool/call 外显调用 + tool/ptc-dispatch 完成的 PTC 内层调用；不重复计 dispatch-start；失败也计尝试。
// - 观测窗固定 28 天：[startedAt, min(now, dueAt)]；首次 --init 定锚，之后重复运行只从原锚累计。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadAssets } from '../lib/skills.js'
import { decodeSessionBufferDetailed, isTempSessionPath, listSessionArchives, scanJsonLines } from './lib/session-archive.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
export const DEFAULT_ROOT = resolve(HERE, '..')
export const INVENTORY_SCHEMA = 'omd.phase3.usage-inventory.v1'
export const STATE_SCHEMA = 'omd.phase3.usage-inventory.state.v1'
export const WINDOW_DAYS = 28
export const DAY_MS = 24 * 60 * 60 * 1000

export function defaultStatePath(root = DEFAULT_ROOT) { return join(root, '.omd', 'phase3', 'usage-inventory', 'state.json') }
export function defaultSessionsRoot() { return process.env.DSH_SESSIONS_DIR || join(process.env.USERPROFILE || process.env.HOME || '.', '.dsh', 'sessions') }

function parseArgs(argv) {
  const out = { init: false, includeTemp: false, json: true, sessions: null, assets: null, state: null, out: null, at: null, since: null, until: null }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--init') out.init = true
    else if (a === '--include-temp') out.includeTemp = true
    else if (a === '--help' || a === '-h') out.help = true
    else if (a === '--sessions' || a === '--assets' || a === '--state' || a === '--out' || a === '--at' || a === '--since' || a === '--until') {
      if (i + 1 >= argv.length) throw new Error('missing value for ' + a)
      out[a.slice(2)] = argv[++i]
    } else throw new Error('unknown argument: ' + a)
  }
  return out
}

function isoOrThrow(s, label) {
  const t = Date.parse(s)
  if (!Number.isFinite(t)) throw new Error(label + ' is not a valid ISO timestamp: ' + s)
  return new Date(t)
}

export function initOrReadState(stateFile, { at = new Date(), allowInit = false } = {}) {
  if (existsSync(stateFile)) {
    const st = JSON.parse(readFileSync(stateFile, 'utf8'))
    if (st?.schema !== STATE_SCHEMA) throw new Error('unsupported usage-inventory state schema: ' + st?.schema)
    if (!Number.isFinite(Date.parse(st.startedAt)) || !Number.isFinite(Date.parse(st.dueAt))) throw new Error('usage-inventory state has invalid timestamps')
    return st
  }
  if (!allowInit) throw new Error('usage-inventory not initialized: run with --init to start the 28-day observation window')
  const started = new Date(at.getTime())
  const due = new Date(started.getTime() + WINDOW_DAYS * DAY_MS)
  const st = {
    schema: STATE_SCHEMA, startedAt: started.toISOString(), dueAt: due.toISOString(), windowDays: WINDOW_DAYS,
    observation: 'read-only aggregate counts from local DSH v4 session archives; no content export, no network',
    excludesTempSessionsByDefault: true,
  }
  mkdirSync(dirname(stateFile), { recursive: true })
  writeFileSync(stateFile, JSON.stringify(st, null, 2) + '\n', 'utf8')
  return st
}

/** Load canonical catalog names from assets (read-only) for zero-initialized per-name counters. */
export async function loadCatalogNames(assetsRoot) {
  const a = await loadAssets({ assetsRoot, language: 'zh' })
  if (a.errors?.length) throw new Error('asset catalog load failed: ' + a.errors.join('; '))
  return { skills: a.skills.map(s => s.name).sort(), roles: a.roles.map(r => r.name).sort() }
}

const asObject = (a) => { if (a && typeof a === 'object' && !Array.isArray(a)) return a; if (typeof a === 'string') { try { const p = JSON.parse(a); return p && typeof p === 'object' && !Array.isArray(p) ? p : null } catch { return null } } return null }

/**
 * Aggregate only calls whose record time falls in [since, until]. The callback-free return contains counts only.
 * @returns counts by tool/outer/inner/skill/role and source accounting (no file paths or session ids).
 */
export function aggregateUsage({ sessionsRoot, since, until, skills = [], roles = [], includeTemp = false }) {
  const sinceMs = since.getTime(), untilMs = until.getTime()
  if (!Number.isFinite(sinceMs) || !Number.isFinite(untilMs) || untilMs < sinceMs) throw new Error('invalid aggregation window')
  const skillSet = new Set(skills), roleSet = new Set(roles)
  const skillCounts = Object.fromEntries([...skillSet].sort().map(n => [n, 0]))
  const roleCounts = Object.fromEntries([...roleSet].sort().map(n => [n, 0]))
  const stats = {
    filesConsidered: 0, filesScanned: 0, filesSkippedTemp: 0, filesUnreadable: 0, filesTornTail: 0, linesParsed: 0, linesInvalid: 0, linesOutsideWindow: 0,
    outerToolCalls: 0, ptcCompletedCalls: 0, skillCalls: 0, roleCalls: 0, nonCatalogSkillCalls: 0, unsetRoleCalls: 0, nonCatalogRoleCalls: 0,
  }
  const archives = listSessionArchives(sessionsRoot)
  stats.filesConsidered = archives.length
  for (const a of archives) {
    if (!includeTemp && isTempSessionPath(a.path)) { stats.filesSkippedTemp++; continue }
    let raw
    try {
      const d = decodeSessionBufferDetailed(readFileSync(a.path), { zstd: a.path.endsWith('.zstd') })
      raw = d.text
      if (d.tornStart !== undefined) stats.filesTornTail++
    } catch { stats.filesUnreadable++; continue }
    stats.filesScanned++
    const lineStats = scanJsonLines(raw, (r) => {
      const t = Number(r?.time)
      if (!Number.isFinite(t) || t < sinceMs || t > untilMs) { stats.linesOutsideWindow++; return }
      if (r.type === 'tool/call') {
        stats.outerToolCalls++
        const d = r.data || {}
        if (d.name === 'skill') {
          const args = asObject(d.arguments)
          const nm = args?.name ?? args?.skill
          if (typeof nm === 'string' && nm) { stats.skillCalls++; if (skillSet.has(nm)) skillCounts[nm] = (skillCounts[nm] || 0) + 1; else stats.nonCatalogSkillCalls++ }
        } else if (d.name === 'omd_delegate') {
          const args = asObject(d.arguments)
          const role = args?.role
          if (typeof role === 'string' && role) { stats.roleCalls++; if (roleSet.has(role)) roleCounts[role] = (roleCounts[role] || 0) + 1; else stats.nonCatalogRoleCalls++ } else stats.unsetRoleCalls++
        }
      } else if (r.type === 'tool/ptc-dispatch') {
        stats.ptcCompletedCalls++
        const d = r.data || {}
        if (d.name === 'skill') {
          const args = asObject(d.arguments)
          const nm = args?.name ?? args?.skill
          if (typeof nm === 'string' && nm) { stats.skillCalls++; if (skillSet.has(nm)) skillCounts[nm] = (skillCounts[nm] || 0) + 1; else stats.nonCatalogSkillCalls++ }
        } else if (d.name === 'omd_delegate') {
          const args = asObject(d.arguments)
          const role = args?.role
          if (typeof role === 'string' && role) { stats.roleCalls++; if (roleSet.has(role)) roleCounts[role] = (roleCounts[role] || 0) + 1; else stats.nonCatalogRoleCalls++ } else stats.unsetRoleCalls++
        }
      }
    })
    stats.linesParsed += lineStats.parsed
    stats.linesInvalid += lineStats.invalid
  }
  return {
    stats,
    skills: { catalogCount: skillSet.size, calls: stats.skillCalls, byName: skillCounts },
    roles: { catalogCount: roleSet.size, calls: stats.roleCalls, byName: roleCounts, unsetRoleCalls: stats.unsetRoleCalls, nonCatalogRoleCalls: stats.nonCatalogRoleCalls },
  }
}

export async function buildInventory({ sessionsRoot, assetsRoot, startedAt, dueAt, now = new Date(), includeTemp = false, windowDays = WINDOW_DAYS }) {
  const names = await loadCatalogNames(assetsRoot)
  const since = new Date(startedAt), due = new Date(dueAt)
  const until = new Date(Math.min(now.getTime(), due.getTime()))
  const a = aggregateUsage({ sessionsRoot, since, until, skills: names.skills, roles: names.roles, includeTemp })
  const ready = now.getTime() >= due.getTime()
  return {
    schema: INVENTORY_SCHEMA,
    generatedAt: now.toISOString(),
    observation: { startedAt: since.toISOString(), dueAt: due.toISOString(), windowDays, windowSince: since.toISOString(), windowUntil: until.toISOString(), ready, elapsedDays: Math.round(((now.getTime() - since.getTime()) / DAY_MS) * 100) / 100, includeTemp },
    source: { kind: 'dsh-local-sessions-v4', readOnly: true, network: false, contentIncluded: false, excludesTempSessions: !includeTemp },
    stats: a.stats,
    skills: a.skills,
    roles: a.roles,
    limits: [
      '计数口径：tool/call 外显调用 + tool/ptc-dispatch 完成的 PTC 内层调用；失败调用也计入尝试；不重复计 tool/ptc-dispatch-start。',
      '技能只统计通过 skill 工具的加载（按参数 name），不统计用户斜杠命令或纯系统目录曝光。',
      '角色只统计 omd_delegate 的 role 参数（精确匹配 omd-agent-* 角色卡）；未填 role 单列 unsetRoleCalls，不计入 33 角色。',
      '默认排除路径含 AppData/Local/Temp 或 /tmp/ 的合成测试会话；无法识别所有自动化/开发语料。',
      '观测窗固定 28 天；首次 --init 后不可由本脚本重置，避免事后挪动起算点。',
      '仅本机、只读、聚合计数；不读取/输出会话正文，不联网、不上传。',
    ],
  }
}

export function printHelp() { return ['phase3-usage-inventory.mjs — ≥4 周本地只读脱敏用量盘点', '', 'Usage: node scripts/phase3-usage-inventory.mjs --init [--out file] [--state file] [--sessions dir] [--assets dir] [--at iso]', '       node scripts/phase3-usage-inventory.mjs [--out file] [--state file] ...', '       node scripts/phase3-usage-inventory.mjs --since iso [--until iso] (ad-hoc baseline; no state)', '', 'Default state: <repo>/.omd/phase3/usage-inventory/state.json (gitignored).', 'Default corpus: %USERPROFILE%/.dsh/sessions (override via DSH_SESSIONS_DIR or --sessions).'].join('\n') }

export async function main(argv = process.argv.slice(2), io = process.stderr) {
  const a = parseArgs(argv)
  if (a.help) { process.stdout.write(printHelp() + '\n'); return 0 }
  if (a.until && !a.since) throw new Error('--until requires --since')
  if (a.init && a.since) throw new Error('--init cannot be combined with --since')
  const now = a.at ? isoOrThrow(a.at, '--at') : new Date()
  const sessionsRoot = a.sessions || defaultSessionsRoot()
  const assetsRoot = a.assets || join(DEFAULT_ROOT, 'assets')
  let report
  if (a.since) {
    const since = isoOrThrow(a.since, '--since')
    const until = a.until ? isoOrThrow(a.until, '--until') : now
    const names = await loadCatalogNames(assetsRoot)
    const r = aggregateUsage({ sessionsRoot, since, until, skills: names.skills, roles: names.roles, includeTemp: a.includeTemp })
    report = { schema: INVENTORY_SCHEMA, generatedAt: now.toISOString(), mode: 'ad-hoc-baseline', observation: { startedAt: since.toISOString(), dueAt: null, windowDays: null, windowSince: since.toISOString(), windowUntil: until.toISOString(), ready: null, includeTemp: a.includeTemp }, source: { kind: 'dsh-local-sessions-v4', readOnly: true, network: false, contentIncluded: false, excludesTempSessions: !a.includeTemp }, stats: r.stats, skills: r.skills, roles: r.roles }
  } else {
    const stateFile = a.state || defaultStatePath()
    const st = initOrReadState(stateFile, { at: now, allowInit: a.init })
    report = await buildInventory({ sessionsRoot, assetsRoot, startedAt: st.startedAt, dueAt: st.dueAt, now, includeTemp: a.includeTemp })
  }
  const text = JSON.stringify(report, null, 2) + '\n'
  if (a.out) { mkdirSync(dirname(resolve(a.out)), { recursive: true }); writeFileSync(a.out, text, 'utf8') }
  else process.stdout.write(text)
  return 0
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
if (invokedDirectly) {
  main().catch((e) => { process.stderr.write('phase3-usage-inventory: ' + (e?.message ?? e) + '\n'); process.exitCode = 1 })
}
