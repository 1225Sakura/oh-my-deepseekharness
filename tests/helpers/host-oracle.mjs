// tests/helpers/host-oracle.mjs
// 宿主真模块定位器 + session format v4 准入 oracle。
//
// 为什么要有它：tests/lib/hook.test.js 曾把 v4 准入四分支手抄一份当「回归测试」——规则变了它不会红，
// 还引用着过期行号。这里改为直接调用宿主真模块判定（与 ~/.dsh/cache/repro-v4-plugin-kind.mjs、
// verify-file-mount-v4-source-2026-12-02.mjs 同款写法）：驱动 omd 真实代码产出消息 → 喂宿主真准入。
//
// 宿主两道门都要过（实测不对称，缺一不可）：
//   - assertV4RowAdmission(row, known)：写期行准入（dsh-session-persistence-jsonl worker.cjs 活写器同款）。
//     它只拒绝 {kind:'plugin'} 退役包装——裸字符串 source 能过这一道。
//   - restoreReleasedV4Artifact(artifact, known)：恢复期准入（dispose/持久化与 Session 恢复同款）。
//     它对每个 user/message 跑 source()：对象、非空 kind、≠ 'plugin'——裸字符串在这里才炸。
// 只测第一道 = 把 wave-1 裸字符串缺陷放过去；只测第二道 = 漏掉写期行级拒绝。
//
// 定位顺序：DSH_HOST_ROOT 环境变量 → 全局 npm 前缀下 @deepseek-ai/dsh（Windows %APPDATA%\npm，
// 其余平台 `npm root -g`）→ 仓内 node_modules。宿主缺席时默认让测试**变红**（兼容性测试静默 skip
// 等于没有测试）；确无宿主的环境可显式 OMD_HOST_ORACLE=skip。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { resolveSeamsDir } from '../../scripts/lib/throwaway-profile.mjs'

export const ORACLE_SKIP_REQUESTED = process.env.OMD_HOST_ORACLE === 'skip'

/**
 * @deepseek-ai/dsh 包目录（或含它的 npm --prefix 前缀——预飞行用临时安装时直接指前缀更顺手）是否带 seam 树与 v4 准入模块。
 * seam 目录解析见 scripts/lib/throwaway-profile.mjs resolveSeamsDir（嵌套/平铺两种布局）。
 */
function isHostRoot(dir) {
  if (!existsSync(join(dir, 'package.json'))) return false
  try { resolveSeamsDir(dir); return true } catch { return false }
}

