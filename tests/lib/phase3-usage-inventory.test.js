// tests/lib/phase3-usage-inventory.test.js
// Phase 3（STRUCT-003）：只读脱敏用量盘点的归档解码、窗口计数、零初始化与 28 天锚点契约。
import { test, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { zstdCompressSync } from 'node:zlib'
import { decodeSessionBuffer, decodeSessionBufferDetailed, isTempSessionPath, listSessionArchives, scanJsonLines } from '../../scripts/lib/session-archive.mjs'
import { aggregateUsage, buildInventory, initOrReadState, loadCatalogNames, WINDOW_DAYS, DAY_MS, STATE_SCHEMA, INVENTORY_SCHEMA, defaultStatePath } from '../../scripts/phase3-usage-inventory.mjs'

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const ASSETS = join(ROOT, 'assets')
const SCRIPT = join(ROOT, 'scripts', 'phase3-usage-inventory.mjs')
const T0 = Date.parse('2026-12-30T03:00:00.000Z')
const H = 60 * 60 * 1000
const at = (offsetHours) => T0 + offsetHours * H
const rec = (type, time, data) => JSON.stringify({ type, time, data })
const tmp = () => mkdtempSync(join(tmpdir(), 'omd-phase3-inv-'))

function fixture() {
  const dir = tmp()
  const sessions = join(dir, 'sessions')
  const proj = join(sessions, '--D-omd--', 'session-a')
  mkdirSync(proj, { recursive: true })
  const lines = [
    rec('tool/call', at(1), { name: 'skill', arguments: JSON.stringify({ name: 'execute' }) }),
    rec('tool/ptc-dispatch', at(2), { name: 'skill', arguments: { name: 'execute' }, isError: false, content: [{ type: 'text', text: 'SECRET_MARKER_alpha' }] }),
    rec('tool/ptc-dispatch', at(2), { name: 'skill', arguments: { name: 'review' }, isError: true }),
    rec('tool/ptc-dispatch-start', at(2), { name: 'skill', arguments: { name: 'review' } }),
    rec('tool/call', at(3), { name: 'skill', arguments: JSON.stringify({ name: 'native-other' }) }),
    rec('tool/ptc-dispatch', at(4), { name: 'omd_delegate', arguments: { role: 'omd-agent-code-reviewer', prompt: 'SECRET_MARKER_beta' } }),
    rec('tool/call', at(5), { name: 'omd_delegate', arguments: JSON.stringify({ role: 'omd-agent-unknown' }) }),
    rec('tool/ptc-dispatch', at(6), { name: 'omd_delegate', arguments: { description: 'no role' } }),
    rec('tool/call', at(7), { name: 'read', arguments: '{}' }),
    rec('tool/ptc-dispatch', at(-1), { name: 'skill', arguments: { name: 'review' } }),
    rec('tool/ptc-dispatch', at(80), { name: 'skill', arguments: { name: 'execute' } }),
    rec('user/message', at(2), { source: { kind: 'user' }, content: [{ type: 'text', text: 'SECRET_MARKER_gamma' }] }),
  ]
  writeFileSync(join(proj, 'session.v4.jsonl'), lines.join('\n') + '\n{bad-line\n', 'utf8')
  return { dir, sessions }
}

test('decodeSessionBuffer：plain JSONL 与多个拼接 zstd frame 均可还原（不依赖单个帧的低层细节）', () => {
  const raw = '{"a":1}\n{"b":"中文"}\n'
  expect(decodeSessionBuffer(Buffer.from(raw, 'utf8'))).toBe(raw)
  const p1 = Buffer.from(raw, 'utf8').subarray(0, 9)
  const p2 = Buffer.from(raw, 'utf8').subarray(9)
  const packed = Buffer.concat([zstdCompressSync(p1), zstdCompressSync(p2), Buffer.from(''), zstdCompressSync(Buffer.from('tail\n'))])
  expect(decodeSessionBuffer(packed)).toBe(raw + 'tail\n')
})

test('zstd 结构扫描：帧载荷内魔数不再误切；尾部撕裂帧只丢最后一帧、保留之前完整帧并报 tornStart', () => {
  const good = zstdCompressSync(Buffer.from('{"a":1}\n'))
  const secondRaw = Buffer.from('{"b":2}\n')
  const second = zstdCompressSync(secondRaw)
  for (let cut = 1; cut < second.length; cut += Math.max(1, Math.floor(second.length / 5))) {
    const d = decodeSessionBufferDetailed(Buffer.concat([good, second.subarray(0, cut)]), { zstd: true })
    expect(d.text).toBe('{"a":1}\n')
    expect(d.frames).toBe(1)
    expect(d.tornStart).toBe(good.length)
  }
  const onlyTorn = decodeSessionBufferDetailed(second.subarray(0, Math.max(1, second.length - 2)), { zstd: true })
  expect(onlyTorn).toMatchObject({ text: '', frames: 0, tornStart: 0 })
  expect(() => decodeSessionBufferDetailed(Buffer.from([0, 0, 0, 0]), { zstd: true })).toThrow(/invalid frame magic/)
})

test('scanJsonLines/listSessionArchives：坏行只计数；递归找 .jsonl 与 .jsonl.zstd，缺失 root 返回空', () => {
  const parsed = []
  const s = scanJsonLines('{"x":1}\nnot-json\n\n{"y":2}\n', (r) => parsed.push(r))
  expect(s).toEqual({ parsed: 2, invalid: 1 })
  expect(parsed).toEqual([{ x: 1 }, { y: 2 }])
  const { dir: d, sessions } = fixture()
  try {
    expect(listSessionArchives(sessions).map(x => x.path)).toEqual([join(sessions, '--D-omd--', 'session-a', 'session.v4.jsonl')])
    expect(listSessionArchives(join(d, 'missing'))).toEqual([])
  } finally { rmSync(d, { recursive: true, force: true }) }
})

test('临时合成会话识别：DSH 把 Temp 工作区编码进 sessions 目录名时也能识别；真实项目路径不误伤', () => {
  expect(isTempSessionPath('C:/Users/u/.dsh/sessions/--C-Users-u-AppData-Local-Temp-omd-ptc-work-g--/s/session.v4.jsonl.zstd')).toBe(true)
  expect(isTempSessionPath('/tmp/omd-test/sessions/a/session.v4.jsonl')).toBe(true)
  expect(isTempSessionPath('D:/omd/.dsh/sessions/--D-omd--/s/session.v4.jsonl.zstd')).toBe(false)
})

test('aggregateUsage：窗口内仅计 tool/call 外显 + tool/ptc-dispatch 内层（含失败尝试）；技能/角色按名；未填 role 单列；输出零正文', () => {
  const { dir, sessions } = fixture()
  try {
    const r = aggregateUsage({ sessionsRoot: sessions, since: new Date(at(0)), until: new Date(at(24)), skills: ['execute', 'review'], roles: ['omd-agent-code-reviewer'], includeTemp: true })
    expect(r.stats).toMatchObject({ filesConsidered: 1, filesScanned: 1, filesSkippedTemp: 0, filesUnreadable: 0, outerToolCalls: 4, ptcCompletedCalls: 4, skillCalls: 4, nonCatalogSkillCalls: 1, roleCalls: 2, nonCatalogRoleCalls: 1, unsetRoleCalls: 1, linesInvalid: 1, linesOutsideWindow: 2 })
    expect(r.skills).toEqual({ catalogCount: 2, calls: 4, byName: { execute: 2, review: 1 } })
    expect(r.roles).toEqual({ catalogCount: 1, calls: 2, byName: { 'omd-agent-code-reviewer': 1 }, unsetRoleCalls: 1, nonCatalogRoleCalls: 1 })
    const text = JSON.stringify(r)
    expect(text).not.toContain('SECRET_MARKER')
    expect(text).not.toContain('session-a')
    expect(text).not.toContain('D-omd')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('aggregateUsage：半写尾帧的归档仍统计前面完整帧并计 filesTornTail（不因活动写入丢整份）', () => {
  const dir = tmp()
  try {
    const sessions = join(dir, 'sessions'); const proj = join(sessions, '--D-omd--', 'live')
    mkdirSync(proj, { recursive: true })
    const first = rec('tool/call', at(1), { name: 'skill', arguments: JSON.stringify({ name: 'execute' }) }) + '\n'
    const second = rec('tool/call', at(2), { name: 'skill', arguments: JSON.stringify({ name: 'execute' }) }) + '\n'
    const frame1 = zstdCompressSync(Buffer.from(first))
    const frame2 = zstdCompressSync(Buffer.from(second))
    writeFileSync(join(proj, 'session.v4.jsonl.zstd'), Buffer.concat([frame1, frame2.subarray(0, Math.max(1, frame2.length - 3))]))
    const r = aggregateUsage({ sessionsRoot: sessions, since: new Date(at(0)), until: new Date(at(24)), skills: ['execute'], roles: [], includeTemp: true })
    expect(r.stats).toMatchObject({ filesScanned: 1, filesUnreadable: 0, filesTornTail: 1 })
    expect(r.skills.byName.execute).toBe(1)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('aggregateUsage：includeTemp=false 默认排除临时合成语料（真实 sessions 根在 tmp 下时同样过滤）', () => {
  const { dir, sessions } = fixture()
  try {
    const r = aggregateUsage({ sessionsRoot: sessions, since: new Date(at(0)), until: new Date(at(24)), skills: ['execute'], roles: [] })
    expect(r.stats.filesConsidered).toBe(1)
    expect(r.stats.filesSkippedTemp).toBe(1)
    expect(r.stats.filesScanned).toBe(0)
    expect(r.skills.calls).toBe(0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('buildInventory：真实资产 50 技能/33 角色零初始化；未到期 ready=false 只数到 now；到期 ready=true 窗口截止 dueAt', async () => {
  const names = await loadCatalogNames(ASSETS)
  expect(names.skills).toHaveLength(50)
  expect(names.roles).toHaveLength(33)
  expect(names.roles).toContain('omd-agent-code-reviewer')
  const { dir, sessions } = fixture()
  try {
    const startedAt = new Date(at(0)), dueAt = new Date(at(0) + WINDOW_DAYS * DAY_MS)
    const early = await buildInventory({ sessionsRoot: sessions, assetsRoot: ASSETS, startedAt, dueAt, now: new Date(at(5.5)), includeTemp: true })
    expect(early.schema).toBe(INVENTORY_SCHEMA)
    expect(early.observation).toMatchObject({ ready: false, windowDays: 28, windowSince: startedAt.toISOString(), windowUntil: new Date(at(5.5)).toISOString(), includeTemp: true })
    expect(early.skills.catalogCount).toBe(50)
    expect(early.roles.catalogCount).toBe(33)
    expect(early.skills.byName.execute).toBe(2) // direct@1h + inner@2h only; later events not yet
    expect(early.roles.byName['omd-agent-code-reviewer']).toBe(1)
    const late = await buildInventory({ sessionsRoot: sessions, assetsRoot: ASSETS, startedAt, dueAt, now: new Date(at(24 * 40)), includeTemp: true })
    expect(late.observation.ready).toBe(true)
    expect(late.observation.windowUntil).toBe(new Date(dueAt.getTime() + 0).toISOString())
    expect(late.observation.windowUntil).not.toBe(new Date(at(24 * 40)).toISOString())
    expect(late.source).toMatchObject({ readOnly: true, network: false, contentIncluded: false })
    expect(JSON.stringify(late)).not.toContain('SECRET_MARKER')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('initOrReadState：未 --init 拒绝；首次锚定 startedAt/dueAt=+28d；再次调用不挪动锚点', () => {
  const dir = tmp(); const stateFile = join(dir, 'nested', 'state.json')
  try {
    expect(() => initOrReadState(stateFile)).toThrow(/not initialized/)
    const st = initOrReadState(stateFile, { at: new Date(T0), allowInit: true })
    expect(st.schema).toBe(STATE_SCHEMA)
    expect(st.startedAt).toBe(new Date(T0).toISOString())
    expect(st.dueAt).toBe(new Date(T0 + WINDOW_DAYS * DAY_MS).toISOString())
    expect(st.windowDays).toBe(28)
    expect(existsSync(stateFile)).toBe(true)
    const again = initOrReadState(stateFile, { at: new Date(T0 + 5 * DAY_MS), allowInit: true })
    expect(again.startedAt).toBe(st.startedAt)
    expect(again.dueAt).toBe(st.dueAt)
    expect(defaultStatePath(ROOT).replace(/\\/g, '/')).toMatch(/\/\.omd\/phase3\/usage-inventory\/state\.json$/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('CLI 端到端：--init --out 写脱敏快照与 gitignored state，重复运行保留原 28 天起算点', () => {
  const { dir, sessions } = fixture()
  try {
    const state = join(dir, 'state.json'), out = join(dir, 'snapshot.json')
    execFileSync(process.execPath, [SCRIPT, '--init', '--include-temp', '--sessions', sessions, '--assets', ASSETS, '--state', state, '--out', out, '--at', new Date(at(0)).toISOString()], { cwd: ROOT, stdio: 'ignore' })
    const rep = JSON.parse(readFileSync(out, 'utf8')); const st = JSON.parse(readFileSync(state, 'utf8'))
    expect(rep.schema).toBe(INVENTORY_SCHEMA)
    expect(rep).not.toHaveProperty('stateFile')
    expect(JSON.stringify(rep)).not.toContain('state.json')
    expect(rep.stats.filesTornTail).toBe(0)
    expect(rep.observation.startedAt).toBe(st.startedAt)
    expect(rep.observation.ready).toBe(false)
    expect(rep.observation.dueAt).toBe(new Date(at(0) + WINDOW_DAYS * DAY_MS).toISOString())
    expect(JSON.stringify(rep)).not.toContain('SECRET_MARKER')
    const out2 = join(dir, 'snapshot2.json')
    execFileSync(process.execPath, [SCRIPT, '--include-temp', '--sessions', sessions, '--assets', ASSETS, '--state', state, '--out', out2, '--at', new Date(at(2)).toISOString()], { cwd: ROOT, stdio: 'ignore' })
    const rep2 = JSON.parse(readFileSync(out2, 'utf8')); const st2 = JSON.parse(readFileSync(state, 'utf8'))
    expect(st2.startedAt).toBe(st.startedAt)
    expect(rep2.observation.windowUntil).toBe(new Date(at(2)).toISOString())
    expect(() => execFileSync(process.execPath, [SCRIPT, '--until', new Date(at(2)).toISOString()], { cwd: ROOT, stdio: 'ignore' })).toThrow()
    expect(() => execFileSync(process.execPath, [SCRIPT, '--init', '--since', new Date(at(0)).toISOString()], { cwd: ROOT, stdio: 'ignore' })).toThrow()
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
