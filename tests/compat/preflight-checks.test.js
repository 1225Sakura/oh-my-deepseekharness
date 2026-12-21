import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, unlinkSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildNpmInvocation, summarizeVitestReport, snapshotSourceProfile, sameSourceProfileSnapshot } from '../../scripts/lib/preflight-checks.mjs';

describe('preflight-checks：npm argv、oracle 结构化结果、源 profile 快照', () => {
  it('buildNpmInvocation：Windows 经 ComSpec/npm.cmd，路径作为独立 argv 不被拼进命令串', () => {
    const args = ['install', '--prefix', 'C:\\tmp\\dsh preflight', '@deepseek-ai/dsh@0.3.0-rc.4'];
    const win = buildNpmInvocation(args, { platform: 'win32', comspec: 'C:\\Windows\\System32\\cmd.exe' });
    expect(win.command).toBe('C:\\Windows\\System32\\cmd.exe');
    expect(win.args.slice(0, 4)).toEqual(['/d', '/s', '/c', 'npm.cmd']);
    expect(win.args.slice(4)).toEqual(args);
    const posix = buildNpmInvocation(args, { platform: 'linux' });
    expect(posix).toEqual({ command: 'npm', args });
  });

  it('summarizeVitestReport：通过报告 + 0 退出为绿（不因测试名/日志里有 → 或 FAIL 字样误报）', () => {
    const report = { success: true, numPassedTests: 2, numTotalTests: 2, numFailedTests: 0, testResults: [
      { name: 'suite A', status: 'passed', assertionResults: [{ title: 'sourceDir 缺席 → 拒绝', status: 'passed' }] },
    ] };
    const out = summarizeVitestReport(report, 0);
    expect(out.ok).toBe(true);
    expect(out.red).toEqual([]);
    expect(out.summary).toContain('2/2 passed');
  });

  it('summarizeVitestReport：失败断言与失败 suite 都计入 red；非零退出即便 success=true 也红', () => {
    const report = { success: false, numPassedTests: 1, numTotalTests: 2, numFailedTests: 1, testResults: [
      { name: 'suite A', status: 'failed', assertionResults: [
        { fullName: 'suite A > fails', status: 'failed' },
        { fullName: 'suite A > passes', status: 'passed' },
      ] },
      { name: 'suite B', status: 'failed', message: 'load failed', assertionResults: [] },
    ] };
    const out = summarizeVitestReport(report, 1);
    expect(out.ok).toBe(false);
    expect(out.red.some((x) => x.includes('suite A > fails'))).toBe(true);
    expect(out.red.some((x) => x.includes('suite B') && x.includes('load failed'))).toBe(true);
    expect(summarizeVitestReport({ success: true, numPassedTests: 1, numTotalTests: 1, numFailedTests: 0, testResults: [] }, 1).ok).toBe(false);
    expect(summarizeVitestReport({ success: false, testResults: [] }, 0).ok).toBe(false);
  });

  it('snapshotSourceProfile：存在/缺失与变更可检测，不改源文件', () => {
    const dir = mkdtempSync(join(tmpdir(), 'omd-preflight-check-'));
    try {
      const file = join(dir, 'pkg.json');
      writeFileSync(file, '{}');
      const entries = ['pkg.json', 'missing.txt'];
      const before = snapshotSourceProfile(dir, entries);
      expect(before[0]).toMatchObject({ path: 'pkg.json', exists: true, link: false });
      expect(before[1]).toMatchObject({ path: 'missing.txt', exists: false });
      expect(sameSourceProfileSnapshot(before, snapshotSourceProfile(dir, entries))).toBe(true);
      writeFileSync(file, '{"changed":true}');
      expect(sameSourceProfileSnapshot(before, snapshotSourceProfile(dir, entries))).toBe(false);
      const afterChange = snapshotSourceProfile(dir, entries);
      unlinkSync(file);
      expect(sameSourceProfileSnapshot(afterChange, snapshotSourceProfile(dir, entries))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

