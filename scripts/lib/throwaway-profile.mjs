// scripts/lib/throwaway-profile.mjs
// 两个真实轮次验证脚本（verify-host-turn / verify-cancel-e2e）共用的「一次性 profile」纪律，抽成可测模块。
// 起因（2026-12-03 独立评审 CRITICAL/HIGH）：早期版本里 `--test-profile web` 会让守卫走 die()→cleanup()，
// 而 cleanup 对 TEST=源 profile 做 rmSync——一次合理但错误的 flag 就抹掉 ~/.dsh/profiles/web。
// 纪律：① 守卫命中 → 不清理、硬退出；② cleanup 自身再钉一道「testDir 解析后 === sourceDir 即拒绝」；
//       ③ node_modules 若是链接（junction/symlink）先 rmdir 只删链接，绝不穿透到源 node_modules；
//       ④ 路径比较按 resolve 后、win32 下大小写无关。
import { existsSync, lstatSync, rmSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';

/** 调用方必须「不清理、直接退出」的致命错误（守卫命中）。 */
export class FatalError extends Error {}

const V4_MODULE = ['dsh-session-format-v3-to-v4', 'lib', 'index.js']
/**
 * 解析宿主 seam 目录（每个 seam 一个包）。两种安装布局都支持：
 *   - 嵌套（npm 全局安装的 dsh）：<dsh 包目录>/node_modules/@deepseek-ai
 *   - 平铺（npm --prefix 临时安装，预飞行用）：<prefix>/node_modules/@deepseek-ai
 * @param hostRoot @deepseek-ai/dsh 包目录
 * @returns seam 目录；两种布局都没有 v4 准入模块即 FatalError
 */
export function resolveSeamsDir(hostRoot) {
  const nested = join(hostRoot, 'node_modules', '@deepseek-ai')
  if (existsSync(join(nested, ...V4_MODULE))) return nested
  const flat = join(hostRoot, '..', '..', '@deepseek-ai')
  if (existsSync(join(flat, ...V4_MODULE))) return flat
  throw new FatalError('宿主 seam 目录不可解析（嵌套与平铺布局下都没有 dsh-session-format-v3-to-v4）：' + hostRoot)
}

/** 解析后比较；win32 下大小写无关（NTFS 不区分大小写）。 */
export function samePath(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length === 0 || b.length === 0) return false;
  const ra = resolve(a), rb = resolve(b);
  return process.platform === 'win32' ? ra.toLowerCase() === rb.toLowerCase() : ra === rb;
}

/** 单段安全名：首字符字母数字，其后仅字母数字 . _ -（显式拒绝 `.`、`..`、`a/b`、`a\\..`——朴素的 [^/\\]+ 会放过它们）。 */
export const SAFE_PROFILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** testDir 是否是 sourceDir 的祖先（含相等）；win32 下大小写无关。 */
export function isAncestorOrSelf(ancestorDir, dir) {
  if (typeof ancestorDir !== 'string' || typeof dir !== 'string' || ancestorDir.length === 0 || dir.length === 0) return false;
  const norm = p => { const r = resolve(p); return process.platform === 'win32' ? r.toLowerCase() : r; };
  const a = norm(ancestorDir), d = norm(dir);
  return d === a || d.startsWith(a.endsWith(sep) ? a : a + sep);
}

/** 守卫：一次性 profile 必须是单段安全名，且绝不能与源 profile 同名或解析到同一目录。抛 FatalError——调用方不得清理。 */
export function assertDistinctProfiles({ sourceName, testName, sourceDir, testDir }) {
  const name = String(testName);
  if (!SAFE_PROFILE_NAME.test(name))
    throw new FatalError('--test-profile 必须是单段安全名（字母数字开头，仅含字母数字 . _ -）：' + JSON.stringify(name));
  const sameName = String(sourceName).trim().toLowerCase() === name.trim().toLowerCase();
  if (sameName || samePath(sourceDir, testDir))
    throw new FatalError('--test-profile 不能与源 profile 相同（会删掉在跑的 profile）：' + name);
}

function isLink(p) { try { return lstatSync(p).isSymbolicLink() } catch { return false } }

/** 只杀自己起的子进程树（精确 PID），绝不按名字匹配。 */
export function killTree(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return;
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { encoding: 'utf8' });
    else process.kill(pid, 'SIGTERM');
  } catch { /* 已退出 */ }
}

/**
 * 清理一次性 profile 与临时工作区。永不触碰 sourceDir（双保险：即便调用方漏了守卫）。
 * @returns {{ skipped: string | null }} skipped 非空表示拒绝执行及原因。
 */
export function cleanupThrowaway({ sourceDir, testDir, workDir, pid }) {
  // 双保险：源目录缺席即拒绝；testDir 是源目录的祖先（含相等、含 ~/.dsh 这类穿越结果）即拒绝
  if (typeof sourceDir !== 'string' || sourceDir.length === 0) return { skipped: 'source-dir 缺席（拒绝清理）' };
  if (isAncestorOrSelf(testDir, sourceDir)) return { skipped: 'test-dir 是 source-dir 的祖先或同一目录（拒绝清理）' };
  killTree(pid);
  const nm = typeof testDir === 'string' ? join(testDir, 'node_modules') : null;
  if (nm && existsSync(nm) && isLink(nm)) {
    if (process.platform === 'win32') spawnSync('cmd', ['/c', 'rmdir', nm], { encoding: 'utf8' });
    else spawnSync('rm', [nm], { encoding: 'utf8' });
  }
  if (typeof testDir === 'string') rmSync(testDir, { recursive: true, force: true });
  if (typeof workDir === 'string' && !samePath(workDir, sourceDir)) rmSync(workDir, { recursive: true, force: true });
  return { skipped: null };
}

/** 脚本致命退出：守卫类错误不清理（传 null），其余清理后退出。 */
export function fatal(message, cleanupArgs) {
  console.error('FATAL ' + message);
  if (cleanupArgs) cleanupThrowaway(cleanupArgs);
  process.exit(2);
}
