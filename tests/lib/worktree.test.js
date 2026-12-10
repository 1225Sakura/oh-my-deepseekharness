// tests/lib/worktree.test.js
// 二期③：team 领队运行时退役后，本文件只钉 run-state 原语层语义（lib/worktree.js 余部）。
import { test, expect, vi } from 'vitest'
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runStatePath, monotonicIsoNow, withCrossProcessFileLock, withRunStateLock, casWriteRunState, TRANSIENT_LOCK_ERRORS } from '../../lib/worktree.js'
import { atomicWriteJson } from '../../lib/state/lib/atomic.mjs'

async function fixtureRepo() {
  const dir = await mkdtemp(join(tmpdir(), 'omd-wt-'))
  return { dir }
}

test('casWriteRunState 缺 run-state → 显式报错（审计面未初始化）', async () => {
  const { dir } = await fixtureRepo()
  await expect(casWriteRunState({ cwd: dir, mutate: s => s }))
    .rejects.toThrow(/run-state\.json 不存在/)
})

test('casWriteRunState CAS 往返：seed 后 mutate + version 递增 + expectUpdatedAt 冲突', async () => {
  const { dir } = await fixtureRepo()
  try {
    const seed = { runId: 'audit-seed', version: 0, updatedAt: '2026-01-01T00:00:00.000Z', fallbackCount: 0 }
    await atomicWriteJson(runStatePath(dir, '.omd'), seed)
    const next = await casWriteRunState({ cwd: dir, expectUpdatedAt: seed.updatedAt, mutate: s => ({ ...s, fallbackCount: s.fallbackCount + 1 }) })
    expect(next.version).toBe(1)
    expect(next.fallbackCount).toBe(1)
    await expect(casWriteRunState({ cwd: dir, expectUpdatedAt: seed.updatedAt, mutate: s => s }))
      .rejects.toThrow(/conflict/)
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('IC-23 monotonicIsoNow：同毫秒严格 +1ms；非法 prev 按现状', () => {
  expect(monotonicIsoNow('not-a-date')).toMatch(/^\d{4}-/)
  const pinned = '2026-10-15T00:00:00.000Z'
  const bumped = monotonicIsoNow(pinned)
  expect(Date.parse(bumped)).toBeGreaterThan(Date.parse(pinned))
  const bumped2 = monotonicIsoNow(bumped)
  expect(Date.parse(bumped2)).toBeGreaterThan(Date.parse(bumped))
})

test('withRunStateLock：run-state 临界区串行（并发请求临界区成对不交错）', async () => {
  const { dir } = await fixtureRepo()
  try {
    const log = []
    await Promise.all([
      withRunStateLock(dir, '.omd', async () => { log.push('a-start'); await new Promise(r => setTimeout(r, 20)); log.push('a-end') }),
      withRunStateLock(dir, '.omd', async () => { log.push('b-start'); await new Promise(r => setTimeout(r, 20)); log.push('b-end') }),
    ])
    // 串行语义：临界区成对出现且不交错（先后序不钉死——排队取决于事件循环时序）
    const joined = log.join(',')
    expect(joined).toMatch(/^(a-start,a-end,b-start,b-end|b-start,b-end,a-start,a-end)$/)
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('withCrossProcessFileLock：stale 锁（mtime > 60s）被接管', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'omd-lock-'))
  try {
    const lock = join(dir, 'x.lock')
    const old = new Date(Date.now() - 120_000)
    const { open } = await import('node:fs/promises')
    const fh = await open(lock, 'wx')
    await fh.close()
    const { utimes } = await import('node:fs/promises')
    await utimes(lock, old, old)
    const r = await withCrossProcessFileLock(lock, async () => 'took-over')
    expect(r).toBe('took-over')
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('瞬时锁错误码：EEXIST/EPERM/EACCES/EBUSY 都进重试（Windows delete-pending / 杀软独占实测 EPERM）；ENOENT/EISDIR 不在其中', () => {
  for (const c of ['EEXIST', 'EPERM', 'EACCES', 'EBUSY']) expect(TRANSIENT_LOCK_ERRORS.has(c), c).toBe(true)
  for (const c of ['ENOENT', 'EISDIR', 'ENOTDIR', 'EPERMX', undefined]) expect(TRANSIENT_LOCK_ERRORS.has(c), String(c)).toBe(false)
})

test('withCrossProcessFileLock：非瞬时错误（ENOTDIR：lockPath 落在普通文件之下）立即抛原文，不进重试不吞', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'omd-lock-'))
  try {
    const asFile = join(dir, 'not-a-dir')
    await writeFile(asFile, 'x')
    const t0 = Date.now()
    // Windows 对「在普通文件上 mkdir」返回 EEXIST（POSIX 为 ENOTDIR）——两者都非瞬时码：立即抛原文
    await expect(withCrossProcessFileLock(join(asFile, 'x.lock'), async () => 'never')).rejects.toThrow(/ENOTDIR|EEXIST/)
    expect(Date.now() - t0).toBeLessThan(1000) // 未进入 200×25ms 重试
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('进程内排队：50 个同进程并发临界区成对不交错、计数精确，且同进程写者之间零 EEXIST 争用（25ms 轮询定时器一次都不创建）', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'omd-lock-'))
  const timers = vi.spyOn(globalThis, 'setTimeout')
  try {
    const lock = join(dir, 'q.lock')
    let inside = 0, maxInside = 0, count = 0
    await Promise.all(Array.from({ length: 50 }, () => withCrossProcessFileLock(lock, async () => {
      inside++; maxInside = Math.max(maxInside, inside)
      await new Promise(r => setTimeout(r, 2))
      count++; inside--
    })))
    expect(maxInside).toBe(1)
    expect(count).toBe(50)
    // 结构性断言（与机器负载无关）：排队链让第 N+1 任在第 N 任 rm 锁文件之后才 open('wx')，永不见 EEXIST，
    // 因而 withCrossProcessFileLock 内部 25ms 轮询 sleep 从不被调度（2ms 的是本测试自己的临界区 sleep）
    expect(timers.mock.calls.filter(c => c[1] === 25).length, '同进程争用不应触发 25ms 轮询').toBe(0)
  } finally { timers.mockRestore(); await rm(dir, { recursive: true, force: true }) }
})

test('同 key 重入被拒绝（临界区内再取同一把锁会排到自己身后 → 无超时死锁）：快速抛错而不是挂起，且外层释放后锁可复用', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'omd-lock-'))
  try {
    const lock = join(dir, 'reentrant.lock')
    const t0 = Date.now()
    await expect(withCrossProcessFileLock(lock, () => withCrossProcessFileLock(lock, async () => 'inner'))).rejects.toThrow(/同 key 重入/)
    expect(Date.now() - t0).toBeLessThan(1000)
    expect(await withCrossProcessFileLock(lock, async () => 'after')).toBe('after') // holders 已清理
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('错开到达的并发同胞不是重入：20 个写者各隔 3ms 到达（临界区进行中就有后来者）→ 全部 resolved、互斥仍成立（独立评审 2026-12-09 HIGH 回归的复现）', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'omd-lock-'))
  try {
    const lock = join(dir, 'siblings.lock')
    let inside = 0, maxInside = 0, done = 0
    const outcomes = await Promise.all(Array.from({ length: 20 }, (_, i) => new Promise(resolve =>
      setTimeout(() => withCrossProcessFileLock(lock, async () => {
        inside++; maxInside = Math.max(maxInside, inside)
        await new Promise(r => setTimeout(r, 2))
        done++; inside--
      }).then(() => resolve('ok'), e => resolve('rejected:' + e.message)), i * 3))))
    const rejected = outcomes.filter(o => o !== 'ok')
    expect(rejected, '同胞写者不得被当成重入').toEqual([])
    expect(done).toBe(20)
    expect(maxInside).toBe(1)
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('fn 派生任务的边界：持有者仍活跃时取同一把锁 → 显式拒绝（分不清会被 await 的嵌套与游离任务）；释放后持旧 token 的调用照常排队', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'omd-lock-'))
  try {
    const lock = join(dir, 'detached.lock')
    let release
    const gate = new Promise(r => { release = r })
    let early = null
    let detached = null
    await withCrossProcessFileLock(lock, async () => {
      early = withCrossProcessFileLock(lock, async () => 'x').then(v => v, e => 'rejected:' + e.message) // 活跃期内
      detached = (async () => { await gate; return withCrossProcessFileLock(lock, async () => 'late').then(v => v, e => 'rejected:' + e.message) })() // 在 fn 内创建 → 继承旧 token
      await new Promise(r => setTimeout(r, 2))
    })
    expect(await early).toMatch(/同 key 重入/)
    release() // 持有者已释放：旧 token 不再是当前持有者 → 排队、不误拒
    expect(await detached).toBe('late')
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('runStatePath：非法 cwd 拒绝（assertSafeCwd 收口）', () => {
  expect(() => runStatePath('relative/path')).toThrow(/unsafe cwd/)
  expect(() => runStatePath('C:/ok/dir')).not.toThrow()
})
