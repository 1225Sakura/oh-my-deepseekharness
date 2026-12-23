// tests/state/prd-evidence.test.js — ADR-0006 r5 Evidence Contract Layer 1 acceptance (S/R).
import { test, expect } from 'vitest'
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { makePrdTools, buildGateReport } from '../../lib/state/tools/prd.mjs'
import { observationPath, validatePrdLedger, collectGitSnapshot, snapshotIdentity, sameSnapshotIdentity, parseEvidenceContract } from '../../lib/state/lib/prd-evidence.mjs'

const checkArgs = (fx, extra = {}) => ({ cwd: fx.cwd, topic: 'demo', storyId: 'S1', evidence: 'verifier raw output: passed', criterionIds: ['C1'], criteriaRevision: 1, ...extra })
const codes = (r) => (r.violations ?? []).map(v => v.code)

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

async function initRepo(prefix = 'omd-evc-') {
  const cwd = await mkdtemp(join(tmpdir(), prefix))
  git(cwd, 'init', '-q')
  git(cwd, 'config', 'user.email', 'omd-test@example.net')
  git(cwd, 'config', 'user.name', 'OMD Test')
  await writeFile(join(cwd, 'README.md'), 'seed\n')
  git(cwd, 'add', '-A'); git(cwd, 'commit', '-qm', 'seed')
  return { cwd, head: git(cwd, 'rev-parse', 'HEAD'), branch: git(cwd, 'symbolic-ref', '--short', 'HEAD') }
}

function commandCrit(over = {}) {
  return { id: 'C1', text: 'npm test 全绿', revision: 1, check: { kind: 'command', target: 'npm test', expectedExit: 0 }, ...over }
}

function makePrd(branch, { criteria = [commandCrit()], story = {}, top = {} } = {}) {
  return { topic: 'demo', revision: 1, evidenceContract: { version: 1, expectedBranch: branch },
    stories: [{ id: 'S1', title: 'T', passes: false, architectVerified: false, criteriaRevision: 1, acceptanceCriteria: criteria, criterionAmendments: [], ...story }], ...top }
}

function makeObs(head, branch, { criteria = [commandCrit()], criteriaRevision = 1, ...extra } = {}) {
  const checks = criteria.filter(c => c?.check?.kind === 'command').map(c => ({ criterionId: c.id, target: c.check.target, ranBy: 'verifier', verifierFreshContext: true, exitCode: c.check.expectedExit, observedRevision: head }))
  return { schemaVersion: 'omd.observation.v1', topic: 'demo', storyId: 'S1', criteriaRevision,
    worktree: { revision: head, branch, expectedBranch: branch, dirty: false }, checks, artifacts: [],
    manual: { required: false, reviewed: false }, semanticGap: false, injection: { present: false, behavior: 'none' }, unstable: false, blockedReason: null, ...extra }
}

async function writePrdFx(fx, prd) {
  await mkdir(join(fx.cwd, '.omd', 'prd'), { recursive: true })
  await writeFile(join(fx.cwd, '.omd', 'prd', 'demo.json'), JSON.stringify(prd, null, 2))
}
async function writeObsFx(fx, obs) {
  const p = observationPath({ cwd: fx.cwd, stateDir: '.omd', topic: 'demo', storyId: obs.storyId ?? 'S1' })
  await mkdir(dirname(p), { recursive: true }); await writeFile(p, JSON.stringify(obs, null, 2))
}

async function setupStrict(opts = {}) {
  const repo = await initRepo(opts.prefix)
  const criteria = opts.criteria ?? [commandCrit()]
  const prd = opts.prd ?? makePrd(repo.branch, { criteria, ...(opts.prdOpts ?? {}) })
  const obs = opts.obs ?? makeObs(repo.head, repo.branch, { criteria, criteriaRevision: opts.storyCriteriaRevision ?? 1 })
  await writePrdFx(repo, prd); await writeObsFx({ ...repo }, obs)
  const t = makePrdTools({ stateDir: '.omd', ...(opts.now ? { now: opts.now } : {}) })
  return { ...repo, t, prd, obs }
}

