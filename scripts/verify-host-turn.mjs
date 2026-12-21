// scripts/verify-host-turn.mjs
// 仓内启动验证入口（缺口 7）：对已安装宿主跑一次**真实轮次**，证明 omd 当前工作树的代码在真宿主上
//   ① 零 v4 准入报错；② 注入消息以 producer-owned kind 落进存档且每行过宿主真准入；③ 插件 pending 全部可解释；
//   ④ 不写模式状态（只走 review 行内指引路径，不碰 ~/.dsh/storages/oh_my_dsh.json）。
//
// 做法（复用本机 ~/.dsh/cache/verify-file-mount-v4-e2e-2026-12-02.mjs 样板，不另起一套）：建一次性 webtest profile
//（复制 web 的 patch 层 + node_modules **junction**；dsh.profile.bundles 把 @deepseek-ai/dsh-web-app 换成
// @deepseek-ai/dsh-headless），把 vault 的 SAKURA_API_KEY 导成环境变量跑一轮，再校验新存档。
// web profile 里 omd 以 link:D:/omd 安装 → 跑的就是当前工作树（含未提交改动）。
//
// 收尾铁律：必须先 `cmd /c rmdir <profile>\node_modules` 删 junction，再删目录——否则会误删 web profile 的真实 node_modules。
//
// 用法：node scripts/verify-host-turn.mjs [--profile web] [--test-profile webtest] [--keep] [--timeout-ms 300000]
//       [--allow-pending a,b,c]  额外允许的 pending 插件名（默认白名单 = headless 形态下无 webServer 的 web-only 插件）
// 退出码：0 全部 PASS；1 有 FAIL。日志落 ~/.dsh/cache/omd-verify-host-turn-<时间戳>.log。
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync, statSync, mkdtempSync } from 'node:fs'
import { join, basename } from 'node:path'
import { spawnSync } from 'node:child_process'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { FatalError, assertDistinctProfiles, cleanupThrowaway, fatal, resolveSeamsDir, ensureOmdInTestProfile, linkOwnNodeModules, readDefaultModel, withDefaultModel, readProviderModels, OMD_PKG } from './lib/throwaway-profile.mjs'
import { snapshotSourceProfile, sameSourceProfileSnapshot } from './lib/preflight-checks.mjs';

// ---- 参数 ----
const argv = process.argv.slice(2)
const flag = (name, dflt) => { const i = argv.indexOf('--' + name); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : dflt };
const HOME = process.env.USERPROFILE || process.env.HOME;
const SRC_PROFILE = flag('profile', 'web');
const TEST_PROFILE = flag('test-profile', 'webtest');
const KEEP = argv.includes('--keep');
const TIMEOUT_MS = Number(flag('timeout-ms', '300000'));
const DEFAULT_PENDING = ['ui-git-graph', 'better-sidebar', 'ssh-ops', 'remote-ssh', 'ds-harness-remote'];
const ALLOW_PENDING = new Set([...DEFAULT_PENDING, ...String(flag('allow-pending', '')).split(',').filter(Boolean)]);
const WEB = join(HOME, '.dsh', 'profiles', SRC_PROFILE);
const SOURCE_GUARD_ENTRIES = ['package.json', 'node_modules/@sakura12/oh-my-deepseekharness/package.json', 'node_modules/dsh-file-mount/lib/index.js'];
const sourceBefore = snapshotSourceProfile(WEB, SOURCE_GUARD_ENTRIES);
const TEST = join(HOME, '.dsh', 'profiles', TEST_PROFILE);
const HOST_ROOT = process.env.DSH_HOST_ROOT || join(HOME, 'AppData', 'Roaming', 'npm', 'node_modules', '@deepseek-ai', 'dsh');
const HOST = resolveSeamsDir(HOST_ROOT); // 嵌套（全局安装）与平铺（npm --prefix 临时安装，预飞行）两种布局都可
const DSH_BIN = join(HOST_ROOT, 'lib', 'bin.js');
const REPO = fileURLToPath(new URL('..', import.meta.url));
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const LOG = join(HOME, '.dsh', 'cache', 'omd-verify-host-turn-' + stamp + '.log');
const startedAt = Date.now();

