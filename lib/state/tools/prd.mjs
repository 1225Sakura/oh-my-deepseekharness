// mcp-server/tools/prd.mjs
import { readFile, appendFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { atomicWriteJson, readJson } from '../lib/atomic.mjs'
import { omdPaths } from '../lib/paths.mjs'
import { withCrossProcessFileLock } from '../../worktree.js'
import {
  criteriaRevisionOf, validatePrdLedger, parseEvidenceContract, effectiveIgnorePaths,
  observationPath, collectGitSnapshot, snapshotErrorCode, checkDefinitionError,
  checkObservationEnvelope, evaluateObservationCriteria, snapshotIdentity, sameSnapshotIdentity,
  violation, verdictFromViolations,
} from '../lib/prd-evidence.mjs'

const SAFE_TOPIC = /^[A-Za-z0-9_-]+$/

function dedupeViolations(vs) {
  const seen = new Set(); const out = []
  for (const v of vs) { const k = [v.code, v.storyId ?? '', v.criterionId ?? '', v.field ?? ''].join('|'); if (seen.has(k)) continue; seen.add(k); out.push(v) }
  return out
}

function isoDate(now) {
  const v = typeof now === 'function' ? now() : now
  const d = v instanceof Date ? v : new Date(v ?? Date.now())
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString()
}

/** ADR-0006 r5 D5：从存档 PRD + 当前 Git 快照产出 omd.gate-report.v1（不写文件）。 */
export function buildGateReport(prd, { now = () => new Date(), snapshot = null, snapshotCode = null } = {}) {
  const generatedAt = isoDate(now)
  const topic = typeof prd?.topic === 'string' ? prd.topic : ''
  const contract = parseEvidenceContract(prd)
  const storyRows = []; const all = []
  const stories = Array.isArray(prd?.stories) ? prd.stories : []
  const emit = (s, vs) => {
    const deduped = dedupeViolations(vs)
    const row = {
      storyId: s?.id ?? null,
      criteriaRevision: criteriaRevisionOf(s),
      architectVerified: Boolean(s?.architectVerified),
      verdict: verdictFromViolations(deduped),
      violations: deduped,
    }
    storyRows.push(row); all.push(...deduped)
  }
  if (contract.mode !== 'strict') {
    const code = contract.mode === 'legacy' ? 'BLOCKED_LEGACY_UNVERIFIED' : 'BLOCKED_CONFIG_INVALID'
    for (const s of stories) emit(s, [violation(code, s?.id ?? null)])
    if (stories.length === 0) all.push(violation(code, null))
    return { schemaVersion: 'omd.gate-report.v1', topic, generatedAt, verdict: all.length ? 'blocked' : 'pass', stories: storyRows, violations: dedupeViolations(all) }
  }
  const ledger = validatePrdLedger(prd, { strict: true }).violations
  if (stories.length === 0) all.push(violation('BLOCKED_CONFIG_INVALID', null, { field: 'stories' }))
  const storyIds = new Set(stories.map(s => s?.id))
  for (const v of ledger) if (v.storyId === null || !storyIds.has(v.storyId)) all.push(v) // C3：不可归属的 ledger 违规不能丢
  for (const s of stories) {
    const sid = s?.id ?? null
    let vs = ledger.filter(v => v.storyId === sid)
    if (!Array.isArray(s?.acceptanceCriteria) || s.acceptanceCriteria.length === 0) vs.push(violation('CRITERIA_UNBOUND', sid))
    if (s?.passes !== true) vs.push(violation('STORY_NOT_PASSED', sid))
    if (s?.architectVerified !== true) vs.push(violation('BLOCKED_ARCHITECT_VERIFY', sid))
    const v = s?.verification
    if (!v || typeof v !== 'object') {
      vs.push(violation('BLOCKED_ARCHITECT_VERIFY', sid, { field: 'verification' }))
    } else {
      if (v.criteriaRevision !== criteriaRevisionOf(s)) vs.push(violation('CRITERIA_REVISION_MISMATCH', sid, { field: 'criteriaRevision' }))
      const ids = Array.isArray(s.acceptanceCriteria) ? s.acceptanceCriteria.map(c => c?.id) : []
      const vids = Array.isArray(v.criterionIds) ? v.criterionIds : []
      const curSet = new Set(ids)
      if (vids.length !== curSet.size || new Set(vids).size !== vids.length || vids.some(id => !curSet.has(id))) vs.push(violation('CRITERIA_UNBOUND', sid))
      if (s?.architectVerified === true && !sameSnapshotIdentity(s?.architectVerifiedAgainst, snapshotIdentity(v)))
        vs.push(violation('BLOCKED_ARCHITECT_VERIFY', sid, { field: 'architectVerifiedAgainst' }))
      if (snapshotCode) vs.push(violation(snapshotErrorCode(snapshotCode), sid))
      else if (snapshot) {
        if (v.gitHead !== snapshot.head) vs.push(violation('GIT_HEAD_CHANGED', sid))
        if (snapshot.branch !== contract.expectedBranch) vs.push(violation('BRANCH_MISMATCH', sid))
        if (snapshot.dirty) vs.push(violation('WORKTREE_DIRTY', sid))
      } else {
        vs.push(violation('BLOCKED_GIT_UNAVAILABLE', sid))
      }
    }
    emit(s, vs)
  }
  return { schemaVersion: 'omd.gate-report.v1', topic, generatedAt, verdict: verdictFromViolations(all), stories: storyRows, violations: dedupeViolations(all) }
}

export function makePrdTools(env) {
  const now = typeof env?.now === 'function' ? env.now : () => new Date()
  function prdFile(cwd, topic) {
    if (!SAFE_TOPIC.test(topic)) throw new Error(`unsafe topic: ${topic}`)
    return join(omdPaths({ cwd, stateDir: env.stateDir, sessionId: '_' }).prdDir, `${topic}.json`)
  }
  async function load(cwd, topic) {
    const prd = await readJson(prdFile(cwd, topic))
    if (!prd) throw new Error(`PRD not found: ${topic}`)
    return prd
  }
  function findStory(prd, storyId) {
    const s = prd.stories.find(x => x.id === storyId)
    if (!s) throw new Error(`story not found: ${storyId}`)
    return s
  }
  async function audit(cwd, entry) {
    const dir = omdPaths({ cwd, stateDir: env.stateDir, sessionId: '_' }).prdDir
    await appendFile(join(dir, 'reconciliation.jsonl'), JSON.stringify({ at: now(), ...entry }) + '\n', 'utf8')
  }
  async function getSnapshot(cwd, contract) {
    return collectGitSnapshot(cwd, { ignorePaths: effectiveIgnorePaths(contract, env.stateDir ?? '.omd'), execGit: env.execGit })
  }
  /** C4：gateReport 必须重新读取并校验当前 Observation，不能只信 saved verification。 */
  async function observationViolationsForGate(cwd, topic, story, contract, snap) {
    const sid = story?.id; const vs = []
    for (const c of story?.acceptanceCriteria ?? []) if (checkDefinitionError(c)) vs.push(violation('BLOCKED_CHECK_UNSPECIFIED', sid, { criterionId: c?.id }))
    let raw
    try { raw = await readFile(observationPath({ cwd, stateDir: env.stateDir ?? '.omd', topic, storyId: sid }), 'utf8') }
    catch { return [...vs, violation('BLOCKED_OBSERVATION_MISSING', sid)] }
    let obs
    try { obs = JSON.parse(raw) } catch { return [...vs, violation('BLOCKED_OBSERVATION_INVALID', sid)] }
    const st = checkObservationEnvelope(obs, { topic, storyId: sid, criteriaRevision: criteriaRevisionOf(story) })
    if (st === 'invalid') return [...vs, violation('BLOCKED_OBSERVATION_INVALID', sid)]
    if (st === 'revision') return [...vs, violation('OBSERVATION_REVISION_MISMATCH', sid)]
    if (obs.worktree.expectedBranch !== contract.expectedBranch) vs.push(violation('BLOCKED_OBSERVATION_INVALID', sid, { field: 'worktree.expectedBranch' }))
    if (snap?.ok) {
      if (obs.worktree.revision !== snap.head) vs.push(violation('OBSERVATION_REVISION_STALE', sid))
      if (obs.worktree.branch !== snap.branch) vs.push(violation('BRANCH_MISMATCH', sid))
      if (obs.worktree.dirty !== snap.dirty) vs.push(violation('WORKTREE_DIRTY', sid))
      vs.push(...await evaluateObservationCriteria({ story, obs, snapshotRoot: snap.root }))
    }
    return vs
  }
  async function gateReportNow(cwd, prd, topic) {
    const contract = parseEvidenceContract(prd)
    if (contract.mode !== 'strict') return buildGateReport(prd, { now })
    const snap = await getSnapshot(cwd, contract)
    const report = buildGateReport(prd, { now, snapshot: snap.ok ? snap : null, snapshotCode: snap.ok ? null : snap.code })
    const baseViolations = report.violations
    for (let i = 0; i < report.stories.length; i++) {
      const story = prd.stories?.[i]
      if (!story) continue
      const ov = await observationViolationsForGate(cwd, topic, story, contract, snap.ok ? snap : null)
      if (ov.length) {
        report.stories[i].violations = dedupeViolations([...report.stories[i].violations, ...ov])
        report.stories[i].verdict = verdictFromViolations(report.stories[i].violations)
      }
    }
    report.violations = dedupeViolations([...baseViolations, ...report.stories.flatMap(r => r.violations)])
    report.verdict = verdictFromViolations(report.violations)
    return report
  }
  return {
    async check({ cwd, topic, storyId, evidence, criterionIds, criteriaRevision, architectVerify }) {
      if (!evidence || !evidence.trim()) throw new Error('evidence required: 必须附验证命令的原始输出摘要（规格 §3.3 证据契约）')
      return withCrossProcessFileLock(prdFile(cwd, topic) + '.lock', async () => {
        const prd = await load(cwd, topic)
        const s = findStory(prd, storyId)
        const contract = parseEvidenceContract(prd)
        if (contract.mode === 'legacy') {
          if (architectVerify === true) return { ok: false, verdict: 'blocked', violations: [violation('BLOCKED_LEGACY_UNVERIFIED', storyId)] }
          s.passes = true
          s.passedAt = now()
          s.evidence = evidence
          await atomicWriteJson(prdFile(cwd, topic), prd)
          await audit(cwd, { action: 'check', topic, storyId })
          return { ok: true }
        }
        if (contract.mode !== 'strict') return { ok: false, verdict: 'blocked', violations: [violation('BLOCKED_CONFIG_INVALID', storyId)] }

        const ledger = validatePrdLedger(prd, { strict: true }).violations
        if (ledger.length) return { ok: false, verdict: 'fail', violations: ledger }
        if (!Array.isArray(criterionIds) || criterionIds.some(x => typeof x !== 'string') || !Number.isInteger(criteriaRevision))
          return { ok: false, verdict: 'blocked', violations: [violation('BLOCKED_CHECK_UNSPECIFIED', storyId, { field: !Array.isArray(criterionIds) ? 'criterionIds' : 'criteriaRevision' })] }

        const currentRev = criteriaRevisionOf(s)
        const vs = []
        if (criteriaRevision !== currentRev) vs.push(violation('CRITERIA_REVISION_MISMATCH', storyId, { field: 'criteriaRevision', expected: currentRev, actual: criteriaRevision }))
        const ids = s.acceptanceCriteria.map(c => c.id)
        const idSet = new Set(ids)
        if (ids.length === 0 || criterionIds.length === 0 || new Set(criterionIds).size !== criterionIds.length || criterionIds.length !== idSet.size || criterionIds.some(id => !idSet.has(id)))
          vs.push(violation('CRITERIA_UNBOUND', storyId)) // C3：空 criteria / 空 criterionIds 不得空泛 pass
        for (const c of s.acceptanceCriteria) if (checkDefinitionError(c)) {
          vs.push(violation('BLOCKED_CHECK_UNSPECIFIED', storyId, { criterionId: c.id }))
        }
        if (vs.length) return { ok: false, verdict: verdictFromViolations(vs) === 'fail' ? 'fail' : 'blocked', violations: dedupeViolations(vs) }

        let raw
        const obsFile = observationPath({ cwd, stateDir: env.stateDir ?? '.omd', topic, storyId })
        try { raw = await readFile(obsFile, 'utf8') } catch { return { ok: false, verdict: 'blocked', violations: [violation('BLOCKED_OBSERVATION_MISSING', storyId)] } }
        let obs
        try { obs = JSON.parse(raw) } catch { return { ok: false, verdict: 'blocked', violations: [violation('BLOCKED_OBSERVATION_INVALID', storyId)] } }
        const envState = checkObservationEnvelope(obs, { topic, storyId, criteriaRevision: currentRev })
        if (envState === 'invalid') return { ok: false, verdict: 'blocked', violations: [violation('BLOCKED_OBSERVATION_INVALID', storyId)] }
        if (envState === 'revision') return { ok: false, verdict: 'fail', violations: [violation('OBSERVATION_REVISION_MISMATCH', storyId)] }
        if (obs.worktree.expectedBranch !== contract.expectedBranch) return { ok: false, verdict: 'blocked', violations: [violation('BLOCKED_OBSERVATION_INVALID', storyId, { field: 'worktree.expectedBranch' })] }

        const snap = await getSnapshot(cwd, contract)
        if (!snap.ok) return { ok: false, verdict: 'blocked', violations: [violation(snapshotErrorCode(snap.code), storyId)] }
        const actualVs = []
        if (snap.dirty) actualVs.push(violation('WORKTREE_DIRTY', storyId))
        if (snap.branch !== contract.expectedBranch) actualVs.push(violation('BRANCH_MISMATCH', storyId))
        if (obs.worktree.revision !== snap.head) actualVs.push(violation('OBSERVATION_REVISION_STALE', storyId))
        if (obs.worktree.branch !== snap.branch) actualVs.push(violation('BRANCH_MISMATCH', storyId))
        if (obs.worktree.dirty !== snap.dirty) actualVs.push(violation('WORKTREE_DIRTY', storyId))
        const critVs = await evaluateObservationCriteria({ story: s, obs, snapshotRoot: snap.root })
        const allVs = dedupeViolations([...actualVs, ...critVs])
        if (allVs.length) return { ok: false, verdict: verdictFromViolations(allVs), violations: allVs }

        const newVerification = { criteriaRevision, criterionIds: criterionIds.slice(), gitHead: snap.head, branch: snap.branch, worktreeClean: true }
        const newIdentity = snapshotIdentity(newVerification)
        if (!s.verification || !sameSnapshotIdentity(snapshotIdentity(s.verification), newIdentity)) {
          s.architectVerified = false
          delete s.architectVerifiedAgainst
        }
        s.passes = true
        s.passedAt = now()
        s.evidence = evidence
        s.criteriaRevision = criteriaRevision
        s.verification = newVerification
        if (architectVerify === true) {
          if (!prd.stories.every(x => x.passes === true)) return { ok: false, verdict: 'fail', violations: [violation('STORY_NOT_PASSED', storyId)] }
          s.architectVerified = true
          s.architectVerifiedAgainst = newIdentity
        }
        await atomicWriteJson(prdFile(cwd, topic), prd)
        await audit(cwd, { action: 'check', topic, storyId, criteriaRevision, gitHead: snap.head, branch: snap.branch })
        if (architectVerify === true) await audit(cwd, { action: 'verify', topic, storyId, criteriaRevision, gitHead: snap.head, branch: snap.branch })
        return { ok: true, verdict: 'pass' }
      })
    },
    async uncheck({ cwd, topic, storyId, reason }) {
      return withCrossProcessFileLock(prdFile(cwd, topic) + '.lock', async () => {
        const prd = await load(cwd, topic)
        const contract = parseEvidenceContract(prd)
        if (contract.mode === 'strict') {
          const ledger = validatePrdLedger(prd, { strict: true }).violations
          if (ledger.length) throw new Error('fail-closed: ' + ledger.map(v => v.code).join(', '))
        }
        const s = findStory(prd, storyId)
        s.passes = false
        delete s.passedAt
        delete s.evidence
        s.architectVerified = false
        delete s.architectVerifiedAgainst
        delete s.verification
        await atomicWriteJson(prdFile(cwd, topic), prd)
        await audit(cwd, { action: 'uncheck', topic, storyId, reason })
        return { ok: true }
      })
    },
    async amend({ cwd, topic, storyId, criterionId, kind, newText, reason, evidence, authority }) {
      if (!['replaced', 'superseded'].includes(kind)) throw new Error(`unknown amendment kind: ${kind}`)
      return withCrossProcessFileLock(prdFile(cwd, topic) + '.lock', async () => {
        const prd = await load(cwd, topic)
        const contract = parseEvidenceContract(prd)
        if (contract.mode === 'strict') {
          const ledger = validatePrdLedger(prd, { strict: true }).violations
          if (ledger.length) throw new Error('fail-closed: ' + ledger.map(v => v.code).join(', '))
          // C2：先拒绝坏 amendment，绝不能先落盘再让 strict gate 变 fail。
          if (typeof reason !== 'string' || !reason.trim() || typeof evidence !== 'string' || !evidence.trim())
            throw new Error('fail-closed: strict amendment requires non-empty reason and evidence')
        }
        const s = findStory(prd, storyId)
        const c = s.acceptanceCriteria.find(x => x.id === criterionId)
        if (!c) throw new Error(`fail-closed: criterion ${criterionId} not found in story ${storyId}`)
        s.criterionAmendments ??= [] // 刻板审查修复（R3-⑪）：手写 PRD 缺该字段不再 TypeError
        const priorRev = criteriaRevisionOf(s)
        s.criterionAmendments.push({
          kind, criterionId, originalText: c.text, newText, reason, evidence,
          authority: authority ?? 'user',   // 终审修复：ralph skill 契约要求台账含 authority
          at: now(),
        })
        c.text = newText
        c.revision = (c.revision ?? 1) + 1
        prd.revision = (prd.revision ?? 1) + 1
        s.criteriaRevision = priorRev + 1
        if (contract.mode === 'strict') delete c.check
        s.architectVerified = false
        delete s.architectVerifiedAgainst
        delete s.verification
        await atomicWriteJson(prdFile(cwd, topic), prd)
        await audit(cwd, { action: 'amend', topic, storyId, criterionId, kind })
        return { ok: true, newRevision: c.revision }
      })
    },
    async status({ cwd, topic, strict }) {
      const prd = await load(cwd, topic)
      const lines = [`# PRD: ${prd.topic}（revision ${prd.revision}）`, '']
      const warnings = []
      for (const s of prd.stories) {
        lines.push(`- [${s.passes ? 'x' : ' '}] ${s.id} ${s.title}${s.architectVerified ? ' ✅已评审' : ''}`)
        for (const c of s.acceptanceCriteria) lines.push(`  - (${c.id}@r${c.revision ?? 1}) ${c.text}`)
        // 终审修复：台账 fail-closed 校验（warning 级，不硬失败保持兼容）——
        // amendment 引用的 criterionId 在 acceptanceCriteria 中已不存在即为孤儿条目
        const seenAmendOriginals = new Set()
        for (const a of s.criterionAmendments ?? []) {
          const target = s.acceptanceCriteria.find(c => c.id === a.criterionId)
          if (!target)
            warnings.push(`story ${s.id}: amendment 引用的 criterion ${a.criterionId} 已不存在（孤儿台账条目，台账矛盾应 fail-closed 处理）`)
          // 刻板审查修复（R3-⑬）：补两条契约检测——原文仍 active（修订未生效）与同文重复修订
          else if (target.text === a.originalText)
            warnings.push(`story ${s.id}: criterion ${a.criterionId} 的原文在修订后仍 active（台账矛盾）`)
          const dupKey = a.criterionId + '\0' + a.originalText
          if (seenAmendOriginals.has(dupKey))
            warnings.push(`story ${s.id}: criterion ${a.criterionId} 同一原文被修订两次（台账矛盾）`)
          seenAmendOriginals.add(dupKey)
        }
      }
      const out = { markdown: lines.join('\n'), raw: prd, stories: prd.stories, warnings }
      if (strict === true) out.gateReport = await gateReportNow(cwd, prd, topic)
      return out
    },
  }
}

export function registerPrdTools(server, env) {
  const t = makePrdTools(env)
  const base = { cwd: z.string(), topic: z.string() }
  const story = { ...base, storyId: z.string() }
  const jsonOut = (v) => ({ content: [{ type: 'text', text: JSON.stringify(v) }] })
  server.registerTool('prd_check', { description: '勾选 story 完成（必须附 evidence）', inputSchema: { ...story, evidence: z.string(),
    criterionIds: z.array(z.string()).optional().describe('strict: 覆盖的 criterion ids'),
    criteriaRevision: z.number().int().optional().describe('strict: 依据的 criteriaRevision'),
    architectVerify: z.boolean().optional().describe('strict: 流程自签（不防伪造）'),
  } }, async a => jsonOut(await t.check(a)))
  server.registerTool('prd_uncheck', { description: '回退 story 完成状态', inputSchema: { ...story, reason: z.string() } }, async a => jsonOut(await t.uncheck(a)))
  server.registerTool('prd_status', { description: 'PRD 状态 + markdown 人读视图', inputSchema: { ...base, strict: z.boolean().optional() } }, async a => jsonOut(await t.status(a)))
  server.registerTool('prd_amend', { description: '修订验收标准（证据保全式台账；authority 缺省 user）', inputSchema: { ...story, criterionId: z.string(), kind: z.enum(['replaced', 'superseded']), newText: z.string(), reason: z.string(), evidence: z.string(), authority: z.string().optional() } }, async a => jsonOut(await t.amend(a)))
}