// ---------- S1 / S2: full strict flow, gateReport blocked until signature ----------
test('S1/S2 strict check pass → gateReport blocked → architectVerify:true → gateReport pass', async () => {
  const fx = await setupStrict()
  const r = await fx.t.check(checkArgs(fx))
  expect(r).toEqual({ ok: true, verdict: 'pass' })
  let st = await fx.t.status({ cwd: fx.cwd, topic: 'demo', strict: true })
  expect(st.gateReport.schemaVersion).toBe('omd.gate-report.v1')
  expect(st.gateReport.verdict).toBe('blocked')
  expect(codes(st.gateReport.stories[0])).toContain('BLOCKED_ARCHITECT_VERIFY')
  let s = st.stories[0]
  expect(s.verification).toMatchObject({ criteriaRevision: 1, criterionIds: ['C1'], gitHead: fx.head, branch: fx.branch, worktreeClean: true })
  expect(s.passedAt).toBeTruthy()
  const r2 = await fx.t.check(checkArgs(fx, { architectVerify: true }))
  expect(r2).toEqual({ ok: true, verdict: 'pass' })
  st = await fx.t.status({ cwd: fx.cwd, topic: 'demo', strict: true })
  expect(st.gateReport.verdict).toBe('pass')
  expect(st.stories[0].architectVerified).toBe(true)
  expect(st.stories[0].architectVerifiedAgainst).toMatchObject({ gitHead: fx.head, branch: fx.branch, criteriaRevision: 1, criterionIds: ['C1'] })
  expect(st.gateReport.violations).toEqual([])
})

test('S3–S5 criteriaRevision mismatch / criterionIds coverage failures', async () => {
  let repo = await initRepo(); let t = makePrdTools({ stateDir: '.omd' })
  await writePrdFx(repo, makePrd(repo.branch, { story: { criteriaRevision: 2 } }))
  await writeObsFx(repo, makeObs(repo.head, repo.branch, { criteriaRevision: 2 }))
  let r = await t.check({ cwd: repo.cwd, topic: 'demo', storyId: 'S1', evidence: 'e', criterionIds: ['C1'], criteriaRevision: 1 })
  expect(r.verdict).toBe('fail'); expect(codes(r)).toContain('CRITERIA_REVISION_MISMATCH')
  expect((await t.status({ cwd: repo.cwd, topic: 'demo' })).stories[0].passes).toBe(false)
  const criteria2 = [commandCrit(), commandCrit({ id: 'C2', text: 'lint', check: { kind: 'command', target: 'npm run lint', expectedExit: 0 } })]
  repo = await initRepo(); t = makePrdTools({ stateDir: '.omd' })
  await writePrdFx(repo, makePrd(repo.branch, { criteria: criteria2 }))
  await writeObsFx(repo, makeObs(repo.head, repo.branch, { criteria: criteria2 }))
  r = await t.check({ cwd: repo.cwd, topic: 'demo', storyId: 'S1', evidence: 'e', criterionIds: ['C1'], criteriaRevision: 1 })
  expect(r.verdict).toBe('fail'); expect(codes(r)).toContain('CRITERIA_UNBOUND')
  r = await t.check({ cwd: repo.cwd, topic: 'demo', storyId: 'S1', evidence: 'e', criterionIds: ['C1', 'C1', 'C2'], criteriaRevision: 1 })
  expect(codes(r)).toContain('CRITERIA_UNBOUND')
})

test('S6/S23 actual dirty and Observation lying about clean/branch are rejected', async () => {
  const fx = await setupStrict()
  await writeFile(join(fx.cwd, 'untracked.txt'), 'dirty\n')
  let r = await fx.t.check(checkArgs(fx))
  expect(r.verdict).toBe('fail'); expect(codes(r)).toContain('WORKTREE_DIRTY')
  const fx2 = await setupStrict()
  let o = structuredClone(fx2.obs); o.worktree.dirty = true
  await writeObsFx(fx2, o)
  r = await fx2.t.check(checkArgs(fx2))
  expect(codes(r)).toContain('WORKTREE_DIRTY')
})