let failures = 0;
function check(name, ok, detail) {
  if (ok) console.log('PASS  ' + name + (detail ? ' — ' + detail : ''));
  else { failures++; console.log('FAIL  ' + name + (detail ? ' — ' + detail : '')); }
}
let work = null // 临时工作区（建后赋值；清理统一走 scripts/lib/throwaway-profile.mjs）
const cleanupArgs = () => ({ sourceDir: WEB, testDir: TEST, workDir: work })
function die(msg) { fatal(msg, cleanupArgs()) } // 任何致命退出都先清一次性 profile（先 rmdir junction 再删目录）
process.on('uncaughtException', (e) => { console.error('FATAL uncaught:', e); cleanupThrowaway(cleanupArgs()); process.exit(2) })
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { cleanupThrowaway(cleanupArgs()); process.exit(130) })

// 守卫：一次性 profile 绝不能是源 profile——必须在任何文件系统改动之前；命中 → 不清理、硬退出（独立评审 CRITICAL）
try { assertDistinctProfiles({ sourceName: SRC_PROFILE, testName: TEST_PROFILE, sourceDir: WEB, testDir: TEST }) }
catch (e) { if (e instanceof FatalError) { console.error('FATAL ' + e.message); process.exit(2) } throw e }

if (!existsSync(DSH_BIN)) die('宿主 bin 不存在：' + DSH_BIN + '（可用 DSH_HOST_ROOT 指定 @deepseek-ai/dsh 目录）');
if (!existsSync(WEB)) die('源 profile 不存在：' + WEB);
const pkg = JSON.parse(readFileSync(join(WEB, 'package.json'), 'utf8'));

// ---- 1. 一次性 profile ----
if (existsSync(TEST)) cleanupThrowaway({ sourceDir: WEB, testDir: TEST, workDir: null }) // 残留清理（junction 先删链接）
mkdirSync(TEST, { recursive: true });
for (const file of ['cordis.patch.yml', 'cordis.yml', 'pnpm-workspace.yaml', 'compatibility.json']) {
  if (existsSync(join(WEB, file))) writeFileSync(join(TEST, file), readFileSync(join(WEB, file)));
}

// 默认路由凭据（2026-12-17）：宿主升级后 web profile 的默认模型换成 minimax-cn，而这里的凭据兜底只认 SAKURA_API_KEY。
// 该路由的密钥不在环境里时，只在「一次性 profile 的 patch」里把默认路由改到 sakura——不碰源 profile；有密钥则沿用用户的默认模型。
const GATE_MODEL = (() => { const ms = readProviderModels(readFileSync(join(TEST, 'cordis.patch.yml'), 'utf8'), 'sakura'); return ms.includes('glm-5.4') ? 'glm-5.4' : ms[0] })(); // 该 provider 真配置了的模型，不写死（k3 曾被 UNKNOWN_MODEL 打回）
const curModel = readDefaultModel(readFileSync(join(TEST, 'cordis.patch.yml'), 'utf8'));
if (curModel && curModel.provider !== 'sakura' && !process.env[curModel.provider.toUpperCase().replace(/[^A-Z0-9]/g, '_') + '_API_KEY']) {
  const swapped = withDefaultModel(readFileSync(join(TEST, 'cordis.patch.yml'), 'utf8'), 'sakura', GATE_MODEL);
  if (!swapped.ok) die('cordis.patch.yml 里找不到 agent-default-model 条目，无法切换默认路由');
  writeFileSync(join(TEST, 'cordis.patch.yml'), swapped.text);
  console.log('INFO  默认路由 ' + curModel.provider + '/' + curModel.model + ' 在本环境没有凭据：一次性 profile 本轮改用 sakura/' + GATE_MODEL);
}
const omd = ensureOmdInTestProfile({ sourceDir: WEB, pkg, repoRoot: REPO }); // 门不依赖「源 profile 恰好装着 omd」
if (omd.mode === 'source') check('源 profile ' + SRC_PROFILE + ' 以 link: 装着 omd（跑的是工作树代码）', /^link:/i.test(String(omd.sourceSpec)), String(omd.sourceSpec));
else console.log('INFO  源 profile 未装 omd（' + omd.sourceSpec + '）：一次性 profile 自带 node_modules 并 link 工作树 ' + REPO);
const testPkg = { ...omd.pkg, name: 'dsh-profile-' + TEST_PROFILE };
testPkg.dsh = { ...pkg.dsh, profile: { ...pkg.dsh?.profile, bundles: (omd.pkg.dsh?.profile?.bundles || []).map(b => b === '@deepseek-ai/dsh-web-app' ? '@deepseek-ai/dsh-headless' : b) } };
writeFileSync(join(TEST, 'package.json'), JSON.stringify(testPkg, null, 2));
if (omd.mode === 'source') {
  const mk = spawnSync('cmd', ['/c', 'mklink', '/J', join(TEST, 'node_modules'), join(WEB, 'node_modules')], { encoding: 'utf8' });
  if (!existsSync(join(TEST, 'node_modules', '@sakura12', 'oh-my-deepseekharness', 'package.json'))) die('junction 创建失败：' + (mk.stderr || mk.stdout));
} else {
  linkOwnNodeModules({ sourceDir: WEB, testDir: TEST, extras: [{ name: OMD_PKG, target: REPO }] });
  if (!existsSync(join(TEST, 'node_modules', ...OMD_PKG.split('/'), 'package.json'))) die('自带 node_modules 里没有 omd');
}
check('一次性 profile ' + TEST_PROFILE + ' 就绪（patch 层 + node_modules：' + (omd.mode === 'source' ? '整体 junction' : '源条目 junction + 工作树 omd') + '）', true);

