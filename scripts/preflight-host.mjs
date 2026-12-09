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
//     所以真实轮次前要把工作树 package.json 的 engines.dsh 临时放宽为 `*`（finally 必还原，并核对还原结果）；
//   - oracle 套件里只有 devDeps 钉死值那条对预飞行宿主「按设计不同线」，测试已区分（DSH_HOST_ROOT 存在即预飞行态）.
//
// 用法：node scripts/preflight-host.mjs --version 0.2.3-alpha.4 [--dir <安装目录>] [--skip-install] [--e2e]
//   默认只跑 oracle（npm test 全量，零模型消耗）；--e2e 追加三个真实轮次脚本（消耗数轮模型，约 10–15 分钟）.
// 退出码：0 全绿；1 有红；2 致命（已还原 engines）。
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { FatalError, fatal } from './lib/throwaway-profile.mjs';

const argv = process.argv.slice(2);
const flag = (name, dflt) => { const i = argv.indexOf('--' + name); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : dflt; };
const VERSION = flag('version', '');
if (!VERSION) fatal('--version 必填（如 0.2.3-alpha.4）');
const DIR = flag('dir', join(process.env.USERPROFILE || process.env.HOME, 'AppData', 'Local', 'Temp', 'dsh-' + VERSION));
const SKIP_INSTALL = argv.includes('--skip-install');
const E2E = argv.includes('--e2e');
const REPO = resolve(new URL('..', import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:)/, ''));
const PKG = join(REPO, 'package.json');
const HOST_ROOT = join(DIR, 'node_modules', '@deepseek-ai', 'dsh');
const PKG_AT_START = readFileSync(PKG, 'utf8'); // 守卫基准：脚本开始前的工作树内容（开发者可能有合法的未提交改动，不以 git HEAD 为准）
let red = [];
function run(cmd, env, opts = {}) {
  const r = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', cmd], { cwd: REPO, encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024, ...opts });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

// ---- 1. 临时安装（两遍：peer-deps 先装主体，--force 补齐互钉的 peer）----
if (!SKIP_INSTALL || !existsSync(join(HOST_ROOT, 'lib', 'bin.js'))) {
  mkdirSync(DIR, { recursive: true });
  const pj = join(DIR, 'package.json');
  if (!existsSync(pj)) writeFileSync(pj, JSON.stringify({ name: 'dsh-preflight', private: true, version: VERSION }, null, 2));
  console.log('== 安装 @deepseek-ai/dsh@' + VERSION + ' → ' + DIR + '（两遍：主体 + peer）');
  for (const extra of ['--legacy-peer-deps', '--force']) {
    const r = run('npm install --prefix "' + DIR + '" "@deepseek-ai/dsh@' + VERSION + '" ' + extra + ' --no-audit --no-fund --loglevel=error', {});
    if (r.code !== 0) fatal('npm install ' + extra + ' 失败（exit ' + r.code + '）：' + r.out.slice(-600));
  }
}
if (!existsSync(join(HOST_ROOT, 'lib', 'bin.js'))) fatal('宿主 bin 不存在：' + join(HOST_ROOT, 'lib', 'bin.js'));
console.log('== 预飞行宿主：' + HOST_ROOT);

// ---- 2. oracle 套件（不放宽 engines：contract 与包安装无关，只有真实轮次需要被宿主放行）----
const oracle = run('npx vitest run tests/compat tests/lib/delegate-contract.test.js tests/package-peer-range.test.js', { DSH_HOST_ROOT: HOST_ROOT });
const oracleLines = oracle.out.split('\n');
for (const l of oracleLines) if (/^\s+×|FAIL|→/.test(l)) red.push(l.trim());
const summary = oracleLines.filter(l => /Test Files|Tests /.test(l)).map(l => l.trim());
console.log('== oracle（含对预飞行宿主的范围断言）: ' + summary.join(' | '));
for (const l of red) console.log('RED  ' + l);
const oracleRed = red.length;
red = [];

// ---- 3. 真实轮次（临时放宽 engines.dsh 为 *，finally 还原并核对）----
let e2eRed = 0;
if (E2E) {
  const original = readFileSync(PKG, 'utf8');
  const pkgObj = JSON.parse(original);
  const widened = original.replace('"dsh": "' + pkgObj.engines.dsh + '"', '"dsh": "*"');
  if (widened === original) fatal('package.json 里找不到 engines.dsh 字面值，拒绝继续（未做任何修改）');
  try {
    writeFileSync(PKG, widened);
    console.log('== 已临时放宽 engines.dsh 为 *（预飞行结束必还原）');
    for (const s of ['verify-host-turn.mjs', 'verify-cancel-e2e.mjs', 'verify-delegate-e2e.mjs']) {
      console.log('\n---- ' + s + ' on ' + VERSION + ' ----');
      const r = run('node scripts/' + s + ' --allow-pending "modsearch,thinking-effort,git-graph,context,vision-router,plugin-git-workflow,dsh-context,better-sidebar,file-mount,dshmarket,dsh-ssh-ops"', { DSH_HOST_ROOT: HOST_ROOT });
      for (const l of r.out.split('\n')) if (/^(PASS|FAIL|INFO|FATAL|==)/.test(l)) console.log(l);
      const fails = r.out.split('\n').filter(l => /^FAIL/.test(l));
      e2eRed += fails.length;
      for (const l of fails) red.push(s + ': ' + l);
      if (r.code === 2) break; // 致命（脚本已自行清理）
    }
  } finally {
    writeFileSync(PKG, original);
    const restored = readFileSync(PKG, 'utf8') === original;
    console.log('\n== engines.dsh 已还原: ' + restored + '（' + JSON.parse(readFileSync(PKG, 'utf8')).engines.dsh + '）');
    if (!restored) { console.error('FATAL engines 还原失败——请用 git checkout -- package.json 核对'); process.exit(2); }
  }
}

// ---- 4. 结论 ----
if (readFileSync(PKG, 'utf8') !== PKG_AT_START) { console.error('FATAL package.json 在预飞行后与开始前不一致（engines 还原失败）——请用 git diff package.json 核对'); process.exit(2); }
console.log('== package.json 与预飞行开始前逐字节一致');
console.log('\n== 预飞行结论 @' + VERSION + ': oracle 红 ' + oracleRed + '，真实轮次红 ' + e2eRed + (e2eRed ? '' : '（--e2e 未开时为 0）'));
for (const l of red) console.log('RED  ' + l);
process.exit(oracleRed + e2eRed === 0 ? 0 : 1);
