// lib/state/lib/prd-evidence.mjs
// ADR-0006 r5：Evidence Contract Layer 1 的纯函数与 Git 观测 helper。
// 这里不注册工具、不调用模型；Git 只用固定 argv 的 execFile（可注入 fake）。
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, realpath } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { omdPaths } from './paths.mjs'

export const OBSERVATION_SCHEMA = 'omd.observation.v1'
export const GATE_REPORT_SCHEMA = 'omd.gate-report.v1'
const SHA256_RE = /^sha256:[0-9a-f]{64}$/
const HEAD_RE = /^[0-9a-f]{40}$/

export const F_CODES = new Set([
  'CRITERIA_REVISION_MISMATCH', 'CRITERIA_UNBOUND', 'OBSERVATION_REVISION_MISMATCH',
  'OBSERVATION_REVISION_STALE', 'LEDGER_ORPHAN', 'LEDGER_CHAIN_BROKEN',
  'LEDGER_FINAL_TEXT_MISMATCH', 'LEDGER_MISSING_FIELD', 'LEDGER_MALFORMED',
  'WORKTREE_DIRTY', 'BRANCH_MISMATCH', 'GIT_HEAD_CHANGED',
  'CHECK_NOT_BOUND', 'CHECK_NOT_TRUSTED', 'CHECK_EXIT_MISMATCH', 'CHECK_STALE',
  'ARTIFACT_MISMATCH', 'STORY_NOT_PASSED',
])
export const B_CODES = new Set([
  'BLOCKED_GIT_UNAVAILABLE', 'BLOCKED_NO_HEAD', 'BLOCKED_DETACHED_HEAD',
  'BLOCKED_OBSERVATION_MISSING', 'BLOCKED_OBSERVATION_INVALID', 'BLOCKED_OBSERVATION_REASON',
  'BLOCKED_CHECK_UNSPECIFIED', 'BLOCKED_CONFIG_INVALID', 'BLOCKED_LEGACY_UNVERIFIED',
  'BLOCKED_SEMANTIC_GAP', 'BLOCKED_UNSTABLE', 'BLOCKED_MANUAL_REVIEW',
  'BLOCKED_INJECTION', 'BLOCKED_ARCHITECT_VERIFY',
])

export function sha256Hex(text) {
  return createHash('sha256').update(String(text), 'utf8').digest('hex')
}

/** Observation v1 的确定性路径：文件名是 storyId 的 sha256（规避 Windows 保留名/大小写碰撞）。 */
export function observationPath({ cwd, stateDir = '.omd', topic, storyId }) {
  const prdDir = omdPaths({ cwd, stateDir, sessionId: '_' }).prdDir
  return `${prdDir}/observations/${topic}/${sha256Hex(storyId)}.json`
}

export function criteriaRevisionOf(story) {
  if (Number.isInteger(story?.criteriaRevision) && story.criteriaRevision > 0) return story.criteriaRevision
  const revs = (story?.acceptanceCriteria ?? []).map(c => Number.isInteger(c?.revision) && c.revision > 0 ? c.revision : 1)
  return Math.max(1, ...revs)
}

export function violation(code, storyId = null, extra = {}) {
  return { code, storyId: storyId ?? null, criterionId: extra.criterionId ?? null, field: extra.field ?? null, expected: extra.expected ?? null, actual: extra.actual ?? null }
}

/** 快照身份 = {gitHead, branch, criteriaRevision, criterionIds}（criterionIds 以排序规范化后比较）。 */
export function snapshotIdentity(v) {
  const ids = Array.isArray(v?.criterionIds) ? v.criterionIds.filter(x => typeof x === 'string').slice().sort() : []
  return { gitHead: v?.gitHead ?? null, branch: v?.branch ?? null, criteriaRevision: v?.criteriaRevision ?? null, criterionIds: ids }
}

