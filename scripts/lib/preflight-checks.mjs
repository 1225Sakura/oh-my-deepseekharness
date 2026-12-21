// scripts/lib/preflight-checks.mjs
// 预飞行/真实轮次门禁的纯函数：结构化 oracle 结果、argv 化 npm 调用、源 profile 前后快照。
// 从 spawn/IO 中拆出，便于单测负向路径且避免把测试夹具 stderr 误计为失败。
import { lstatSync, realpathSync } from 'node:fs';
import { join } from 'node:path';

/** 构造 argv 级 npm 调用：Windows 经 ComSpec + npm.cmd，余下参数保持独立 argv（含空格路径不被手工拼引号）。 */
export function buildNpmInvocation(args, { platform = process.platform, comspec = process.env.ComSpec } = {}) {
  if (!Array.isArray(args) || args.some((a) => typeof a !== 'string')) throw new TypeError('args 必须是 string[]');
  if (platform === 'win32') return { command: comspec || 'cmd.exe', args: ['/d', '/s', '/c', 'npm.cmd', ...args] };
  return { command: 'npm', args: [...args] };
}

/** 把 Vitest JSON reporter 报告转成门禁判定；不再扫描任意 stdout/stderr 文本（通过测试的 stderr 警告不是失败）。 */
export function summarizeVitestReport(report, exitStatus = 0) {
  const red = [];
  const suites = Array.isArray(report?.testResults) ? report.testResults : [];
  for (const suite of suites) {
    const suiteName = suite?.name ? String(suite.name) : '';
    const assertions = Array.isArray(suite?.assertionResults) ? suite.assertionResults : [];
    let failedInSuite = 0;
    for (const a of assertions) {
      if (a?.status !== 'failed') continue;
      failedInSuite++;
      const title = a.fullName || a.title || 'unnamed test';
      red.push(suiteName ? title + ' [' + suiteName + ']' : title);
    }
    if (suite?.status === 'failed' && failedInSuite === 0) {
      const msg = suite?.message ? String(suite.message).slice(0, 400) : 'suite failed without assertion detail';
      red.push((suiteName || 'suite') + ': ' + msg);
    }
  }
  if (report?.success !== true || exitStatus !== 0) {
    if (red.length === 0) red.push('oracle failed without failed test details (exit=' + exitStatus + ', success=' + report?.success + ')');
  }
  return {
    ok: red.length === 0,
    red,
    summary: 'Tests ' + (report?.numPassedTests ?? '?') + '/' + (report?.numTotalTests ?? '?') + ' passed, failed ' + (report?.numFailedTests ?? red.length) + ', success=' + report?.success,
  };
}

/** 记录源 profile 指定相对路径的存在/链接/大小/mtime；用于确认清理与临时运行没有改到源目录。 */
export function snapshotSourceProfile(sourceDir, entries) {
  if (!Array.isArray(entries) || entries.length === 0) return [];
  return entries.map((rel) => {
    const p = join(sourceDir, rel);
    try {
      const st = lstatSync(p);
      let real = null;
      try { real = realpathSync.native(p); } catch { try { real = realpathSync(p); } catch { real = null; } }
      return { path: rel, exists: true, link: st.isSymbolicLink(), real, size: st.size, mtimeMs: st.mtimeMs };
    } catch {
      return { path: rel, exists: false, link: false, real: null, size: null, mtimeMs: null };
    }
  });
}

export function sameSourceProfileSnapshot(before, after) {
  if (!Array.isArray(before) || !Array.isArray(after) || before.length !== after.length) return false;
  return before.every((b, i) => {
    const a = after[i];
    return Boolean(a) && b.path === a.path && b.exists === a.exists && b.link === a.link && b.real === a.real && b.size === a.size && b.mtimeMs === a.mtimeMs;
  });
}