test('S7 branch short-name comparison (feature/x) rejects mismatch and accepts expected', async () => {
  const fx = await setupStrict()
  git(fx.cwd, 'switch', '-c', 'feature/x')
  let r = await fx.t.check(checkArgs(fx))
  expect(r.verdict).toBe('fail'); expect(codes(r)).toContain('BRANCH_MISMATCH')
  const prd = JSON.parse(await readFile(join(fx.cwd, '.omd', 'prd', 'demo.json'), 'utf8'))
  prd.evidenceContract.expectedBranch = 'feature/x'
  await writePrdFx(fx, prd)
  const obs = JSON.parse(JSON.stringify(fx.obs)); obs.worktree.branch = 'feature/x'; obs.worktree.expectedBranch = 'feature/x'
  await writeObsFx(fx, obs)
  r = await fx.t.check(checkArgs(fx))
  expect(r.verdict).toBe('pass')
})

test('S8–S10 stale revision / untrusted verifier / exit mismatch', async () => {
  const fx = await setupStrict()
  let o = structuredClone(fx.obs); o.worktree.revision = 'a'.repeat(40); await writeObsFx(fx, o)
  let r = await fx.t.check(checkArgs(fx)); expect(codes(r)).toContain('OBSERVATION_REVISION_STALE')
  o = structuredClone(fx.obs); o.checks[0].observedRevision = 'b'.repeat(40); await writeObsFx(fx, o)
  r = await fx.t.check(checkArgs(fx)); expect(codes(r)).toContain('CHECK_STALE')
  o = structuredClone(fx.obs); o.checks[0].ranBy = 'worker'; await writeObsFx(fx, o)
  r = await fx.t.check(checkArgs(fx)); expect(codes(r)).toContain('CHECK_NOT_TRUSTED')
  o = structuredClone(fx.obs); o.checks[0].verifierFreshContext = false; await writeObsFx(fx, o)
  r = await fx.t.check(checkArgs(fx)); expect(codes(r)).toContain('CHECK_NOT_TRUSTED')
  o = structuredClone(fx.obs); o.checks[0].exitCode = 1; await writeObsFx(fx, o)
  r = await fx.t.check(checkArgs(fx)); expect(codes(r)).toContain('CHECK_EXIT_MISMATCH')
})

test('S27 Observation criterionId:null → CHECK_NOT_BOUND (H-12 mapping)', async () => {
  const fx = await setupStrict()
  const o = structuredClone(fx.obs); o.checks[0].criterionId = null; await writeObsFx(fx, o)
  const r = await fx.t.check(checkArgs(fx))
  expect(codes(r)).toContain('CHECK_NOT_BOUND')
})

test('S11/S28a/S28b file check recomputes actual SHA-256 and classifies path errors uniquely', async () => {
  const repo = await initRepo()
  const hash = 'sha256:' + createHash('sha256').update(await readFile(join(repo.cwd, 'README.md'))).digest('hex')
  const fileCrit = [{ ...commandCrit(), check: { kind: 'file', target: 'README.md', expectedHash: hash } }]
  const prd = makePrd(repo.branch, { criteria: fileCrit })
  const obs = makeObs(repo.head, repo.branch, { criteria: fileCrit }); obs.artifacts = [{ criterionId: 'C1', target: 'README.md', exists: true, actualHash: 'sha256:' + 'f'.repeat(64), observedRevision: repo.head }]
  await writePrdFx(repo, prd); await writeObsFx(repo, obs); const t = makePrdTools({ stateDir: '.omd' })
  let r = await t.check({ cwd: repo.cwd, topic: 'demo', storyId: 'S1', evidence: 'e', criterionIds: ['C1'], criteriaRevision: 1 })
  expect(r.verdict).toBe('pass') // actualHash lie does not matter: hash was recomputed
  const badPrd = structuredClone(prd); badPrd.stories[0].acceptanceCriteria[0].check.expectedHash = 'sha256:' + '0'.repeat(64)
  await writePrdFx(repo, badPrd)
  r = await t.check({ cwd: repo.cwd, topic: 'demo', storyId: 'S1', evidence: 'e', criterionIds: ['C1'], criteriaRevision: 1 })
  expect(codes(r)).toContain('ARTIFACT_MISMATCH')
  const absPrd = structuredClone(prd); absPrd.stories[0].acceptanceCriteria[0].check.target = 'C:/Windows/win.ini'
  await writePrdFx(repo, absPrd)
  r = await t.check({ cwd: repo.cwd, topic: 'demo', storyId: 'S1', evidence: 'e', criterionIds: ['C1'], criteriaRevision: 1 })
  expect(codes(r)).toContain('BLOCKED_CHECK_UNSPECIFIED')
  const travPrd = structuredClone(prd); travPrd.stories[0].acceptanceCriteria[0].check.target = '../x.txt'
  await writePrdFx(repo, travPrd)
  r = await t.check({ cwd: repo.cwd, topic: 'demo', storyId: 'S1', evidence: 'e', criterionIds: ['C1'], criteriaRevision: 1 })
  expect(codes(r)).toContain('BLOCKED_CHECK_UNSPECIFIED')
  const missingPrd = structuredClone(prd); missingPrd.stories[0].acceptanceCriteria[0].check.target = 'no-such-file.txt'
  await writePrdFx(repo, missingPrd)
  const mObs = structuredClone(obs); mObs.artifacts[0].target = 'no-such-file.txt'; await writeObsFx(repo, mObs)
  r = await t.check({ cwd: repo.cwd, topic: 'demo', storyId: 'S1', evidence: 'e', criterionIds: ['C1'], criteriaRevision: 1 })
  expect(codes(r)).toContain('ARTIFACT_MISMATCH')
})