export function sameSnapshotIdentity(a, b) {
  const x = snapshotIdentity(a); const y = snapshotIdentity(b)
  return x.gitHead === y.gitHead && x.branch === y.branch && x.criteriaRevision === y.criteriaRevision
    && x.criterionIds.length === y.criterionIds.length && x.criterionIds.every((id, i) => id === y.criterionIds[i])
}

/** 规范化相对 ignore 路径；非法返回 null。只接受字面相对路径（无 glob/绝对/..）。 */
export function normalizeIgnorePath(raw) {
  if (typeof raw !== 'string') return null
  const p = raw.trim().replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, '')
  if (!p || p === '.' || p === '..' || p.startsWith('/') || isAbsolute(raw) || /^[A-Za-z]:/.test(raw) || p.includes('\0')) return null
  if (/[*?]/.test(p) || p.split('/').includes('..')) return null
  return p
}

/** strict PRD 的模式开关（evidenceContract 存在但非法 → invalid，不静默 fallback）。 */
export function parseEvidenceContract(prd) {
  if (!prd || typeof prd !== 'object') return { mode: 'invalid', reason: 'prd' }
  if (!Object.prototype.hasOwnProperty.call(prd, 'evidenceContract')) return { mode: 'legacy' }
  const ec = prd.evidenceContract
  if (!ec || typeof ec !== 'object' || Array.isArray(ec)) return { mode: 'invalid', reason: 'evidenceContract' }
  if (ec.version !== 1) return { mode: 'invalid', reason: 'version' }
  if (typeof ec.expectedBranch !== 'string' || ec.expectedBranch.trim() === '' || /[\r\n]/.test(ec.expectedBranch)) return { mode: 'invalid', reason: 'expectedBranch' }
  const ignorePaths = []
  if (ec.ignorePaths !== undefined) {
    if (!Array.isArray(ec.ignorePaths)) return { mode: 'invalid', reason: 'ignorePaths' }
    for (const raw of ec.ignorePaths) {
      const n = normalizeIgnorePath(raw)
      if (n === null) return { mode: 'invalid', reason: 'ignorePaths' }
      ignorePaths.push(n)
    }
  }
  return { mode: 'strict', expectedBranch: ec.expectedBranch, ignorePaths }
}

export function effectiveIgnorePaths(contract, stateDir) {
  const list = [normalizeIgnorePath(stateDir)].filter(Boolean)
  for (const p of contract?.ignorePaths ?? []) list.push(p)
  return [...new Set(list)]
}