// ---- 2. 凭据（进程内读 vault，绝不打印）----
let env = { ...process.env };
if (!env.SAKURA_API_KEY) {
  const { parseCredentialsDocument } = await import('file:///' + join(HOST, 'dsh-credentials-local', 'lib', 'index.js').replace(/\\/g, '/'));
  const doc = parseCredentialsDocument(readFileSync(join(HOME, '.dsh', '.credentials.yaml'), 'utf8'), '.credentials.yaml');
  const key = doc.refs.get('SAKURA_API_KEY');
  if (!key) die('SAKURA_API_KEY 既不在环境变量也不在 vault');
  env.SAKURA_API_KEY = key;
}

// ---- 3. 一次性工作区 + 真实轮次 ----
// 任务同时触发两类 producer 注入：omd keyword-hook（'code review' → 行内指引块，不写模式状态）
// 与 file-mount（read 工具结果 → 挂载上下文消息，kind plugin:file-mount）。
work = mkdtempSync(join(HOME, 'AppData', 'Local', 'Temp', 'omd-verify-host-'));
const target = join(work, 'SAMPLE.md');
writeFileSync(target, '# sample\n\n这是 omd 宿主启动验证的临时样本文件。\n第二行。\n第三行。\n');
const TASK = '帮我做个 code review：请用 read 工具读取 ' + target + ' 的第 1 到 5 行，然后用一行中文总结这个文件讲了什么。只做这一件事。';
console.log('== 运行真实轮次（headless，profile=' + TEST_PROFILE + '，cwd=' + work + '）…');
const run = spawnSync(process.execPath, [DSH_BIN, '--profile', TEST_PROFILE, TASK], { cwd: work, encoding: 'utf8', env, timeout: TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 });
const output = (run.stdout || '') + '\n' + (run.stderr || '');
writeFileSync(LOG, output);
console.log('== 日志：' + LOG);

const V4_ERROR = 'format v4 message requires a producer-owned source kind';
check('轮次无 v4 source-kind 报错', !output.includes(V4_ERROR));
check('轮次有模型输出（exit=' + run.status + '）', /\S/.test((run.stdout || '').trim()) && !/\b(UNKNOWN_MODEL|MISSING_CREDENTIAL|INVALID_CREDENTIAL)\b/.test(output)); // 报错文本不算输出（2026-12-17：UNKNOWN_MODEL 的回显曾让这条恒绿）
check('插件树无加载失败', !/plugin tree failed/.test(output));
const pendingBlock = (output.match(/did not activate([\s\S]*)/) || ['', ''])[1];
const pending = pendingBlock.split('\n').filter(l => l.includes('pending (waiting')).map(l => l.trim());
const unexpected = pending.filter(l => ![...ALLOW_PENDING].some(n => l.includes(n)));
check('"did not activate" 里每条 pending 都可解释', unexpected.length === 0, unexpected.join(' | ') || (pending.length + ' 条 web-only pending（headless 无 webServer，预期）'));
const hasPendingBlock = /did not activate/.test(output);
console.log('INFO  ' + (hasPendingBlock ? '宿主报告了 pending 条目' : '宿主未报告任何 did not activate 条目'));