test('S12 ledger: sequence replay accepts A→B→A→C and no-amendment; detects orphan/chain/final/missing/duplicate', () => {
  const c = { id: 'C1', text: 'C', revision: 4 }
  const a = (orig, next) => ({ criterionId: 'C1', originalText: orig, newText: next, reason: 'r', evidence: 'e' })
  const p = (amendments, criteria = [c]) => ({ topic: 'demo', stories: [{ id: 'S1', acceptanceCriteria: criteria, criterionAmendments: amendments }] })
  expect(validatePrdLedger(p([a('A','B'), a('B','A'), a('A','C')]), { strict: true }).ok).toBe(true)
  expect(validatePrdLedger(p([], [{ id: 'C1', text: 'C', revision: 1 }]), { strict: true }).ok).toBe(true)
  let vs = validatePrdLedger(p([{ ...a('A','B'), criterionId: 'C99' }]), { strict: true }).violations; expect(vs.map(v => v.code)).toContain('LEDGER_ORPHAN')
  vs = validatePrdLedger(p([a('A','B'), a('X','C')]), { strict: true }).violations; expect(vs.map(v => v.code)).toContain('LEDGER_CHAIN_BROKEN')
  vs = validatePrdLedger(p([a('A','B')]), { strict: true }).violations; expect(vs.map(v => v.code)).toContain('LEDGER_FINAL_TEXT_MISMATCH')
  const miss = p([{ ...a('A','B'), reason: '' }], [{ id: 'C1', text: 'B', revision: 4 }]); expect(validatePrdLedger(miss, { strict: true }).violations.map(v => v.code)).toContain('LEDGER_MISSING_FIELD')
  expect(validatePrdLedger(miss, { strict: false }).ok).toBe(true)
  vs = validatePrdLedger(p([], [{ id: 'C1', text: 'a', revision: 1 }, { id: 'C1', text: 'b', revision: 1 }]), { strict: true }).violations; expect(vs.map(v => v.code)).toContain('LEDGER_MALFORMED')
})

test('S13 architectVerify:true with another story not passed → STORY_NOT_PASSED', async () => {
  const repo = await initRepo(); const t = makePrdTools({ stateDir: '.omd' })
  const prd = makePrd(repo.branch); prd.stories.push({ id: 'S2', title: 'two', passes: false, architectVerified: false, criteriaRevision: 1, acceptanceCriteria: [{ id: 'C2', text: 'lint', revision: 1, check: { kind: 'command', target: 'npm run lint', expectedExit: 0 } }], criterionAmendments: [] })
  await writePrdFx(repo, prd); await writeObsFx(repo, makeObs(repo.head, repo.branch))
  let r = await t.check({ cwd: repo.cwd, topic: 'demo', storyId: 'S1', evidence: 'e', criterionIds: ['C1'], criteriaRevision: 1 }); expect(r.verdict).toBe('pass')
  r = await t.check({ cwd: repo.cwd, topic: 'demo', storyId: 'S1', evidence: 'e', criterionIds: ['C1'], criteriaRevision: 1, architectVerify: true })
  expect(r.verdict).toBe('fail'); expect(codes(r)).toContain('STORY_NOT_PASSED')
  const raw = JSON.parse(await readFile(join(repo.cwd, '.omd', 'prd', 'demo.json'), 'utf8'))
  expect(raw.stories[0].architectVerified).toBe(false)
})

