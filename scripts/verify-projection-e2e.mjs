// scripts/verify-projection-e2e.mjs
// 插件自注册会话投影的真实宿主验证（hud-cockpit 计划 P0.1 的 Go/No-Go 门；P3 落地后作为「投影注册还活着」的守卫）。
//
// 为什么需要它：hud-cockpit 计划 Phase 3 要让 omd 像 dsh-context 那样注册自己的会话投影（omdActivity）。
// 契约上 @deepseek-ai/dsh-session-projection 允许任何插件经 ctx.sessionProjections.register(definition) 注册
// （index.d.ts:202/212），但「第三方插件在真宿主上注册后客户端读得到」只有实测能证明。
//
// 做法：一次性 web 实例（--port 0，不碰在跑的 3080）→ 一次性 profile 自带 node_modules 真实目录，里面是对源 profile
// 各顶层条目的 junction + 一个探针插件包 omd-probe（注册 omdProbe 投影：折叠会话事件计数，带 wire）→ 经 /api RPC
// session/create 建会话 → 读探针的回环证据路由 + 官方读面 session/projections → 校验注册成功且客户端可见 → 杀指定
// PID 树 → 先 rmdir 自己建的每个 junction（并确认无重解析点残留）再删目录（scripts/lib/throwaway-profile.mjs）。
// 不跑模型轮次、不读凭据。启动/RPC 契约见 verify-cancel-e2e.mjs 头注。
//
// 收尾纪律：所有退出路径（成功 / die / 信号 / uncaught）都先删自己建的 junction，再确认一次性 profile 的 node_modules
// 下没有重解析点，才允许递归删除——否则硬退出、不清理。被硬杀（SIGKILL，如 taskkill /F）时清理代码不会运行：会留下指向
// 源 profile node_modules 的 junction（只是链接），下次运行只删链接本身。--keep 保留 profile 目录、日志与工作目录以便排查，
// 但依赖 junction 已全部摘除——留下的 profile 不可直接运行。
//
// 用法：node scripts/verify-projection-e2e.mjs [--profile web] [--test-profile webprobe] [--keep] [--ready-timeout-ms 120000]
// 退出码：0 全部 PASS；1 有 FAIL；2 启动致命（已清理）。日志 ~/.dsh/cache/omd-projection-e2e-<时间戳>.{out,err}.log。
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync, lstatSync, mkdtempSync, openSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { FatalError, assertDistinctProfiles, cleanupThrowaway, killTree, fatal, resolveSeamsDir } from './lib/throwaway-profile.mjs';

// 探针插件源码（在一次性 profile 的 node_modules 里落成 omd-probe/index.js）
const PROBE_SOURCE = "// 探针插件：注册一个带 wire 的会话投影；证据写进 config.evidencePath 指定的文件（不依赖路由是否注册成功），并尽力注册回环路由。\nimport { z } from 'zod';\nimport { writeFileSync } from 'node:fs';\nexport const name = 'omd-probe';\nexport const inject = ['sessionProjections', 'webServer'];\nconst State = z.object({ count: z.number(), types: z.record(z.string(), z.number()) });\nconst View = z.object({ count: z.number(), types: z.record(z.string(), z.number()) });\nexport function apply(ctx, config) {\n  const evidence = { registered: false, key: 'omdProbe', error: null, routeError: null, since: null, disposed: false, sawEventTypes: [] };\n  const flush = () => { try { if (config && config.evidencePath) writeFileSync(config.evidencePath, JSON.stringify(evidence, null, 1)); } catch { /* 证据写盘失败只能靠路由 */ } };\n  flush();\n  try {\n    const web = ctx.webServer ?? (typeof ctx.get === 'function' ? ctx.get('webServer') : undefined);\n    web.register({ kind: 'exact', path: '/omd-probe/evidence.json', handler: async (req, res) => { const body = JSON.stringify(evidence); res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(body); } });\n  } catch (e) { evidence.routeError = String((e && e.message) || e); flush(); }\n  const pending = Promise.resolve().then(() => ctx.sessionProjections.register({\n    key: 'omdProbe', stateSchema: State, stateVersion: 1,\n    init: () => ({ count: 0, types: {} }),\n    apply: (state, event) => { const t = String((event && event.type) || '?'); if (evidence.sawEventTypes.length < 40) evidence.sawEventTypes.push(t); const types = Object.assign({}, state.types); types[t] = (types[t] || 0) + 1; return { count: state.count + 1, types }; },\n    wire: { viewSchema: View, view: (s) => ({ count: s.count, types: s.types }), summary: false },\n  }));\n  ctx.effect(() => () => { pending.then((h) => h.dispose()).then(() => { evidence.disposed = true; flush(); }, () => {}); }, 'omd-probe: projection');\n  pending.then(() => { evidence.registered = true; evidence.since = new Date().toISOString(); }, (e) => { evidence.error = String((e && e.stack) || e).slice(0, 600); });\n  pending.then(flush, flush);\n}\n";

