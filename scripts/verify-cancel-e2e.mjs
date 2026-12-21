// scripts/verify-cancel-e2e.mjs
// /omd-cancel 对真宿主 goals 服务的真实轮次验证（lib/commands.js pauseGoalDirectly：命令层直接 goals.pause）.
//
// 为什么不跑 headless：dsh-headless 把任务文本直接 agent.followup（source kind user），不经 ctx.commands.execute，
// slash 命令永远到不了 /omd-cancel 的 handler。所以起一个**一次性** web 实例（--port 0 由 OS 选端口，不碰在跑的 3080），
// 经 /api RPC 驱动：session/create → autopilot 提示（要求先 create_goal 且不停下）→ 用宿主自己的 /goal 命令探测到
// "Status: active" → commands/execute '/omd-cancel' 一次 → 回显「goal：已暂停」→ /goal 复查 paused → 追问轮跑取消协议
// → 新存档每行过宿主 v4 行准入且含 plugin:oh-my-dsh:command-followup → 杀指定 PID 树 → 先 rmdir junction 再删目录。
//
// 0.2.2-rc.5 实测记下的契约（省得再考古）：
//   - `dsh web` 的 web 即 profile 选择器（= --profile web）；换 profile 写 `dsh --profile <name> --no-open --port 0`，无子命令；
//   - launch token 只打在 stdout（http://127.0.0.1:<port>/?token=…），/?token= 交换 303 + Set-Cookie；
//   - RPC 信封 POST /api/<method> {type:'client-request', rpcId, method, payload:{args}}，args 恒为具名对象；
//     session/create {request:{cwd,sessionId}} / session/prompt {request:{requestId,sessionId,mode,content,clientTimeZone}}；
//     commands/execute {agentId, line, submittedAttachments}（gateway/arguments-invalid 原话给出字段名）；
//   - 就绪信号用 /goal（kind:show）回显的 Status 行：goal 工具经 run_code/PTC 派发时不会出现 tool/call name=create_goal，
//     而协议文案里又有 create_goal 字样——扫会话页做子串匹配是假信号；也别让模型"停下等我"（它会在人类轮次自己 pause）。
//
// 用法：node scripts/verify-cancel-e2e.mjs [--profile web] [--test-profile webtest2] [--keep] [--ready-timeout-ms 240000]
// 退出码：0 全部 PASS；1 有 FAIL；2 启动致命（已清理）。日志 ~/.dsh/cache/omd-cancel-e2e-<时间戳>.{out,err}.log。
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync, statSync, mkdtempSync, openSync } from 'node:fs';
import { join, basename } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import zlib from 'node:zlib';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { FatalError, assertDistinctProfiles, cleanupThrowaway, killTree, fatal, resolveSeamsDir, ensureOmdInTestProfile, linkOwnNodeModules, readDefaultModel, withDefaultModel, readProviderModels, OMD_PKG } from './lib/throwaway-profile.mjs';
import { snapshotSourceProfile, sameSourceProfileSnapshot } from './lib/preflight-checks.mjs';