test('S14/S30/S30b uncheck clears signature; HEAD change gate fail; fresh check passes but clears signature; re-sign passes', async () => {
  const fx = await setupStrict()
  await fx.t.check(checkArgs(fx)); await fx.t.check(checkArgs(fx, { architectVerify: true }))
  expect((await fx.t.status({ cwd: fx.cwd, topic: 'demo', strict: true })).gateReport.verdict).toBe('pass')
  await fx.t.uncheck({ cwd: fx.cwd, topic: 'demo', storyId: 'S1', reason: 'reset' })
  let raw = JSON.parse(await readFile(join(fx.cwd, '.omd', 'prd', 'demo.json'), 'utf8'))
  expect(raw.stories[0].architectVerified).toBe(false); expect(raw.stories[0].verification).toBeUndefined()
  await fx.t.check(checkArgs(fx)); await fx.t.check(checkArgs(fx, { architectVerify: true }))
  await writeFile(join(fx.cwd, 'README.md'), 'B\n'); git(fx.cwd, 'add', 'README.md'); git(fx.cwd, 'commit', '-qm', 'B')
  let g = (await fx.t.status({ cwd: fx.cwd, topic: 'demo', strict: true })).gateReport
  expect(g.verdict).toBe('fail'); expect(g.violations.map(v => v.code)).toContain('GIT_HEAD_CHANGED')
  const headB = git(fx.cwd, 'rev-parse', 'HEAD')
  const oB = structuredClone(fx.obs); oB.worktree.revision = headB; oB.checks[0].observedRevision = headB
  await writeObsFx(fx, oB)
  let r = await fx.t.check(checkArgs(fx)); expect(r.verdict).toBe('pass')
  g = (await fx.t.status({ cwd: fx.cwd, topic: 'demo', strict: true })).gateReport
  expect(g.verdict).toBe('blocked'); expect(g.violations.map(v => v.code)).toContain('BLOCKED_ARCHITECT_VERIFY')
  r = await fx.t.check(checkArgs(fx, { architectVerify: true })); expect(r.verdict).toBe('pass')
  expect((await fx.t.status({ cwd: fx.cwd, topic: 'demo', strict: true })).gateReport.verdict).toBe('pass')
})

test('S15/S31 strict amend deletes check, increments criteriaRevision, clears verification; must re-add check', async () => {
  const fx = await setupStrict()
  await fx.t.check(checkArgs(fx)); await fx.t.check(checkArgs(fx, { architectVerify: true }))
  await fx.t.amend({ cwd: fx.cwd, topic: 'demo', storyId: 'S1', criterionId: 'C1', kind: 'superseded', newText: 'npm run lint', reason: 'r', evidence: 'e' })
  let raw = JSON.parse(await readFile(join(fx.cwd, '.omd', 'prd', 'demo.json'), 'utf8'))
  let s = raw.stories[0]; expect(s.criteriaRevision).toBe(2); expect(s.acceptanceCriteria[0].check).toBeUndefined(); expect(s.verification).toBeUndefined(); expect(s.architectVerified).toBe(false)
  let r = await fx.t.check({ ...checkArgs(fx), criteriaRevision: 1 }); expect(codes(r)).toContain('CRITERIA_REVISION_MISMATCH')
  r = await fx.t.check({ ...checkArgs(fx), criteriaRevision: 2 }); expect(codes(r)).toContain('BLOCKED_CHECK_UNSPECIFIED')
  s.acceptanceCriteria[0].check = { kind: 'command', target: 'npm run lint', expectedExit: 0 }
  await writePrdFx(fx, raw)
  const o2 = structuredClone(fx.obs); o2.criteriaRevision = 2; o2.checks[0].target = 'npm run lint'; await writeObsFx(fx, o2)
  r = await fx.t.check({ ...checkArgs(fx), criteriaRevision: 2 }); expect(r.verdict).toBe('pass')
})

