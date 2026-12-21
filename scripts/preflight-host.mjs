// scripts/preflight-host.mjs
// 宿主预飞行：对**尚未纳入支持范围**的 dsh 版本线，在临时目录装一份（不碰全局安装与 profile），
// 用宿主真模块 oracle + 三个真实轮次脚本给出精确的红/绿清单——通过后再放宽 engines（先证明再纳入）.
//
// 2026-12-09 首跑（0.2.3-alpha.4）实测要点，脚本已内置：
//   - npm 安装要两遍：`--legacy-peer-deps` 会漏掉 dsh 各包间精确互钉的 peer（dsh-error 等缺席 → oracle 整套加载失败），
//     第二遍 `--force` 把 peer 补齐；
//   - 临时安装是 npm 平铺布局（seam 在 <prefix>/node_modules/@deepseek-ai），与全局安装的嵌套布局不同——
//     DSH_HOST_ROOT 指 <prefix>/node_modules/@deepseek-ai/dsh，seam 解析由 resolveSeamsDir 兜两种布局；
//   - 宿主对 engines 不满足的插件会**整包跳过**（stdout: `skipping profile bundle ... incompatible ... requirements`），
//     所以真实轮次前要把工作树 package.json 的 engines.dsh 临时放宽为 `*`（finally 还原 + SIGINT/SIGTERM 处理器 + 'exit' 兜底，
//     全部走同一个**同步**还原函数，结束后逐字节核对——放宽态绝不留给工作树）；
//   - 边界如实：控制台 Ctrl+C 会触发处理器还原；`taskkill /F`（TerminateProcess）任何处理器都拦不住——下次启动若发现
//     engines.dsh 仍是星号会直接致命并要求 `git checkout -- package.json`；
//   - `--dir` 只接受专用目录（无 manifest，或 name 为 dsh-preflight / dsh-alpha-preflight），`--skip-install` 时 bin 缺席即致命；
//   - oracle 套件里只有 devDeps 钉死值那条对预飞行宿主「按设计不同线」，测试已区分（DSH_HOST_ROOT 存在即预飞行态）.
//
// 用法：node scripts/preflight-host.mjs --version 0.2.3-alpha.4 [--dir <安装目录>] [--skip-install] [--e2e]
//   默认只跑 oracle（npm test 全量，零模型消耗）；--e2e 追加三个真实轮次脚本（消耗数轮模型，约 10–15 分钟）.
// 退出码：0 全绿；1 有红；2 致命（已还原 engines）；130 真实轮次被 Ctrl+C 中断（未跑完，engines 已还原）。
import { existsSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url'; // URL.pathname 会百分号编码——仓路径含空格/非 ASCII 时直接 ENOENT
import { spawnSync } from 'node:child_process';
import { FatalError, fatal } from './lib/throwaway-profile.mjs';
import { buildNpmInvocation, summarizeVitestReport } from './lib/preflight-checks.mjs';

const argv = process.argv.slice(2);
const flag = (name, dflt) => { const i = argv.indexOf('--' + name); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : dflt; };
const VERSION = flag('version', '');
if (!VERSION) fatal('--version 必填（如 0.2.3-alpha.4）');
const DIR = flag('dir', join(process.env.USERPROFILE || process.env.HOME, 'AppData', 'Local', 'Temp', 'dsh-' + VERSION));
const SKIP_INSTALL = argv.includes('--skip-install');
const E2E = argv.includes('--e2e');
const REPO = fileURLToPath(new URL('..', import.meta.url));
const PKG = join(REPO, 'package.json');
const HOST_ROOT = join(DIR, 'node_modules', '@deepseek-ai', 'dsh');
const PKG_AT_START = readFileSync(PKG, 'utf8'); // 守卫基准：脚本开始前的工作树内容（开发者可能有合法的未提交改动，不以 git HEAD 为准）
// 启动守卫：上一轮预飞行若被硬杀（taskkill /F / TerminateProcess 任何处理器都拦不住），package.json 会留在放宽态——
// 此时绝不继续（继续会让末尾的「逐字节一致」核对把错误状态当基准放行），先让人还原。
const START_ENGINES = (() => { try { return JSON.parse(PKG_AT_START).engines?.dsh } catch { return null } })()
if (START_ENGINES === null) fatal('package.json 不可解析或缺少 engines.dsh——预飞行拒绝继续')
if (START_ENGINES === '*') fatal('package.json 的 engines.dsh 是星号：上一轮预飞行未还原（硬杀？）——先执行 git checkout -- package.json 再跑')
let red = [];
function run(cmd, env, opts = {}) {
  const r = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', cmd], { cwd: REPO, encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024, ...opts });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}
function runNpm(args, env) {
  const inv = buildNpmInvocation(args);
  const r = spawnSync(inv.command, inv.args, { cwd: REPO, encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024 });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

// ---- 1. 临时安装（两遍：peer-deps 先装主体，--force 补齐互钉的 peer）----
const BIN = join(HOST_ROOT, 'lib', 'bin.js')
const PJ = join(DIR, 'package.json')
// --dir 守卫：只在专用目录里安装（无 manifest，或 name === 'dsh-preflight'）。误指仓库/任意目录时
// `npm install --force --prefix` 会把 @deepseek-ai/dsh 写进别人的 package.json——独立评审 2026-12-09 LOW。
if (existsSync(PJ)) {
  let owner; try { owner = JSON.parse(readFileSync(PJ, 'utf8')).name } catch { owner = undefined }
  // 首跑（2026-12-09）建的目录叫 dsh-alpha-preflight，其后标准名 dsh-preflight——两种都认
  if (!/^dsh-(alpha-)?preflight$/.test(String(owner))) fatal('--dir 已有非预飞行 manifest（name=' + JSON.stringify(owner) + '）：拒绝在其中安装——换一个专用目录')
}
// --skip-install 名副其实：说跳过就绝不联网安装；bin 不在就显式致命（独立评审 2026-12-09 LOW）
if (SKIP_INSTALL && !existsSync(BIN)) fatal('--skip-install 但宿主 bin 不存在：' + BIN + '（去掉 --skip-install，或用 --dir 指向已装好的目录）')
if (!SKIP_INSTALL) {
  mkdirSync(DIR, { recursive: true });
  if (!existsSync(PJ)) writeFileSync(PJ, JSON.stringify({ name: 'dsh-preflight', private: true, version: VERSION }, null, 2));
  console.log('== 安装 @deepseek-ai/dsh@' + VERSION + ' → ' + DIR + '（两遍：主体 + peer）');
  for (const extra of ['--legacy-peer-deps', '--force']) {
    const r = runNpm(['install', '--prefix', DIR, '@deepseek-ai/dsh@' + VERSION, extra, '--no-audit', '--no-fund', '--loglevel=error'], {});
    if (r.code !== 0) fatal('npm install ' + extra + ' 失败（exit ' + r.code + '）：' + r.out.slice(-600));
  }
}
if (!existsSync(BIN)) fatal('宿主 bin 不存在：' + BIN);
console.log('== 预飞行宿主：' + HOST_ROOT);

// ---- 2. oracle 套件（不放宽 engines：contract 与包安装无关，只有真实轮次需要被宿主放行）----
// 结构化读取 Vitest JSON 报告：通过测试的 stderr 警告/测试名里的箭头符号不是失败（2026-12-21 预飞假红教训）。
const ORACLE_JSON = join(DIR, 'vitest-oracle.json');
try { rmSync(ORACLE_JSON, { force: true }); } catch { /* 首次运行无旧报告 */ }
const oracleRun = spawnSync(process.execPath, [join(REPO, 'node_modules', 'vitest', 'vitest.mjs'), 'run', 'tests/compat', 'tests/lib/delegate-contract.test.js', 'tests/package-peer-range.test.js', '--reporter=json', '--outputFile', ORACLE_JSON], { cwd: REPO, encoding: 'utf8', env: { ...process.env, DSH_HOST_ROOT: HOST_ROOT }, maxBuffer: 64 * 1024 * 1024 });
const oracleOut = (oracleRun.stdout || '') + (oracleRun.stderr || '');
let oracleSummary = '无报告';
try {
  const report = JSON.parse(readFileSync(ORACLE_JSON, 'utf8'));
  const verdict = summarizeVitestReport(report, oracleRun.status);
  oracleSummary = verdict.summary;
  red.push(...verdict.red);
} catch (e) {
  red.push('oracle 报告不可读（exit=' + oracleRun.status + '）：' + String(e?.message ?? e) + ' / ' + oracleOut.slice(-500));
}
console.log('== oracle（含对预飞行宿主的范围断言）: ' + oracleSummary);
for (const l of red) console.log('RED  ' + l);
const oracleRed = red.length;
red = [];

// ---- 3. 真实轮次（临时放宽 engines.dsh 为 *，finally 还原并核对）----
let e2eRed = 0;
let interrupted = false // --e2e 途中被 Ctrl+C：未跑完，退出码 130，不得被当成全绿
// engines 临时放宽的还原：**同步**函数（writeFileSync），三条路径共用——finally、SIGINT/SIGTERM 处理器、'exit' 兜底。
// 独立评审 2026-12-09 MEDIUM：Windows 控制台 Ctrl+C 同时打到父进程与 spawnSync 子脚本，父进程默认处置直接终止，
// finally 不执行——package.json 会留在 "dsh": "*"，engines 闸门对所有用户失效。信号下必须由处理器显式还原。
let PKG_WIDENED = null // 非空 = 当前处于放宽态，内容为应写回的原文
function restoreEngines() {
  if (PKG_WIDENED === null) return
  const original = PKG_WIDENED
  PKG_WIDENED = null
  try { writeFileSync(PKG, original) } catch (e) { console.error('FATAL engines 还原失败：' + (e?.message ?? e)); process.exit(2) }
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { restoreEngines(); process.exit(130) })
process.on('exit', () => { if (PKG_WIDENED !== null) restoreEngines() }) // 兜底：任何未走 finally 的退出
if (E2E) {
  const original = readFileSync(PKG, 'utf8');
  const pkgObj = JSON.parse(original);
  const widened = original.replace('"dsh": "' + pkgObj.engines.dsh + '"', '"dsh": "*"');
  if (widened === original) fatal('package.json 里找不到 engines.dsh 字面值，拒绝继续（未做任何修改）');
  try {
    PKG_WIDENED = original
    writeFileSync(PKG, widened)
    console.log('== 已临时放宽 engines.dsh 为 *（finally / 信号 / exit 三路必还原）');
    for (const s of ['verify-host-turn.mjs', 'verify-cancel-e2e.mjs', 'verify-delegate-e2e.mjs']) {
      console.log('\n---- ' + s + ' on ' + VERSION + ' ----');
      const r = run('node scripts/' + s + ' --allow-pending "modsearch,thinking-effort,git-graph,context,vision-router,plugin-git-workflow,dsh-context,better-sidebar,file-mount,dshmarket,dsh-ssh-ops"', { DSH_HOST_ROOT: HOST_ROOT });
      for (const l of r.out.split('\n')) if (/^(PASS|FAIL|INFO|FATAL|==)/.test(l)) console.log(l);
      const fails = r.out.split('\n').filter(l => /^FAIL/.test(l));
      e2eRed += fails.length;
      for (const l of fails) red.push(s + ': ' + l);
      // 被中断（Ctrl+C：子脚本处理器 130；Windows 控制台退出码 0xC000013A = 3221226058）或致命（2）即停——
      // spawnSync 跑在私有 loop 上，父进程的信号处理器要到同步模块体结束才运行，不 break 会接着起下一个脚本。
      // 两种情况都计红：脚本没跑完就不是「全绿」（独立评审 2026-12-09 LOW：中断后曾以退出码 0 收尾）。
      if (r.code === 130 || r.code === 3221226058) { interrupted = true; e2eRed++; red.push(s + ': 被中断（exit ' + r.code + '）——未跑完'); console.log('== 子脚本被中断（exit ' + r.code + '）：停止后续脚本'); break }
      if (r.code === 2) { e2eRed++; red.push(s + ': 致命退出（exit 2，见上方 FATAL）'); break }
    }
  } finally {
    restoreEngines()
    const restored = readFileSync(PKG, 'utf8') === original;
    console.log('\n== engines.dsh 已还原: ' + restored + '（' + JSON.parse(readFileSync(PKG, 'utf8')).engines.dsh + '）');
    if (!restored) { console.error('FATAL engines 还原失败——请用 git diff package.json 核对'); process.exit(2) }
  }
}
// ---- 4. 结论 ----
if (readFileSync(PKG, 'utf8') !== PKG_AT_START) { console.error('FATAL package.json 在预飞行后与开始前不一致（engines 还原失败）——请用 git diff package.json 核对'); process.exit(2); }
console.log('== package.json 与预飞行开始前逐字节一致');
console.log('\n== 预飞行结论 @' + VERSION + ': oracle 红 ' + oracleRed + '，真实轮次红 ' + e2eRed + (interrupted ? '——真实轮次被中断，未跑完，不可据此纳入 engines' : e2eRed ? '' : '（--e2e 未开时为 0）'));
for (const l of red) console.log('RED  ' + l);
process.exit(interrupted ? 130 : oracleRed + e2eRed === 0 ? 0 : 1);