// ---- 4. 新存档过宿主真准入（与 ~/.dsh/cache/scan-all-archives.mjs 同款：真头解码 + 逐行准入）----
const host = await import('file:///' + join(HOST, 'dsh-session-format-v3-to-v4', 'lib', 'index.js').replace(/\\/g, '/'));
function decode(file) {
  const buf = readFileSync(file);
  if (!file.endsWith('.zstd')) return buf.toString('utf8');
  const starts = [];
  for (let i = 0; i + 4 <= buf.length; i++) if (buf[i] === 0x28 && buf[i + 1] === 0xB5 && buf[i + 2] === 0x2F && buf[i + 3] === 0xFD) starts.push(i);
  starts.push(buf.length);
  const parts = [];
  for (let k = 0; k + 1 < starts.length; k++) parts.push(zlib.zstdDecompressSync(buf.subarray(starts[k], starts[k + 1])));
  return Buffer.concat(parts).toString('utf8');
}
const newest = [];
(function walk(dir) {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, ent.name);
    if (ent.isDirectory()) walk(p);
    else if (/^session\.v4\.jsonl(\.zstd)?$/.test(ent.name)) { const m = statSync(p).mtimeMs; if (m >= startedAt - 2000) newest.push({ p, m }); }
  }
})(join(HOME, '.dsh', 'sessions'));
newest.sort((a, b) => b.m - a.m);
const archive = newest[0];
if (!archive) {
  check('本轮写出了新 v4 存档', false, 'startedAt 之后无新 session.v4.jsonl*');
} else {
  const text = decode(archive.p);
  const lines = text.split('\n').filter(l => l.trim());
  const header = JSON.parse(lines[0]);
  let admitted = 0, admissionError = '';
  try { host.releasedV4SessionFormatCodec.decodeHeader(header); } catch (e) { admissionError = 'header: ' + e.message; }
  for (let i = 1; i < lines.length && !admissionError; i++) {
    try { host.assertV4RowAdmission(JSON.parse(lines[i])); admitted++; } catch (e) { admissionError = e.message; }
  }
  check('新存档 ' + basename(archive.p) + ' 每行过宿主 v4 行准入', admissionError === '', admissionError || admitted + ' 行');
  check('存档含 omd 注入（kind plugin:oh-my-dsh:keyword-hook + 行内指引块）', text.includes('plugin:oh-my-dsh:keyword-hook') && text.includes('[关键词指引: review]'));
  check('存档不含旧形态 oh-my-dsh:keyword-hook（本次代码只写新形态）', !text.includes('"kind":"oh-my-dsh:keyword-hook"'));
  check('存档含 read 工具调用（file-mount 注入路径同场）', text.includes('plugin:file-mount') || /"name":"read"/.test(text));
  // 不写模式状态：会话 id 不得出现在 omd 的 storage 域文件里（只读检查）
  const store = join(HOME, '.dsh', 'storages', 'oh_my_dsh.json');
  const storeText = existsSync(store) ? readFileSync(store, 'utf8') : '';
  check('omd 未写模式状态（review 指引路径零预写；storages/oh_my_dsh.json 不含本会话 id）', !storeText.includes(header.id));
  console.log('INFO  存档：' + archive.p);
}

// ---- 5. 收尾：先删 junction（rmdir），再删目录（统一走 cleanupThrowaway；--keep 只删 junction 保留目录）----
if (KEEP) { if (existsSync(join(TEST, 'node_modules'))) spawnSync('cmd', ['/c', 'rmdir', join(TEST, 'node_modules')], { encoding: 'utf8' }); rmSync(work, { recursive: true, force: true }) }
else cleanupThrowaway(cleanupArgs());
check('web profile 的真实 node_modules 完好（跑前跑后一个样；清理只删链接）', sameSourceProfileSnapshot(sourceBefore, snapshotSourceProfile(WEB, SOURCE_GUARD_ENTRIES)));
if (!KEEP) check('一次性 profile 已清理', !existsSync(TEST));

console.log(failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED');
process.exit(failures === 0 ? 0 : 1);