test('S17/S18 no-git and detached HEAD are blocked with their codes', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'omd-evc-nogit-')); const t = makePrdTools({ stateDir: '.omd' })
  const prd = makePrd('main'); await writePrdFx({ cwd }, prd); await writeObsFx({ cwd }, makeObs('a'.repeat(40), 'main'))
  let r = await t.check({ cwd, topic: 'demo', storyId: 'S1', evidence: 'e', criterionIds: ['C1'], criteriaRevision: 1 })
  expect(r.verdict).toBe('blocked'); expect(codes(r)).toContain('BLOCKED_GIT_UNAVAILABLE')
  const nh = await mkdtemp(join(tmpdir(), 'omd-evc-nohead-')); git(nh, 'init', '-q')
  await writePrdFx({ cwd: nh }, makePrd('main')); await writeObsFx({ cwd: nh }, makeObs('a'.repeat(40), 'main'))
  r = await t.check({ cwd: nh, topic: 'demo', storyId: 'S1', evidence: 'e', criterionIds: ['C1'], criteriaRevision: 1 })
  expect(r.verdict).toBe('blocked'); expect(codes(r)).toContain('BLOCKED_NO_HEAD')
  const fx = await setupStrict(); git(fx.cwd, 'switch', '--detach');
  r = await fx.t.check(checkArgs(fx)); expect(r.verdict).toBe('blocked'); expect(codes(r)).toContain('BLOCKED_DETACHED_HEAD')
})

test('S20 semanticGap/unstable/injection/blockedReason/manual not reviewed → blocked', async () => {
  const fx = await setupStrict()
  for (const patch of [{ semanticGap: true }, { unstable: true }, { injection: { present: true, behavior: 'none' } }, { blockedReason: 'no credentials' }]) {
    await writeObsFx(fx, { ...structuredClone(fx.obs), ...patch })
    const r = await fx.t.check(checkArgs(fx)); expect(r.verdict).toBe('blocked'); expect(codes(r).some(c => c.startsWith('BLOCKED_'))).toBe(true)
  }
  const prd = structuredClone(fx.prd); prd.stories[0].acceptanceCriteria[0].check = { kind: 'manual', target: 'human review' }
  await writePrdFx(fx, prd); await writeObsFx(fx, fx.obs)
  const r = await fx.t.check(checkArgs(fx)); expect(r.verdict).toBe('blocked'); expect(codes(r)).toContain('BLOCKED_MANUAL_REVIEW')
})

test('S21/S25/S26 observation missing/invalid; missing check; invalid evidenceContract config', async () => {
  let fx = await setupStrict()
  let r = await fx.t.check(checkArgs(fx)) // success ensures subsequent mutations stay observed
  const fs = await import('node:fs/promises')
  const op = observationPath({ cwd: fx.cwd, stateDir: '.omd', topic: 'demo', storyId: 'S1' })
  await fs.writeFile(op, '{bad', 'utf8')
  r = await fx.t.check(checkArgs(fx)); expect(codes(r)).toContain('BLOCKED_OBSERVATION_INVALID')
  const oo = structuredClone(fx.obs); oo.criteriaRevision = 2; await writeObsFx(fx, oo)
  r = await fx.t.check(checkArgs(fx)); expect(codes(r)).toContain('OBSERVATION_REVISION_MISMATCH')
  await fs.rm(op); r = await fx.t.check(checkArgs(fx)); expect(codes(r)).toContain('BLOCKED_OBSERVATION_MISSING')
  fx = await setupStrict(); const np = structuredClone(fx.prd); delete np.stories[0].acceptanceCriteria[0].check; await writePrdFx(fx, np)
  r = await fx.t.check(checkArgs(fx)); expect(codes(r)).toContain('BLOCKED_CHECK_UNSPECIFIED')
  fx = await setupStrict(); const cp = structuredClone(fx.prd); cp.evidenceContract.version = 2; await writePrdFx(fx, cp)
  r = await fx.t.check(checkArgs(fx)); expect(r.verdict).toBe('blocked'); expect(codes(r)).toContain('BLOCKED_CONFIG_INVALID')
  fx = await setupStrict(); const cp2 = structuredClone(fx.prd); cp2.evidenceContract.ignorePaths = ['**']; await writePrdFx(fx, cp2)
  r = await fx.t.check(checkArgs(fx)); expect(codes(r)).toContain('BLOCKED_CONFIG_INVALID')
})

