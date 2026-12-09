// lib/worktree.js
// run-state 原语层（二期③ team 领队运行时退役后余部，d0bc54f）：
// - runStatePath：run-state.json 权威路径（delegate fallback 审计写入 + HUD W4-1 镜像回退读）
// - monotonicIsoNow：CAS token 同毫秒单调递增（IC-23 实证防线）
// - withCrossProcessFileLock / withRunStateLock / casWriteRunState：跨进程 CAS 写原语
//   （run-state 审计面互斥；team worktree 隔离函数已随领队运行时退役）
import { AsyncLocalStorage } from 'node:async_hooks'
import { mkdir, open, rm, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { atomicWriteJson, readJson } from './state/lib/atomic.mjs'
import { assertSafeWorkspaceCwd as assertSafeCwd } from './cwd-guard.js'

/** run-state.json 权威路径（主仓 stateDir）。 */
export function runStatePath(cwd, stateDir = '.omd') {
  assertSafeCwd(cwd) // 直读面守卫（R2/R5 评审：hud readMirrorRunState / hud-route 均经此收口）
  return join(cwd, stateDir, 'state', 'run-state.json')
}

/**
 * 单调 ISO token（IC-23）：CAS token 单调严格递增——同毫秒双写时 toISOString() 串相同，
 * 「重打」即 no-op、旧 token 照样过 CAS（ABA 守门测试在 0.4.8 轮实测必现，IC-23 实证升格）。
 * prev 非法/缺席时按现状返回当前时间。
 */
export function monotonicIsoNow(prev) {
  const now = new Date().toISOString()
  if (Number.isFinite(Date.parse(prev)) && now <= prev) return new Date(Date.parse(prev) + 1).toISOString()
  return now
}

/**
 * 跨进程互斥锁（lockfile，open('wx') 原子创建=操作系统级 CAS 原语）。
 * 刻板审查修复（报告二：伪 CAS）——此前 casWriteRunState 的 读→校验→rename 跨进程
 * 是 check-then-act，双进程可持同一 expectUpdatedAt 双双通过校验后双写（后写静默覆盖）。
 * 现读-校验-写整体收进 lockfile 临界区；holder 崩溃遗留的 stale 锁（mtime > 60s）被接管删除。
 */
const LOCK_STALE_MS = 60_000
/**
 * 「他人持有/正在释放」的瞬时错误码：EEXIST 是常态；Windows 上 lockfile 处于 delete-pending（持有者 rm 与
 * 等待者 open/stat 交错）或被杀软/索引器短暂独占时，open('wx') 返回 EPERM / EACCES / EBUSY 而非 EEXIST。
 * 2026-12-09 实测：三套 vitest 并发下 trace/notepad/prd 的 20 并发写者曾以 `EPERM: operation not permitted,
 * open '…x.jsonl.lock'` 整批失败（旧代码只认 EEXIST，直接抛）——这些码必须与 EEXIST 同义进入重试。
 */
export const TRANSIENT_LOCK_ERRORS = Object.freeze(new Set(['EEXIST', 'EPERM', 'EACCES', 'EBUSY']))
const LOCK_RETRY_DELAYS_MS = Object.freeze({ EEXIST: 25, EPERM: 50, EACCES: 50, EBUSY: 50 }) // 释放/扫描窗口比常规争用略长
/**
 * 非 EEXIST 瞬时码（EPERM/EACCES/EBUSY）的累计上限：delete-pending / 杀软扫描窗口通常只有几次，
 * 持续拿到它们 ≈ 真实权限问题（独立评审 2026-12-09 LOW）——40 次 × 50ms ≈ 2s 即抛，
 * 不让每个调用方白等 5s，更不被进程内排队链串行放大成 N×5s。EEXIST（常规争用）仍是 200 次 ≈ 5s。
 */
const LOCK_NON_EEXIST_MAX = 40
/**
 * 通用跨进程文件锁（lockfile open('wx') 原子原语 + stale 接管 + 瞬时错误重试 + 进程内排队）；R3-⑨ 泛化自 run-state 专用版。
 * 进程内排队（2026-12-09）：同一进程的并发调用先在内存里排成 promise 链，轮到谁谁才去拿文件锁——
 * 同进程等待者不再每 25ms 轮询文件系统（实测 20 并发写者从 ~600ms 降到几十毫秒，机器重载时也不再撞
 * vitest 5s 超时）；跨进程语义不变（每个临界区仍持有 lockfile）。
 */
const inProcessTails = new Map() // resolve(lockPath) → 同进程上一任的收尾 promise
/**
 * 真重入判定（独立评审 2026-12-09 两轮）：临界区的 fn 在 lockCtx.run(token) 里执行，其 await 链上的调用方
 * 能从 AsyncLocalStorage 读到**当前持有者的 token**——只有「store === 该 key 的当前 token」才是嵌套重入
 * （内层会排到自己身后 → 无超时死锁，必须拒绝）。同进程的同胞写者（store 为空，或持的是早已释放的旧 token）
 * 照常排队。**边界如实**：fn 内派生的游离异步任务（发后不管）在持有者**仍活跃**时去取同一把锁也会被拒——
 * 同步判定分不清「会被 await 的嵌套」与「游离任务」，宁可显式报错也不冒死锁风险；把它排到持有者释放之后即可。
 * 持有者释放后，持旧 token 的调用照常排队（activeTokens 已不是它）。首版按 key 判定（holders.has(key)）把临界区进行中到达的同胞也当成重入——错开 3ms 的 20 个
 * 并发写者被拒了一半，是 c124d26 要修的并发可靠性问题被重新引入；同胞测试与重入测试现在都钉着。
 */
const lockCtx = new AsyncLocalStorage()
const activeTokens = new Map() // key → 当前持有者的 token（取到锁后设置，释放时清除）
export function withCrossProcessFileLock(lockPath, fn) {
  const key = resolve(lockPath)
  // 判定必须在入队之前同步做：排到链上之后再判，内层永远轮不到（外层正等它）。
  const store = lockCtx.getStore()
  if (store !== undefined && activeTokens.get(key) === store)
    return Promise.reject(new Error(`worktree: 跨进程锁同 key 重入（临界区内再次获取同一把锁会死锁，已拒绝）: ${lockPath}`))
  const prev = inProcessTails.get(key) ?? Promise.resolve()
  const current = prev.then(() => acquireFileLockAndRun(lockPath, fn))
  const tracked = current.catch(() => {}) // 链不因前任失败而断
  inProcessTails.set(key, tracked)
  return current.finally(() => { if (inProcessTails.get(key) === tracked) inProcessTails.delete(key) })
}

/** 文件锁临界区本体（跨进程互斥）。 */
async function acquireFileLockAndRun(lockPath, fn) {
  await mkdir(join(lockPath, '..'), { recursive: true })
  const key = resolve(lockPath)
  const token = Symbol('lock-holder ' + key)
  let fh = null
  let lastCode = null
  let nonExist = 0 // 非 EEXIST 瞬时码累计
  for (let i = 0; i < 200 && !fh && nonExist <= LOCK_NON_EEXIST_MAX; i++) {
    try { fh = await open(lockPath, 'wx') } // EEXIST=他人持有
    catch (e) {
      if (!TRANSIENT_LOCK_ERRORS.has(e.code)) throw e
      lastCode = e.code
      if (e.code !== 'EEXIST') nonExist++
      try { // stale 锁接管（holder 崩溃防线）
        const st = await stat(lockPath)
        if (Date.now() - st.mtimeMs > LOCK_STALE_MS) await rm(lockPath, { force: true })
      } catch { /* 竞态：他人已释放/接管 */ }
      await new Promise(r => setTimeout(r, LOCK_RETRY_DELAYS_MS[e.code]))
    }
  }
  if (!fh) throw new Error(`worktree: 跨进程锁获取超时: ${lockPath}（最后错误 ${lastCode ?? '?'}${lastCode && lastCode !== 'EEXIST' ? '；持续收到 ' + lastCode + ' ≈ 真实权限问题或杀软锁定——请检查锁目录权限' : '；常规争用超过 5s——检查是否有持有者崩溃遗留的 fresh 锁'}）`)
  activeTokens.set(key, token)
  try { return await lockCtx.run(token, fn) }
  finally {
    activeTokens.delete(key)
    try { await fh.close() } finally { await rm(lockPath, { force: true }).catch(() => {}) }
  }
}
/** run-state 专用锁（泛化原语的便捷包装）。 */
export function withRunStateLock(cwd, stateDir, fn) {
  return withCrossProcessFileLock(runStatePath(cwd, stateDir) + '.lock', fn)
}

/**
 * CAS 写 run-state（state.mjs write 原语同款 expectUpdatedAt 冲突语义）：
 * expectUpdatedAt 与当前 updatedAt 不符即抛 conflict（不写不删）；version 每写 +1。
 * 跨进程互斥由 withRunStateLock 提供（读-校验-写在同一 lockfile 临界区内）。
 */
export async function casWriteRunState({ cwd, stateDir = '.omd', expectUpdatedAt, mutate }) {
  return withRunStateLock(cwd, stateDir, async () => {
    const file = runStatePath(cwd, stateDir)
    const cur = await readJson(file, null)
    if (!cur) throw new Error('worktree: run-state.json 不存在（run-state 审计面未初始化——delegate fallback 审计首写前为空）')
    if (expectUpdatedAt !== undefined && cur.updatedAt !== expectUpdatedAt)
      throw new Error(`conflict: run-state CAS 冲突：当前 updatedAt='${cur.updatedAt}'，你携带的是 '${expectUpdatedAt}'——先重读 run-state.json 取最新 updatedAt 再携新值重试`)
    const next = mutate({ ...cur })
    next.version = (cur.version ?? 0) + 1
    next.updatedAt = monotonicIsoNow(cur.updatedAt) // IC-23：同毫秒碰撞防线
    await atomicWriteJson(file, next)
    return next
  })
}