/** 定位已安装宿主根（@deepseek-ai/dsh 包目录）。 */
export function locateHostRoot() {
  const candidates = []
  if (process.env.DSH_HOST_ROOT) candidates.push(process.env.DSH_HOST_ROOT)
  if (process.platform === 'win32' && process.env.APPDATA)
    candidates.push(join(process.env.APPDATA, 'npm', 'node_modules', '@deepseek-ai', 'dsh'))
  try {
    // win32 下直接 spawn npm.cmd 会 EINVAL（Node 对 .cmd 无 shell 的 spawn 自 CVE-2024-27980 起拒绝）；
    // 不用 shell:true（Node 24 DEP0190 告警），改经 cmd.exe /d /s /c 执行一条固定命令串（无外部输入拼接）。
    // 失败不静默：写到 stderr（独立评审 2026-12-03：本机因 %APPDATA%\npm 候选先命中，掩盖了这条候选从未生效）。
    const r = process.platform === 'win32'
      ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm root -g'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
      : spawnSync('npm', ['root', '-g'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    if (r.status === 0 && r.stdout.trim()) candidates.push(join(r.stdout.trim(), '@deepseek-ai', 'dsh'))
    else process.stderr.write('WARNING [host-oracle] npm root -g 不可用（status=' + r.status + ' ' + (r.error?.code ?? '') + '）——跳过该候选\n')
  } catch (e) { process.stderr.write('WARNING [host-oracle] npm root -g 异常：' + (e?.message ?? e) + '——跳过该候选\n') }
  candidates.push(fileURLToPath(new URL('../../node_modules/@deepseek-ai/dsh', import.meta.url))) // URL.pathname 会百分号编码
  for (const dir of candidates) if (dir && isHostRoot(dir)) return dir
  throw new Error(`[host-oracle] 找不到已安装的 dsh 宿主（候选：${candidates.filter(Boolean).join(' | ')}）——兼容性测试需要真宿主模块；可用 DSH_HOST_ROOT 指定 @deepseek-ai/dsh 目录，或 OMD_HOST_ORACLE=skip 显式跳过`)
}

/** 宿主 seam 根（每个 seam 一个目录；嵌套/平铺布局皆可）。 */
export const seamsRoot = hostRoot => resolveSeamsDir(hostRoot)
/** 已安装宿主版本（@deepseek-ai/dsh package.json version）。 */
export const hostVersion = hostRoot => JSON.parse(readFileSync(join(hostRoot, 'package.json'), 'utf8')).version

/** 动态导入宿主树里的真模块（Node 解析从文件所在目录向上走，依赖天然落在宿主 node_modules）。 */
export const loadHostModule = (hostRoot, pkg, sub = 'lib/index.js') =>
  import(pathToFileURL(join(seamsRoot(hostRoot), pkg, sub)).href)

let cached = null

/**
 * 加载 v4 准入 oracle。
 * @returns {{ skip: true }} 当 OMD_HOST_ORACLE=skip；否则 {@link Oracle}；宿主缺席抛错。
 */
export async function loadV4Oracle() {
  if (cached) return cached
  if (ORACLE_SKIP_REQUESTED) return { skip: true }
  const root = locateHostRoot()
  const mod = await loadHostModule(root, 'dsh-session-format-v3-to-v4')
  const known = new Set([...mod.RELEASED_V3_EVENT_TYPES, 'user/message'])
  cached = new Oracle(root, mod, known)
  return cached
}

export class Oracle {
  constructor(root, mod, known) {
    this.skip = false
    this.root = root
    this.version = hostVersion(root)
    this.seams = seamsRoot(root)
    this.mod = mod
    this.known = known
  }

  /** 最小合法 v4 头（assertReleasedV4Header 闭集：version/id/createdAt/isSeeded/delegationDepth[+cwd]）。 */
  v4Header(cwd) {
    return { version: 4, id: 'session-oracle', createdAt: Date.now(), isSeeded: false, delegationDepth: 0, cwd }
  }

  /** 宿主活写器落盘的 user/message 行信封（实测形态：type/seq/time/data/surfaceOp）。 */
  userMessageRow(message, seq = 0) {
    return { type: 'user/message', seq, time: Date.now(), data: message, surfaceOp: 'append' }
  }

  /** 恢复期准入（restoreReleasedV4Artifact → assertV4MessageSources → source()）。 */
  restoreAdmits(rows, cwd = process.cwd()) {
    try {
      this.mod.restoreReleasedV4Artifact({ header: this.v4Header(cwd), inheritedEventCount: 0, events: rows }, this.known)
      return { ok: true }
    } catch (e) { return { ok: false, error: e } }
  }

  /** 写期行准入（worker.cjs 同款 assertV4RowAdmission）。 */
  rowAdmits(row) {
    try { this.mod.assertV4RowAdmission(row, this.known); return { ok: true } }
    catch (e) { return { ok: false, error: e } }
  }

  /** 两道门都过才算「omd 写入的每条会话消息都满足 v4 准入」。 */
  admits(message, cwd) {
    const row = this.userMessageRow(message)
    const rowGate = this.rowAdmits(row)
    const restoreGate = this.restoreAdmits([row], cwd)
    return { ok: rowGate.ok && restoreGate.ok, rowGate, restoreGate, row }
  }

  /** 断言形态：两道门都过，否则抛出宿主原话。 */
  mustAdmit(message, label, cwd) {
    const r = this.admits(message, cwd)
    if (!r.ok) {
      const which = !r.rowGate.ok ? 'row' : 'restore'
      throw new Error(`${label}：宿主 ${which} 准入拒绝——${(which === 'row' ? r.rowGate : r.restoreGate).error.message}`)
    }
    return r
  }
}