test('S19/S29 path with spaces + non-ASCII works; storyId filename hashes distinct and contained', async () => {
  const fx = await setupStrict({ prefix: 'omd 空格-' })
  expect((await fx.t.check(checkArgs(fx))).verdict).toBe('pass')
  const ids = ['*', 'CON', 'A', 'a', 'x/y', '..']
  const ps = ids.map(storyId => observationPath({ cwd: fx.cwd, stateDir: '.omd', topic: 'demo', storyId }))
  expect(new Set(ps).size).toBe(ids.length)
  for (const p of ps) expect(p.startsWith(join(fx.cwd, '.omd', 'prd', 'observations', 'demo').replaceAll('\\', '/'))).toBe(true)
})

test('S22 gateReport.generatedAt is fixed by the injected clock', async () => {
  const fixed = () => new Date('2026-12-23T00:00:00.000Z')
  const fx = await setupStrict({ now: fixed }); await fx.t.check(checkArgs(fx))
  const a = (await fx.t.status({ cwd: fx.cwd, topic: 'demo', strict: true })).gateReport
  const b = (await fx.t.status({ cwd: fx.cwd, topic: 'demo', strict: true })).gateReport
  expect(a.generatedAt).toBe('2026-12-23T00:00:00.000Z'); expect(a).toEqual(b)
})

test('S24/S16 via validatePrdLedger covers empty amendments; snapshot identity compares criterionIds order-insensitively', () => {
  expect(sameSnapshotIdentity({ gitHead: 'a', branch: 'main', criteriaRevision: 1, criterionIds: ['C2', 'C1'] }, { gitHead: 'a', branch: 'main', criteriaRevision: 1, criterionIds: ['C1', 'C2'] })).toBe(true)
  expect(snapshotIdentity({ criterionIds: ['C2', 'C1'] }).criterionIds).toEqual(['C1', 'C2'])
})