function isIgnoredPath(path, ignorePaths) {
  const p = String(path).replaceAll('\\', '/').replace(/^\.\//, '')
  return ignorePaths.some(ig => p === ig || p.startsWith(ig + '/'))
}

/** 解析 `git status --porcelain=v1 -z --untracked-files=all` 的 NUL 记录；保留 XY 状态（C1）。 */
export function parsePorcelainZ(text) {
  const parts = String(text).split('\0')
  const out = []
  for (let i = 0; i < parts.length; i++) {
    const rec = parts[i]
    if (rec.length < 4) continue
    const xy = rec.slice(0, 2); const path = rec.slice(3)
    out.push({ xy, path })
    if (/[RC]/.test(xy) && i + 1 < parts.length) { out.push({ xy, path: parts[i + 1] }); i++ }
  }
  return out
}

function normalizeExecResult(r) {
  if (r === null || r === undefined) return { ok: false, stdout: '', stderr: '' }
  if (typeof r === 'string') return { ok: true, stdout: r, stderr: '' }
  return { ok: r.ok !== false, stdout: String(r.stdout ?? ''), stderr: String(r.stderr ?? '') }
}

function defaultExecGit(cwd) {
  return (args) => new Promise((resolvePromise) => {
    execFile('git', ['-C', cwd, ...args], {
      cwd, timeout: 5000, maxBuffer: 1024 * 1024, windowsHide: true,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', LC_ALL: 'C', LANG: 'C' },
    }, (err, stdout, stderr) => resolvePromise({ ok: !err, stdout: String(stdout ?? ''), stderr: String(stderr ?? ''), code: err?.code ?? null }))
  })
}

/** 固定 argv 的只读 Git 快照：HEAD、短 branch、按 ignore 过滤后的 dirty；可注入 execGit。 */
export async function collectGitSnapshot(cwd, { ignorePaths = [], execGit } = {}) {
  const runRaw = execGit ?? defaultExecGit(cwd)
  const run = async (args) => { try { return normalizeExecResult(await runRaw(args)) } catch { return { ok: false, stdout: '', stderr: '' } } }
  const top = await run(['rev-parse', '--show-toplevel'])
  if (!top.ok || !top.stdout.trim()) return { ok: false, code: 'GIT_UNAVAILABLE' }
  const root = top.stdout.trim().split(/\r?\n/)[0]
  const head = await run(['rev-parse', '--verify', 'HEAD'])
  if (!head.ok || !head.stdout.trim()) return { ok: false, code: 'NO_HEAD' }
  const headHex = head.stdout.trim()
  if (!HEAD_RE.test(headHex)) return { ok: false, code: 'GIT_UNAVAILABLE' }
  const br = await run(['symbolic-ref', '--quiet', '--short', 'HEAD'])
  if (!br.ok || !br.stdout.trim()) return { ok: false, code: 'DETACHED_HEAD' }
  const branch = br.stdout.trim()
  const st = await run(['status', '--porcelain=v1', '-z', '--untracked-files=all'])
  if (!st.ok) return { ok: false, code: 'GIT_UNAVAILABLE' }
  // C1：只有 ??（untracked）条目可被 ignorePaths 过滤；tracked（M/A/D/R 等）一律计入 dirty。
  const entries = parsePorcelainZ(st.stdout)
  const dirtyPaths = entries.filter(e => !(e.xy === '??' && isIgnoredPath(e.path, ignorePaths))).map(e => e.path)
  return { ok: true, root, head: headHex, branch, dirty: dirtyPaths.length > 0, dirtyPaths }
}

export function snapshotErrorCode(code) {
  if (code === 'NO_HEAD') return 'BLOCKED_NO_HEAD'
  if (code === 'DETACHED_HEAD') return 'BLOCKED_DETACHED_HEAD'
  return 'BLOCKED_GIT_UNAVAILABLE'
}

function isSafeRelativeTarget(t) {
  if (typeof t !== 'string' || t.trim() === '' || t.includes('\0') || t.includes('\n')) return false
  if (isAbsolute(t) || /^[A-Za-z]:/.test(t) || t.startsWith('/')) return false
  return !t.split(/[\\/]+/).includes('..')
}

export function checkDefinitionError(c) {
  const ck = c?.check
  if (!ck || typeof ck !== 'object' || Array.isArray(ck)) return 'missing'
  if (ck.kind === 'command') return (typeof ck.target === 'string' && ck.target.trim() && Number.isInteger(ck.expectedExit)) ? null : 'command'
  if (ck.kind === 'file') return (isSafeRelativeTarget(ck.target) && typeof ck.expectedHash === 'string' && SHA256_RE.test(ck.expectedHash)) ? null : 'file'
  if (ck.kind === 'manual') return (typeof ck.target === 'string' && ck.target.trim()) ? null : 'manual'
  return 'kind'
}

/** 读取 repo root 内文件并重算 sha256（realpath 防符号链接逃界）；失败返回 null。 */
export async function hashRepoFile(root, target) {
  try {
    const abs = resolve(root, target)
    const rel = relative(root, abs)
    if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) return null
    const [realRoot, realFile] = await Promise.all([realpath(root), realpath(abs)])
    const r = relative(realRoot, realFile)
    if (r === '..' || r.startsWith('..' + sep) || isAbsolute(r)) return null
    const bytes = await readFile(realFile)
    return 'sha256:' + createHash('sha256').update(bytes).digest('hex')
  } catch { return null }
}