const argv = process.argv.slice(2);
const flag = (name, dflt) => { const i = argv.indexOf('--' + name); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : dflt; };
const HOME = process.env.USERPROFILE || process.env.HOME;
const SRC_PROFILE = flag('profile', 'web');
const TEST_PROFILE = flag('test-profile', 'webtest2');
const KEEP = argv.includes('--keep');
const READY_TIMEOUT_MS = Number(flag('ready-timeout-ms', '900000')); // 人类轮次可能很长（模型把多步塞进一个 run_code；2026-12-09 预飞行实测 >5 分钟）
const WEB = join(HOME, '.dsh', 'profiles', SRC_PROFILE);
const SOURCE_GUARD_ENTRIES = ['package.json', 'node_modules/@sakura12/oh-my-deepseekharness/package.json', 'node_modules/dsh-file-mount/lib/index.js'];
const sourceBefore = snapshotSourceProfile(WEB, SOURCE_GUARD_ENTRIES);
const TEST = join(HOME, '.dsh', 'profiles', TEST_PROFILE);
const HOST_ROOT = process.env.DSH_HOST_ROOT || join(HOME, 'AppData', 'Roaming', 'npm', 'node_modules', '@deepseek-ai', 'dsh');
const HOST = resolveSeamsDir(HOST_ROOT); // 嵌套（全局安装）与平铺（npm --prefix 临时安装，预飞行）两种布局都可
const DSH_BIN = join(HOST_ROOT, 'lib', 'bin.js');
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai';
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const OUT_LOG = join(HOME, '.dsh', 'cache', 'omd-cancel-e2e-' + stamp + '.out.log');
const ERR_LOG = join(HOME, '.dsh', 'cache', 'omd-cancel-e2e-' + stamp + '.err.log');
const startedAt = Date.now();
const V4_ERROR = 'format v4 message requires a producer-owned source kind';
let failures = 0, child = null, work = null;
const mask = s => String(s).replace(/token=[^\s"'&]+/g, 'token=***');
function check(name, ok, detail) { if (ok) console.log('PASS  ' + name + (detail ? ' — ' + detail : '')); else { failures++; console.log('FAIL  ' + name + (detail ? ' — ' + detail : '')); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cleanupArgs = () => ({ sourceDir: WEB, testDir: TEST, workDir: work, pid: child && child.exitCode === null ? child.pid : undefined }) // 已退出的 PID 不 taskkill（PID 复用窗口）
function die(msg) { fatal(msg, cleanupArgs()) } // 致命退出先清一次性 profile（killTree + 先 rmdir junction 再删目录）
process.on('uncaughtException', (e) => { console.error('FATAL uncaught:', e); cleanupThrowaway(cleanupArgs()); process.exit(2) })
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { cleanupThrowaway(cleanupArgs()); process.exit(130) })
// 守卫：一次性 profile 绝不能是源 profile——在任何文件系统改动之前；命中 → 不清理、硬退出。
// （旧版此处走 die()→cleanup()，而 cleanup 对 TEST=源 profile 做 rmSync——独立评审 CRITICAL，已复现；现由 scripts/lib/throwaway-profile.mjs 双保险）
try { assertDistinctProfiles({ sourceName: SRC_PROFILE, testName: TEST_PROFILE, sourceDir: WEB, testDir: TEST }) }
catch (e) { if (e instanceof FatalError) { console.error('FATAL ' + e.message); process.exit(2) } throw e }
if (!existsSync(DSH_BIN)) die('宿主 bin 不存在：' + DSH_BIN + '（可用 DSH_HOST_ROOT 指定）');
if (!existsSync(WEB)) die('源 profile 不存在：' + WEB);

// ---- 1. 一次性 profile：patch 层 + node_modules junction（保留 web-app，要的是 web 服务）----
cleanupThrowaway({ sourceDir: WEB, testDir: TEST, workDir: null }) // 清残留（junction 先删链接）
mkdirSync(TEST, { recursive: true });
for (const f of ['cordis.patch.yml', 'cordis.yml', 'pnpm-workspace.yaml', 'compatibility.json']) if (existsSync(join(WEB, f))) writeFileSync(join(TEST, f), readFileSync(join(WEB, f)));
const REPO = fileURLToPath(new URL('..', import.meta.url));
const pkg = JSON.parse(readFileSync(join(WEB, 'package.json'), 'utf8'));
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
writeFileSync(join(TEST, 'package.json'), JSON.stringify(testPkg, null, 2));
if (omd.mode === 'source') {
  const mk = spawnSync('cmd', ['/c', 'mklink', '/J', join(TEST, 'node_modules'), join(WEB, 'node_modules')], { encoding: 'utf8' });
  if (!existsSync(join(TEST, 'node_modules', '@sakura12', 'oh-my-deepseekharness', 'package.json'))) die('junction 创建失败：' + (mk.stderr || mk.stdout));
} else {
  linkOwnNodeModules({ sourceDir: WEB, testDir: TEST, extras: [{ name: OMD_PKG, target: REPO }] });
  if (!existsSync(join(TEST, 'node_modules', ...OMD_PKG.split('/'), 'package.json'))) die('自带 node_modules 里没有 omd');
}
check('一次性 profile ' + TEST_PROFILE + ' 就绪（patch 层 + node_modules：' + (omd.mode === 'source' ? '整体 junction' : '源条目 junction + 工作树 omd') + '）', true);
work = mkdtempSync(join(HOME, 'AppData', 'Local', 'Temp', 'omd-cancel-e2e-'));

// ---- 2. 凭据（进程内读 vault，绝不打印）+ 起 web 实例 ----
let env = { ...process.env };
if (!env.SAKURA_API_KEY) {
  const { parseCredentialsDocument } = await import('file:///' + join(HOST, 'dsh-credentials-local', 'lib', 'index.js').replace(/\\/g, '/'));
  const doc = parseCredentialsDocument(readFileSync(join(HOME, '.dsh', '.credentials.yaml'), 'utf8'), '.credentials.yaml');
  const key = doc.refs.get('SAKURA_API_KEY'); if (!key) die('SAKURA_API_KEY 既不在环境变量也不在 vault');
  env.SAKURA_API_KEY = key;
}
const outFd = openSync(OUT_LOG, 'a'), errFd = openSync(ERR_LOG, 'a');
child = spawn(process.execPath, [DSH_BIN, '--profile', TEST_PROFILE, '--no-open', '--port', '0'], { cwd: work, env, stdio: ['ignore', outFd, errFd] });
console.log('== 一次性实例 PID ' + child.pid + '（日志 ' + OUT_LOG + '）');
let origin = '', token = '';
for (let i = 0; i < 90; i++) {
  await sleep(1000);
  const t = existsSync(OUT_LOG) ? readFileSync(OUT_LOG, 'utf8') : '';
  const m = t.match(/http:\/\/127\.0\.0\.1:(\d+)\/\?token=([^\s"']+)/);
  if (m) { origin = 'http://127.0.0.1:' + m[1]; token = m[2]; break; }
  if (child.exitCode !== null) die('一次性实例提前退出 code=' + child.exitCode + '；见 ' + ERR_LOG);
}
if (!origin) die('90s 内未打印启动 URL；见 ' + OUT_LOG);
const boot = readFileSync(OUT_LOG, 'utf8');
check('一次性实例起来（端口 ' + origin.split(':').pop() + '），启动无 v4 报错、无插件树失败', !boot.includes(V4_ERROR) && !/plugin tree failed/.test(boot));

// ---- 3. 认证 + RPC ----
const auth = await fetch(origin + '/?token=' + token, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
const setCookie = auth.headers.getSetCookie?.()[0] ?? auth.headers.get('set-cookie');
if (auth.status !== 303 || !setCookie) die('launch token 交换失败 HTTP ' + auth.status);
const cookie = setCookie.split(';', 1)[0];
async function rpc(method, args) {
  const rpcId = randomUUID();
  const res = await fetch(origin + '/api/' + method, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ type: 'client-request', rpcId, method, payload: { args } }), signal: AbortSignal.timeout(120000) });
  const body = await res.text(); let e; try { e = JSON.parse(body); } catch { throw new Error(method + ' HTTP ' + res.status + ': ' + body.slice(0, 200)); }
  return e; // {type:'server-response', rpcId, result:{ok, value|error}}
}
async function must(method, args) { const e = await rpc(method, args); if (e?.result?.ok !== true) throw new Error(method + ' 失败: ' + JSON.stringify(e?.result?.error ?? e).slice(0, 400)); return e.result.value; }
async function command(line) { // 返回 {commandId, result:{kind,text}} | undefined（未匹配命令）
  const e = await rpc('commands/execute', { agentId: sessionId, line, submittedAttachments: [] });
  if (e?.result?.ok !== true) throw new Error('commands/execute ' + line + ' 失败: ' + JSON.stringify(e?.result?.error ?? e).slice(0, 300));
  return e.result.value;
}
const commandText = r => String(r?.result?.text ?? '');

const sessionId = 'session-' + randomUUID();
const created = await must('session/create', { request: { cwd: work, sessionId } });
check('session/create 建会话', typeof created?.sessionId === 'string', created?.sessionId);
const TASK = 'autopilot 模式：第一步先调用 create_goal 创建目标（objective=「分三步创建三个小文件并汇报」，max_goal_rounds=3），然后连续执行三步——用 write 创建 a.txt、b.txt、c.txt 各写两行文字——最后汇报。中途不要暂停 goal、不要调用 update_goal、不要停下来等我，一气做完。';
await must('session/prompt', { request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: TASK }], clientTimeZone: TZ } });
console.log('== autopilot 提示已发送');

// ---- 4. 就绪：先等人类轮次结束（turn/end），再看宿主 /goal 回显（真 goals 服务的权威读面）----
// 为什么要等 turn/end：/omd-cancel 的 goal 暂停在命令层**立即**执行。若人类轮次还在跑、模型把 create_goal 放在一个很长的
// run_code 末尾（2026-12-09 预飞行实测：goal 到存档第 213 行才建），过早发 /omd-cancel 会如实得到「当前会话无 goal」，
// 随后模型才建出 active goal——纯脚本竞态。goal 只能在人类轮次创建（requireDirectHuman），turn/end 后其状态即终态。
async function goalStatus() { try { return commandText(await command('/goal')); } catch { return ''; } }
async function waitHumanTurnEnd(budgetMs) {
  for (const until = Date.now() + budgetMs; Date.now() < until;) {
    await sleep(3000);
    let p = ''; try { p = await pageText(); } catch { continue; }
    if (/turn\/end/.test(p)) return true;
  }
  return false;
}
const turnEnded = await waitHumanTurnEnd(READY_TIMEOUT_MS);
check('人类轮次已结束（turn/end；goal 只能在人类轮次创建，之后状态即终态）', turnEnded);
const status = await goalStatus();
console.log('INFO  /goal 探测回显: ' + status.replace(/\n/g, ' | ').slice(0, 300));
check('目标已创建且处于 active（宿主 /goal 回显）', /Status: active/.test(status));

// ---- 5. /omd-cancel（人类轮次已结束，goal 状态终态；保留一次重试以防宿主异步落账）----
let cancelEcho = '';
for (let attempt = 1; attempt <= 2; attempt++) {
  cancelEcho = commandText(await command('/omd-cancel'));
  console.log('INFO  /omd-cancel 回显: ' + mask(cancelEcho).replace(/\n/g, ' | ').slice(0, 300));
  if (!/无 goal/.test(cancelEcho) || attempt === 2) break;
  await sleep(6000);
}
check('/omd-cancel 回显「goal：已暂停」（真宿主 goals.pause 路径）', /已暂停/.test(cancelEcho));
await sleep(1500);
const after = await goalStatus();
console.log('INFO  cancel 后 /goal 回显: ' + after.replace(/\n/g, ' | ').slice(0, 300));
check('cancel 后宿主 /goal 回显 Status: paused（goal 驱动模式已停）', /Status: paused/.test(after));

// ---- 6. 追问轮：等取消协议跑完（state_clear 落会话）----
async function pageText() {
  const p = await must('session/projections', { request: { sessionId } });
  if (p?.kind !== 'sequenced') return '';
  const page = await must('session/page', { request: { address: { kind: 'session', sessionId }, throughSeq: p.asOfSeq, maxMessages: 200 } });
  return JSON.stringify(page?.records ?? []);
}
let finalPage = '';
for (let i = 0; i < 30; i++) { await sleep(5000); try { finalPage = await pageText(); } catch {} if (/state_clear/.test(finalPage) && /turn\/end/.test(finalPage)) break; }
check('追问轮执行了取消协议（会话日志含 state_clear 调用）', /state_clear/.test(finalPage));
console.log('INFO  追问轮是否出现 update_goal 字样: ' + /"name":"update_goal"/.test(finalPage) + '（非人类轮次宿主会拒；文案已不指示）');

// ---- 7. 新存档过宿主行准入 + 含两种 omd kind + command/done 回显 ----
const host = await import('file:///' + join(HOST, 'dsh-session-format-v3-to-v4', 'lib', 'index.js').replace(/\\/g, '/'));
function decode(file) { const buf = readFileSync(file); if (!file.endsWith('.zstd')) return buf.toString('utf8'); const starts = []; for (let i = 0; i + 4 <= buf.length; i++) if (buf[i] === 0x28 && buf[i + 1] === 0xB5 && buf[i + 2] === 0x2F && buf[i + 3] === 0xFD) starts.push(i); starts.push(buf.length); return Buffer.concat(starts.slice(0, -1).map((s, k) => zlib.zstdDecompressSync(buf.subarray(starts[k], starts[k + 1])))).toString('utf8'); }
await must('session/projections', { request: { sessionId } }); // 让写器有机会 flush
await sleep(2000);
const newest = [];
(function walk(d) { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (/^session\.v4\.jsonl(\.zstd)?$/.test(e.name) && p.includes(sessionId)) newest.push({ p, m: statSync(p).mtimeMs }); } })(join(HOME, '.dsh', 'sessions'));
newest.sort((a, b) => b.m - a.m);
const archive = newest[0];
if (!archive) check('本会话写出了 v4 存档', false, sessionId);
else {
  const text = decode(archive.p); const lines = text.split('\n').filter(l => l.trim());
  let admitted = 0, admissionError = '';
  try { host.releasedV4SessionFormatCodec.decodeHeader(JSON.parse(lines[0])); } catch (e) { admissionError = 'header: ' + e.message; }
  for (let i = 1; i < lines.length && !admissionError; i++) { try { host.assertV4RowAdmission(JSON.parse(lines[i])); admitted++; } catch (e) { admissionError = e.message; } }
  check('存档 ' + basename(archive.p) + ' 每行过宿主 v4 行准入', admissionError === '', admissionError || admitted + ' 行');
  check('存档含 autopilot 激活块 kind plugin:oh-my-dsh:keyword-hook', text.includes('plugin:oh-my-dsh:keyword-hook'));
  check('存档含 /omd-cancel 追问 kind plugin:oh-my-dsh:command-followup（真宿主写器落盘）', text.includes('plugin:oh-my-dsh:command-followup'));
  check('存档 command/done 回显「goal：已暂停」', text.includes('已暂停'));
  check('存档不含旧形态 kind', !text.includes('"kind":"oh-my-dsh:keyword-hook"'));
  console.log('INFO  存档: ' + archive.p);
  const store = join(HOME, '.dsh', 'storages', 'oh_my_dsh.json'); const st = existsSync(store) ? readFileSync(store, 'utf8') : '';
  console.log('INFO  storages/oh_my_dsh.json 含本会话键: ' + st.includes(sessionId) + '（cancel 协议 state_clear 后应为 false）');
}

// ---- 8. 收尾：杀指定 PID 树，先删 junction 再删目录（--keep 只杀进程并删 junction、保留目录——与 verify-host-turn 同语义）----
if (KEEP && existsSync(join(TEST, 'node_modules'))) spawnSync('cmd', ['/c', 'rmdir', join(TEST, 'node_modules')], { encoding: 'utf8' })
if (KEEP) killTree(child && child.exitCode === null ? child.pid : undefined)
else cleanupThrowaway(cleanupArgs())
await sleep(1000);
check('一次性实例已停（PID ' + (child?.pid ?? '-') + '）', (() => { try { process.kill(child.pid, 0); return false; } catch { return true; } })());
check('源 profile 真实 node_modules 完好（跑前跑后一个样；清理只删链接）', sameSourceProfileSnapshot(sourceBefore, snapshotSourceProfile(WEB, SOURCE_GUARD_ENTRIES)));
if (!KEEP) check('一次性 profile 已清理', !existsSync(TEST));
console.log(failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED');
process.exit(failures === 0 ? 0 : 1);