test('static: Layer 1 helper has no LLM/network imports (0 LLM)', async () => {
  const src = await readFile(join(process.cwd(), 'lib/state/lib/prd-evidence.mjs'), 'utf8')
  expect(src).not.toMatch(/openai|anthropic|@deepseek-ai\/dsh-llm|fetch\(|https?:\/\//i)
})

test('evidenceContract: parseEvidenceContract returns strict/legacy/invalid deterministically', () => {
  expect(parseEvidenceContract({ topic: 'demo', stories: [] })).toEqual({ mode: 'legacy' })
  expect(parseEvidenceContract({ evidenceContract: { version: 1, expectedBranch: 'main' } })).toEqual({ mode: 'strict', expectedBranch: 'main', ignorePaths: [] })
  expect(parseEvidenceContract({ evidenceContract: { version: 1 } }).mode).toBe('invalid')
  expect(parseEvidenceContract({ evidenceContract: { version: 1, expectedBranch: 'main', ignorePaths: ['**'] } }).mode).toBe('invalid')
})


test('C1 ignorePaths only filters untracked ?? entries; a tracked file under .omd stays dirty', async () => {
  const repo = await initRepo()
  await mkdir(join(repo.cwd, '.omd'), { recursive: true })
  await writeFile(join(repo.cwd, '.omd', 'tracked.txt'), 'v1\n')
  git(repo.cwd, 'add', '.omd/tracked.txt'); git(repo.cwd, 'commit', '-qm', 'track .omd file')
  let snap = await collectGitSnapshot(repo.cwd, { ignorePaths: ['.omd'] })
  expect(snap.ok).toBe(true); expect(snap.dirty).toBe(false)
  await writeFile(join(repo.cwd, '.omd', 'tracked.txt'), 'v2\n')
  snap = await collectGitSnapshot(repo.cwd, { ignorePaths: ['.omd'] })
  expect(snap.dirty).toBe(true); expect(snap.dirtyPaths).toContain('.omd/tracked.txt')
  git(repo.cwd, 'checkout', '--', '.omd/tracked.txt')
  await writeFile(join(repo.cwd, '.omd', 'new-untracked.txt'), 'x')
  snap = await collectGitSnapshot(repo.cwd, { ignorePaths: ['.omd'] })
  expect(snap.dirty).toBe(false)
  await writeFile(join(repo.cwd, 'other-untracked.txt'), 'y')
  snap = await collectGitSnapshot(repo.cwd, { ignorePaths: ['.omd'] })
  expect(snap.dirty).toBe(true); expect(snap.dirtyPaths).toContain('other-untracked.txt')
})

test('C2 strict prd_amend rejects blank reason/evidence before any write', async () => {
  const fx = await setupStrict()
  const path = join(fx.cwd, '.omd', 'prd', 'demo.json')
  const before = await readFile(path, 'utf8')
  const base = { cwd: fx.cwd, topic: 'demo', storyId: 'S1', criterionId: 'C1', kind: 'superseded', newText: 'npm run lint' }
  await expect(fx.t.amend({ ...base, reason: '', evidence: 'ok' })).rejects.toThrow(/fail-closed/)
  await expect(fx.t.amend({ ...base, reason: 'ok', evidence: '   ' })).rejects.toThrow(/fail-closed/)
  expect(await readFile(path, 'utf8')).toBe(before)
  await fx.t.amend({ ...base, reason: 'r', evidence: 'e' })
  const raw = JSON.parse(await readFile(path, 'utf8')).stories[0]
  expect(raw.criterionAmendments).toHaveLength(1)
  expect(raw.criteriaRevision).toBe(2)
  expect(raw.acceptanceCriteria[0].check).toBeUndefined()
})

test('C3 empty acceptanceCriteria/empty stories cannot vacuously pass', async () => {
  const repo = await initRepo(); const t = makePrdTools({ stateDir: '.omd' })
  await writePrdFx(repo, makePrd(repo.branch, { criteria: [] }))
  await writeObsFx(repo, makeObs(repo.head, repo.branch, { criteria: [] }))
  let r = await t.check({ cwd: repo.cwd, topic: 'demo', storyId: 'S1', evidence: 'e', criterionIds: [], criteriaRevision: 1 })
  expect(r.verdict).toBe('fail'); expect(codes(r)).toContain('CRITERIA_UNBOUND')
  let g = (await t.status({ cwd: repo.cwd, topic: 'demo', strict: true })).gateReport
  expect(g.verdict).not.toBe('pass'); expect(g.violations.map(v => v.code)).toContain('CRITERIA_UNBOUND')
  const repo2 = await initRepo(); const t2 = makePrdTools({ stateDir: '.omd' })
  const prd2 = makePrd(repo2.branch); prd2.stories = []
  await writePrdFx(repo2, prd2)
  g = (await t2.status({ cwd: repo2.cwd, topic: 'demo', strict: true })).gateReport
  expect(g.verdict).not.toBe('pass'); expect(g.violations.map(v => v.code)).toContain('BLOCKED_CONFIG_INVALID')
})

test('C4 gateReport re-reads current Observation: semanticGap mutation or deletion no longer passes', async () => {
  const fx = await setupStrict()
  await fx.t.check(checkArgs(fx)); await fx.t.check(checkArgs(fx, { architectVerify: true }))
  let g = (await fx.t.status({ cwd: fx.cwd, topic: 'demo', strict: true })).gateReport
  expect(g.verdict).toBe('pass')
  const o = structuredClone(fx.obs); o.semanticGap = true; await writeObsFx(fx, o)
  g = (await fx.t.status({ cwd: fx.cwd, topic: 'demo', strict: true })).gateReport
  expect(g.verdict).not.toBe('pass'); expect(g.violations.map(v => v.code)).toContain('BLOCKED_SEMANTIC_GAP')
  await writeObsFx(fx, fx.obs)
  g = (await fx.t.status({ cwd: fx.cwd, topic: 'demo', strict: true })).gateReport
  expect(g.verdict).toBe('pass')
  const { rm } = await import('node:fs/promises')
  await rm(observationPath({ cwd: fx.cwd, stateDir: '.omd', topic: 'demo', storyId: 'S1' }))
  g = (await fx.t.status({ cwd: fx.cwd, topic: 'demo', strict: true })).gateReport
  expect(g.verdict).not.toBe('pass'); expect(g.violations.map(v => v.code)).toContain('BLOCKED_OBSERVATION_MISSING')
})

test('C4/follow-up: blockedReason empty string is invalid', async () => {
  const fx = await setupStrict()
  const o = structuredClone(fx.obs); o.blockedReason = ''; await writeObsFx(fx, o)
  const r = await fx.t.check(checkArgs(fx))
  expect(r.verdict).toBe('blocked'); expect(codes(r)).toContain('BLOCKED_OBSERVATION_INVALID')
})