/** 轻量 Observation v1 信封/类型检查；返回 'ok' | 'revision' | 'invalid'。 */
export function checkObservationEnvelope(obs, { topic, storyId, criteriaRevision }) {
  if (!obs || typeof obs !== 'object' || Array.isArray(obs)) return 'invalid'
  if (obs.schemaVersion !== OBSERVATION_SCHEMA || obs.topic !== topic || obs.storyId !== storyId) return 'invalid'
  if (!Number.isInteger(obs.criteriaRevision)) return 'invalid'
  if (obs.criteriaRevision !== criteriaRevision) return 'revision'
  const w = obs.worktree
  if (!w || typeof w !== 'object' || typeof w.revision !== 'string' || typeof w.branch !== 'string' || typeof w.expectedBranch !== 'string' || typeof w.dirty !== 'boolean') return 'invalid'
  if (!Array.isArray(obs.checks) || !Array.isArray(obs.artifacts)) return 'invalid'
  if (typeof obs.semanticGap !== 'boolean' || typeof obs.unstable !== 'boolean') return 'invalid'
  if (!obs.injection || typeof obs.injection.present !== 'boolean') return 'invalid'
  if (!(obs.blockedReason === null || (typeof obs.blockedReason === 'string' && obs.blockedReason.trim() !== ''))) return 'invalid'
  if (obs.manual !== undefined && (typeof obs.manual !== 'object' || obs.manual === null || typeof obs.manual.reviewed !== 'boolean')) return 'invalid'
  return 'ok'
}

/** strict Observation 的 criterion 判定（不含 envelope / 实际 Git 对账）。 */
export async function evaluateObservationCriteria({ story, obs, snapshotRoot }) {
  const sid = story.id; const vs = []
  const push = (code, extra = {}) => vs.push(violation(code, sid, extra))
  if (typeof obs.blockedReason === 'string' && obs.blockedReason.length > 0) push('BLOCKED_OBSERVATION_REASON')
  if (obs.injection?.present === true) push('BLOCKED_INJECTION')
  if (obs.unstable === true) push('BLOCKED_UNSTABLE')
  if (obs.semanticGap === true) push('BLOCKED_SEMANTIC_GAP')
  const manualRequired = (story.acceptanceCriteria ?? []).some(c => c?.check?.kind === 'manual')
  if (manualRequired && obs.manual?.reviewed !== true) push('BLOCKED_MANUAL_REVIEW')
  for (const c of story.acceptanceCriteria ?? []) {
    const ck = c?.check; if (!ck) continue // caller already blocked CHECK_UNSPECIFIED
    if (ck.kind === 'manual') continue
    if (ck.kind === 'command') {
      const cand = (obs.checks ?? []).filter(x => x && x.criterionId === c.id && x.target === ck.target)
      if (cand.length === 0) { push('CHECK_NOT_BOUND', { criterionId: c.id }); continue }
      const trusted = cand.filter(x => x.ranBy === 'verifier' && x.verifierFreshContext === true)
      if (trusted.length === 0) { push('CHECK_NOT_TRUSTED', { criterionId: c.id }); continue }
      const good = trusted.filter(x => x.exitCode === ck.expectedExit && x.observedRevision === obs.worktree.revision)
      if (good.length === 0) {
        if (!trusted.some(x => x.exitCode === ck.expectedExit)) push('CHECK_EXIT_MISMATCH', { criterionId: c.id })
        if (!trusted.some(x => x.observedRevision === obs.worktree.revision)) push('CHECK_STALE', { criterionId: c.id })
        if (!vs.some(v => v.criterionId === c.id && (v.code === 'CHECK_EXIT_MISMATCH' || v.code === 'CHECK_STALE'))) push('CHECK_EXIT_MISMATCH', { criterionId: c.id })
      }
    } else if (ck.kind === 'file') {
      const cand = (obs.artifacts ?? []).filter(x => x && x.criterionId === c.id && x.target === ck.target)
      if (cand.length === 0) { push('CHECK_NOT_BOUND', { criterionId: c.id }); continue }
      if (!cand.some(x => x.observedRevision === obs.worktree.revision)) push('CHECK_STALE', { criterionId: c.id })
      const actual = await hashRepoFile(snapshotRoot, ck.target)
      if (actual === null || actual !== ck.expectedHash) push('ARTIFACT_MISMATCH', { criterionId: c.id, expected: ck.expectedHash, actual })
    }
  }
  return vs
}