const argv = process.argv.slice(2);
const flag = (name, dflt) => { const i = argv.indexOf('--' + name); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : dflt; };
const HOME = process.env.USERPROFILE || process.env.HOME;
const SRC_PROFILE = flag('profile', 'web');
const TEST_PROFILE = flag('test-profile', 'webprobe');
const KEEP = argv.includes('--keep');
const READY_TIMEOUT_MS = Number(flag('ready-timeout-ms', '120000'));
const WEB = join(HOME, '.dsh', 'profiles', SRC_PROFILE);
const TEST = join(HOME, '.dsh', 'profiles', TEST_PROFILE);
const HOST_ROOT = process.env.DSH_HOST_ROOT || join(HOME, 'AppData', 'Roaming', 'npm', 'node_modules', '@deepseek-ai', 'dsh');
const HOST = resolveSeamsDir(HOST_ROOT); // 嵌套（全局安装）与平铺（npm --prefix 临时安装）两种布局都可
const DSH_BIN = join(HOST_ROOT, 'lib', 'bin.js');
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const OUT_LOG = join(HOME, '.dsh', 'cache', 'omd-projection-e2e-' + stamp + '.out.log');
const ERR_LOG = join(HOME, '.dsh', 'cache', 'omd-projection-e2e-' + stamp + '.err.log');
const PROBE_PKG = 'omd-probe';
const PROBE_KEY = 'omdProbe';
let failures = 0, child = null, work = null;
const junctions = [];
function check(name, ok, detail) { if (ok) console.log('PASS  ' + name + (detail ? ' — ' + detail : '')); else { failures++; console.log('FAIL  ' + name + (detail ? ' — ' + detail : '')); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
function rmdirLink(p) { // 只删链接本身；返回是否已不存在
  try {
    if (!lstatSync(p).isSymbolicLink()) return false;
    const r = spawnSync('cmd', ['/c', 'rmdir', p], { encoding: 'utf8' });
    return r.status === 0 && !existsSync(p);
  } catch { return true; /* 已不存在 */ }
}
function stopOwnInstance() { // 摘 junction 之前先停自己起的实例：链接删不掉往往正是因为实例还开着句柄（独立评审 2026-12-12 LOW）
  if (!child || child.exitCode !== null) return;
  killTree(child.pid);
  const cell = new Int32Array(new SharedArrayBuffer(4));
  for (let i = 0; i < 40 && child.exitCode === null; i++) Atomics.wait(cell, 0, 0, 250); // 同步等待至多 10s
}
function removeOwnJunctions() { // 先 rmdir 自己建的 junction（只删链接，不穿透）——清理纪律③；删不掉的留在名单里，交给 assertNoReparse
  const stuck = [];
  for (const j of junctions) if (!rmdirLink(j)) stuck.push(j);
  junctions.length = 0;
  junctions.push(...stuck);
}
function clearStaleProfile() { // 启动时清上次（可能被硬杀）留下的 profile：先摘 node_modules 顶层的链接，再过同一道闸，才允许递归删
  const nm = join(TEST, 'node_modules');
  if (existsSync(nm)) for (const e of readdirSync(nm)) rmdirLink(join(nm, e.name));
  assertNoReparse();
}
function assertNoReparse() { // 任何递归删除之前的同一道闸：目录里若还有重解析点就拒绝（不清理、硬退出）
  const nm = join(TEST, 'node_modules');
  const left = existsSync(nm) ? reparsePointsUnder(nm) : [];
  if (left.length) { stopOwnInstance(); console.error('FATAL 清理前仍发现重解析点，拒绝递归删除（不清理、硬退出；实例已按精确 PID 停掉）：' + left.slice(0, 5).join(', ')); process.exit(2) }
}
function reparsePointsUnder(dir) { // 目录下是否还有重解析点（junction/symlink）——有就不许递归删
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    try { if (lstatSync(p).isSymbolicLink()) out.push(p); else if (e.isDirectory()) out.push(...reparsePointsUnder(p)); } catch { /* 已消失 */ }
  }
  return out;
}
const cleanupArgs = () => ({ sourceDir: WEB, testDir: TEST, workDir: work, pid: child && child.exitCode === null ? child.pid : undefined }); // 已退出的 PID 不 taskkill（PID 复用窗口）
function die(msg) { stopOwnInstance(); removeOwnJunctions(); assertNoReparse(); fatal(msg, cleanupArgs()) } // 致命退出：先停实例，再摘链接，过同一道重解析点复查
process.on('uncaughtException', (e) => { console.error('FATAL uncaught:', e); stopOwnInstance(); removeOwnJunctions(); assertNoReparse(); cleanupThrowaway(cleanupArgs()); process.exit(2) })
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopOwnInstance(); removeOwnJunctions(); assertNoReparse(); cleanupThrowaway(cleanupArgs()); process.exit(130) })
// 守卫：一次性 profile 绝不能是源 profile——在任何文件系统改动之前；命中 → 不清理、硬退出。
try { assertDistinctProfiles({ sourceName: SRC_PROFILE, testName: TEST_PROFILE, sourceDir: WEB, testDir: TEST }) }
catch (e) { if (e instanceof FatalError) { console.error('FATAL ' + e.message); process.exit(2) } throw e }
if (!existsSync(DSH_BIN)) die('宿主 bin 不存在：' + DSH_BIN + '（可用 DSH_HOST_ROOT 指定）');
if (!existsSync(WEB)) die('源 profile 不存在：' + WEB);