export function verdictFromViolations(vs) {
  if (vs.some(v => F_CODES.has(v.code))) return 'fail'
  if (vs.length > 0) return 'blocked'
  return 'pass'
}

/** r5 D3：按 criterion 的 amendment 数组顺序重放；无 amendment 的 c 不重放。strict 额外查 reason/evidence。 */
export function validatePrdLedger(prd, { strict = false } = {}) {
  const vs = []
  const push = (code, storyId = null, criterionId = null, field = null) => vs.push(violation(code, storyId, { criterionId, field }))
  if (!prd || typeof prd !== 'object' || !Array.isArray(prd.stories)) { push('LEDGER_MALFORMED', null, null, 'stories'); return { ok: false, violations: vs } }
  for (const story of prd.stories) {
    const sid = typeof story?.id === 'string' ? story.id : null
    if (!story || typeof story !== 'object' || sid === null) { push('LEDGER_MALFORMED', sid, null, 'story'); continue }
    const ac = story.acceptanceCriteria
    if (!Array.isArray(ac)) { push('LEDGER_MALFORMED', sid, null, 'acceptanceCriteria'); continue }
    const byId = new Map()
    for (const c of ac) {
      if (!c || typeof c !== 'object' || typeof c.id !== 'string' || c.id === '' || typeof c.text !== 'string') { push('LEDGER_MALFORMED', sid, typeof c?.id === 'string' ? c.id : null, 'acceptanceCriteria'); continue }
      if (byId.has(c.id)) { push('LEDGER_MALFORMED', sid, c.id, 'acceptanceCriteria'); continue } // 重复 criterion id → MALFORMED
      byId.set(c.id, c)
    }
    const am = story.criterionAmendments
    if (am !== undefined && !Array.isArray(am)) { push('LEDGER_MALFORMED', sid, null, 'criterionAmendments'); continue }
    const arr = Array.isArray(am) ? am : []
    for (const a of arr) {
      if (!a || typeof a !== 'object' || typeof a.criterionId !== 'string') { push('LEDGER_MALFORMED', sid, null, 'criterionAmendments'); continue }
      if (!byId.has(a.criterionId)) push('LEDGER_ORPHAN', sid, a.criterionId, 'criterionAmendments')
    }
    for (const c of byId.values()) {
      const al = arr.filter(a => a && typeof a === 'object' && a.criterionId === c.id)
      if (al.length === 0) continue // 无 amendment：不重放，合法
      if (typeof al[0].originalText !== 'string') { push('LEDGER_MALFORMED', sid, c.id, 'criterionAmendments'); continue }
      let cur = al[0].originalText; let bad = false
      for (const a of al) {
        if (typeof a.originalText !== 'string' || typeof a.newText !== 'string') { push('LEDGER_MALFORMED', sid, c.id, 'criterionAmendments'); bad = true; break }
        if (a.originalText !== cur) push('LEDGER_CHAIN_BROKEN', sid, c.id, 'criterionAmendments')
        cur = a.newText
      }
      if (bad) continue
      if (c.text !== cur) push('LEDGER_FINAL_TEXT_MISMATCH', sid, c.id, 'text')
      if (strict) for (const a of al) {
        if (typeof a.reason !== 'string' || !a.reason.trim() || typeof a.evidence !== 'string' || !a.evidence.trim()) push('LEDGER_MISSING_FIELD', sid, c.id, 'criterionAmendments')
      }
    }
  }
  return { ok: vs.length === 0, violations: vs }
}