// ---- 1. 一次性 profile：patch 层 + 自带 node_modules（源 profile 各顶层条目的 junction + 探针包）----
clearStaleProfile(); // 清残留：先摘链接、过重解析点闸，再删
cleanupThrowaway({ sourceDir: WEB, testDir: TEST, workDir: null })
mkdirSync(TEST, { recursive: true });
for (const f of ['cordis.patch.yml', 'cordis.yml', 'pnpm-workspace.yaml', 'compatibility.json']) if (existsSync(join(WEB, f))) writeFileSync(join(TEST, f), readFileSync(join(WEB, f)));
const pkg = JSON.parse(readFileSync(join(WEB, 'package.json'), 'utf8'));
writeFileSync(join(TEST, 'package.json'), JSON.stringify({ ...pkg, name: 'dsh-profile-' + TEST_PROFILE }, null, 2));
const srcModules = join(WEB, 'node_modules'), testModules = join(TEST, 'node_modules');
mkdirSync(testModules, { recursive: true });
let linked = 0;
for (const e of readdirSync(srcModules, { withFileTypes: true })) {
  if (!e.isDirectory() || e.name === PROBE_PKG) continue; // 顶层文件（.modules.yaml 等）不参与解析；探针名留给自己
  const link = join(testModules, e.name);
  const r = spawnSync('cmd', ['/c', 'mklink', '/J', link, join(srcModules, e.name)], { encoding: 'utf8' });
  if (r.status !== 0) die('junction 创建失败：' + e.name + ' — ' + String(r.stderr || '').slice(0, 200));
  junctions.push(link); linked++;
}
const hasZod = existsSync(join(testModules, 'zod', 'package.json'));
check('一次性 profile 的 node_modules 就位（' + linked + ' 个顶层条目 junction，源 profile 不动）', linked > 50 && hasZod, 'zod=' + hasZod);
work = mkdtempSync(join(HOME, 'AppData', 'Local', 'Temp', 'omd-projection-e2e-'));
const EVIDENCE = join(work, 'omd-probe-evidence.json');
mkdirSync(join(testModules, PROBE_PKG));
writeFileSync(join(testModules, PROBE_PKG, 'package.json'), JSON.stringify({ name: PROBE_PKG, version: '0.0.0', type: 'module', main: 'index.js' }, null, 2));
writeFileSync(join(testModules, PROBE_PKG, 'index.js'), PROBE_SOURCE);
appendFileSync(join(TEST, 'cordis.patch.yml'), '\n- insert:\n    - id: omd-probe\n      name: \'' + PROBE_PKG + '\'\n      config:\n        evidencePath: \'' + EVIDENCE.replace(/'/g, '\'\'') + '\'\n', 'utf8'); // 插入条目（PatchOptions.insert；按 id 覆盖的写法对未知 id 会被静默跳过——仓内 verify-delegate-e2e 头注的教训）

// ---- 2. 起 web 实例（不读凭据、不跑模型）----
const outFd = openSync(OUT_LOG, 'a'), errFd = openSync(ERR_LOG, 'a');
child = spawn(process.execPath, [DSH_BIN, '--profile', TEST_PROFILE, '--no-open', '--port', '0'], { cwd: work, env: { ...process.env }, stdio: ['ignore', outFd, errFd] });
console.log('== 一次性实例 PID ' + child.pid + '（日志 ' + OUT_LOG + '）');
let origin = '', token = '';
for (let i = 0; i < Math.ceil(READY_TIMEOUT_MS / 1000); i++) {
  await sleep(1000);
  const t = existsSync(OUT_LOG) ? readFileSync(OUT_LOG, 'utf8') : '';
  const m = t.match(/http:\/\/127\.0\.0\.1:(\d+)\/\?token=([^\s"']+)/);
  if (m) { origin = 'http://127.0.0.1:' + m[1]; token = m[2]; break; }
  if (child.exitCode !== null) die('一次性实例提前退出 code=' + child.exitCode + '；见 ' + ERR_LOG);
}
if (!origin) die('未在 ' + READY_TIMEOUT_MS + 'ms 内打印启动 URL；见 ' + OUT_LOG);
const boot = readFileSync(OUT_LOG, 'utf8'), bootErr = existsSync(ERR_LOG) ? readFileSync(ERR_LOG, 'utf8') : '';
check('一次性实例起来（端口 ' + origin.split(':').pop() + '），插件树无失败', !/plugin tree failed/.test(boot + bootErr), (/plugin tree failed[^\n]*/.exec(boot + bootErr) || [''])[0].slice(0, 160));

// ---- 3. 证据：探针路由 + 官方读面 ----
const auth = await fetch(origin + '/?token=' + token, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
const setCookie = auth.headers.getSetCookie?.()[0] ?? auth.headers.get('set-cookie');
if (auth.status !== 303 || !setCookie) die('launch token 交换失败 HTTP ' + auth.status);
const cookie = setCookie.split(';', 1)[0];
async function rpc(method, args) {
  const rpcId = randomUUID();
  const res = await fetch(origin + '/api/' + method, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ type: 'client-request', rpcId, method, payload: { args } }), signal: AbortSignal.timeout(30000) });
  const body = await res.text(); let e; try { e = JSON.parse(body); } catch { throw new Error(method + ' HTTP ' + res.status + ': ' + body.slice(0, 200)); }
  return e; // {type:'server-response', rpcId, result:{ok, value|error}}
}
async function must(method, args) { const e = await rpc(method, args); if (e?.result?.ok !== true) throw new Error(method + ' 失败: ' + JSON.stringify(e?.result?.error ?? e).slice(0, 400)); return e.result.value; }
async function readEvidence(label) { // 文件优先（不依赖路由注册成功）；路由作为旁证，且不盲目解析
  let file = null; try { file = JSON.parse(readFileSync(EVIDENCE, 'utf8')); } catch { /* 尚未写出 */ }
  let route = null; try { const r = await fetch(origin + '/omd-probe/evidence.json', { signal: AbortSignal.timeout(15000) }); const text = await r.text(); route = r.status === 200 && text ? JSON.parse(text) : { httpStatus: r.status, body: text.slice(0, 120) }; } catch (e) { route = { fetchError: String(e.message).slice(0, 160) }; }
  console.log('INFO  ' + label + ' 证据：文件=' + (file ? 'ok' : '无') + ' 路由=' + JSON.stringify(route).slice(0, 200));
  return file ?? (route && route.registered !== undefined ? route : {});
}
const ev = await readEvidence('apply 后');
check('探针插件 apply 被调用且 register 已 resolve（第三方插件可在真宿主注册会话投影）', ev.registered === true, JSON.stringify({ error: ev.error, routeError: ev.routeError }));
if (ev.error) check('register 无错误', false, String(ev.error));
const sessionId = 'session-' + randomUUID();
const created = await must('session/create', { request: { cwd: work, sessionId } });
check('session/create 建会话', typeof created?.sessionId === 'string', created?.sessionId);
const snapDefault = await must('session/projections', { request: { sessionId } });
console.log('INFO  session/projections（默认键集）: kind=' + snapDefault?.kind + ' keys=' + JSON.stringify(Object.keys(snapDefault?.values ?? {})).slice(0, 300));
let snap = snapDefault;
if (!snapDefault?.values || !(PROBE_KEY in snapDefault.values)) {
  try { snap = await must('session/projections', { request: { sessionId, keys: [PROBE_KEY] } }); console.log('INFO  显式 keys 读取: ' + JSON.stringify(Object.keys(snap?.values ?? {}))); }
  catch (e) { console.log('INFO  显式 keys 读取不可用: ' + String(e.message).slice(0, 160)); }
}
const mine = snap?.values?.[PROBE_KEY];
check('官方读面 session/projections 里能读到 ' + PROBE_KEY + '（带 wire 的插件投影对客户端可见）', mine != null && typeof mine === 'object' && typeof mine.count === 'number', JSON.stringify(mine));
check('折叠真的跑过会话事件（count ≥ 1）', typeof mine?.count === 'number' && mine.count >= 1, 'count=' + mine?.count + ' types=' + JSON.stringify(mine?.types ?? {}).slice(0, 200));
const ev2 = await readEvidence('会话创建后');
check('投影注册在会话创建后仍存活（未被框架移除）', ev2.registered === true && !ev2.disposed, JSON.stringify(ev2));
// hud-cockpit P3：一次性 profile 里装着 omd（link: 工作树代码）——omd 自己注册的 omdActivity 也必须对客户端可见
const snapAll = await must('session/projections', { request: { sessionId } });
const activity = snapAll?.values?.omdActivity;
check('omd 自身注册的 omdActivity 投影在官方读面可见（HUD 活动时间线的数据源）', activity != null && typeof activity === 'object' && Array.isArray(activity.turns) && Array.isArray(activity.recent), JSON.stringify(activity).slice(0, 200));

// ---- 4. 收尾：杀指定 PID 树 → 先删自己建的 junction → 确认无重解析点 → 删目录 ----
killTree(child.pid);
for (let i = 0; i < 40 && child.exitCode === null; i++) await sleep(250);
removeOwnJunctions();
assertNoReparse();
const nm = join(TEST, 'node_modules');
if (!KEEP) { rmSync(nm, { recursive: true, force: true }); cleanupThrowaway({ sourceDir: WEB, testDir: TEST, workDir: work }); }
if (work && !KEEP) { try { rmSync(work, { recursive: true, force: true }); } catch { /* 工作目录清理失败不阻断结论 */ } }
console.log(failures ? ('RESULT  ' + failures + ' FAIL') : 'RESULT  ALL PASS');
process.exit(failures ? 1 : 0);
