// scripts/verify-delegate-e2e.mjs
// omd_delegate 对真宿主 dsh-subagent 服务的真实轮次验证（lib/delegate.js：扁平 startActivation spec → 子代理真实返回）.
//
// 为什么需要它：0.9.0 把 startActivation 的 prompt/parent/agentOptions/maxDepth 嵌进了 request:{}（误读
// `SubagentActivationSpec extends Omit<SubagentStartRequest,…>`），宿主首行读 spec.parent.id 直接 TypeError——
// omd_delegate 自 0.9.0 起在真宿主上**完全不可用**，而单测 stub 同样写错、一直绿。只有让模型真的调用一次工具、
// 让真宿主 dsh-subagent 真的起一个子代理，才能证明派发链路活着（2026-12-03 实测修复后 DELEGATE-OK）。
//
// 做法：一次性 web 实例（--port 0，不碰在跑的 3080）→ /api RPC session/create + session/prompt，提示模型**直接调用**
// omd_delegate（不经 run_code 包裹）→ 等会话页出现子代理返回/失败特征 → 校验无 TypeError/UNAUTHORIZED、含
// omd_delegate 调用、子代理文本、[routing] dispatch= 路由日志 → 父存档每行过宿主 v4 行准入 → 杀指定 PID 树 →
// 先 rmdir junction 再删目录（scripts/lib/throwaway-profile.mjs）。启动/RPC 契约见 verify-cancel-e2e.mjs 头注。
//
// 用法：node scripts/verify-delegate-e2e.mjs [--profile web] [--test-profile webtest3] [--keep] [--effort <reasoningEffort id>] [--ready-timeout-ms 300000]
//   --effort：在一次性 profile 的 patch 副本里给 omd 配 tierEffort.low=<id>（web profile 不碰），验证只配档位的派发被真 provider 接受
// 退出码：0 全部 PASS；1 有 FAIL；2 启动致命（已清理）。日志 ~/.dsh/cache/omd-delegate-e2e-<时间戳>.{out,err}.log。
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync, statSync, mkdtempSync, openSync, appendFileSync } from 'node:fs';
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
const TEST_PROFILE = flag('test-profile', 'webtest3');
const KEEP = argv.includes('--keep');
const EFFORT = flag('effort', ''); // --effort <id>：一次性 profile 里给 omd 配 tierEffort.low=<id>，验证只配档位的派发
const READY_TIMEOUT_MS = Number(flag('ready-timeout-ms', '300000'));
const WEB = join(HOME, '.dsh', 'profiles', SRC_PROFILE);
const SOURCE_GUARD_ENTRIES = ['package.json', 'node_modules/@sakura12/oh-my-deepseekharness/package.json', 'node_modules/dsh-file-mount/lib/index.js'];
const sourceBefore = snapshotSourceProfile(WEB, SOURCE_GUARD_ENTRIES);
const TEST = join(HOME, '.dsh', 'profiles', TEST_PROFILE);
const HOST_ROOT = process.env.DSH_HOST_ROOT || join(HOME, 'AppData', 'Roaming', 'npm', 'node_modules', '@deepseek-ai', 'dsh');
const HOST = resolveSeamsDir(HOST_ROOT); // 嵌套（全局安装）与平铺（npm --prefix 临时安装，预飞行）两种布局都可
const DSH_BIN = join(HOST_ROOT, 'lib', 'bin.js');
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai';
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const OUT_LOG = join(HOME, '.dsh', 'cache', 'omd-delegate-e2e-' + stamp + '.out.log');
const ERR_LOG = join(HOME, '.dsh', 'cache', 'omd-delegate-e2e-' + stamp + '.err.log');
const startedAt = Date.now();
const V4_ERROR = 'format v4 message requires a producer-owned source kind';
let failures = 0, child = null, work = null;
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
if (EFFORT) { // 只改一次性 profile 的 patch 副本（web profile 不碰）：id-targeted 覆盖 omd Config
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(EFFORT)) die('--effort 只接受 [A-Za-z0-9_-]{1,32}：' + JSON.stringify(EFFORT));
  // 条目 id 以 omd 自己的 bundle patch 为准（cordis.patch.yml：id: oh-my-dsh）——用包名当 id 会被宿主静默跳过（patch: entry not found）
  // 宿主 applyPatches 对同 id 条目的 config 是**整键替换**（target[key] = value，无深合并）：源 profile 若已配置 omd，
  // 这里追加的第二条会在一次性 profile 里取代那整份 config（language/tiers/defend…）——只影响验证保真度，如实告警。
  const OMD_ENTRY = /^-\s*id:\s*["']?oh-my-dsh["']?\s*$/m
  if (existsSync(join(TEST, 'cordis.patch.yml')) && OMD_ENTRY.test(readFileSync(join(TEST, 'cordis.patch.yml'), 'utf8'))) // 源 profile 没有该文件时下方 appendFileSync 会新建
    console.log('WARNING  源 profile 的 patch 已有 oh-my-dsh 条目：宿主对同 id 的 config 整键替换，本次一次性 profile 里 omd 其余 Config 会被这一条 tierEffort 取代（验证保真度受影响）');
  appendFileSync(join(TEST, 'cordis.patch.yml'), '\n- id: oh-my-dsh\n  name: \'@sakura12/oh-my-deepseekharness\'\n  config:\n    tierEffort:\n      low: ' + EFFORT + '\n', 'utf8');
}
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
work = mkdtempSync(join(HOME, 'AppData', 'Local', 'Temp', 'omd-delegate-e2e-'));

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

// ---- 4. 让模型直接调用 omd_delegate（不经 run_code 包裹）----
const TASK = '请直接调用 omd_delegate 工具做一次连通性冒烟：description="冒烟"，prompt="不要使用任何工具，只回复一行：DELEGATE-OK"，role="omd-agent-explore"，tier="low"，name="smoke-1"。拿到结果后把工具返回的 logLine 与 text 原样贴出来。必须直接调用 omd_delegate 工具本身，不要用 run_code 包裹。';
await must('session/prompt', { request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: TASK }], clientTimeZone: TZ } });
console.log('== 提示已发送（等待模型调用 omd_delegate）');
async function pageText() {
  const p = await must('session/projections', { request: { sessionId } });
  if (p?.kind !== 'sequenced') return '';
  const page = await must('session/page', { request: { address: { kind: 'session', sessionId }, throughSeq: p.asOfSeq, maxMessages: 200 } });
  return JSON.stringify(page?.records ?? []);
}
const BAD = /Cannot read properties of undefined|子代理启动失败|requires the exact live parent agent|无兼容派发 API|子代理执行失败|子代理异常结束/;
let page = '';
for (const until = Date.now() + READY_TIMEOUT_MS; Date.now() < until;) {
  await sleep(5000);
  try { page = await pageText(); } catch { continue; }
  if ((/DELEGATE-OK|smoke-1/.test(page) || BAD.test(page)) && /turn\/end/.test(page)) break;
}
const bad = BAD.test(page);
check('omd_delegate 在真宿主上派发成功（无 TypeError / UNAUTHORIZED / 无兼容 API / 执行失败）', !bad, bad ? (page.match(/.{0,80}(Cannot read properties|子代理启动失败|exact live parent|无兼容派发 API|子代理执行失败|子代理异常结束).{0,120}/)?.[0] ?? '') : '');
check('会话日志含 omd_delegate 工具调用', /omd_delegate/.test(page));
// 必须是工具结果里的 text（提示词本身含字面量 DELEGATE-OK，裸子串匹配会把失败轮误判为通过）
console.log('INFO  页面里 omd_delegate 工具结果的 JSON 形状：' + (page.includes(String.raw`\"text\": \"DELEGATE-OK\"`) ? '可抽取（直接调用）' : '不可抽取（父模型用 run_code 包着调）——改以子会话存档为准，见下'));
check('路由日志行 [routing] dispatch= 回传（tier 钳制/fallback 审计同源）', /\[routing\] dispatch=/.test(page));
if (EFFORT) check('tierEffort 生效：路由日志行带 effort=' + EFFORT + '（只配档位经 agentOptions.reasoningEffort 下发，真 in-process provider 接受）', page.includes('effort=' + EFFORT));
check('子代理目录事件出现（subagent/catalog：宿主 dsh-subagent 真的建了子会话）', /subagent\/catalog/.test(page));
console.log('INFO  子代理事件: ' + ((page.match(/"type":"subagent\/[a-z-]+"/g) || []).slice(0, 6).join(' ')));

// ---- 5. 父存档过宿主行准入 ----
const host = await import('file:///' + join(HOST, 'dsh-session-format-v3-to-v4', 'lib', 'index.js').replace(/\\/g, '/'));
function decode(file) { const buf = readFileSync(file); if (!file.endsWith('.zstd')) return buf.toString('utf8'); const starts = []; for (let i = 0; i + 4 <= buf.length; i++) if (buf[i] === 0x28 && buf[i + 1] === 0xB5 && buf[i + 2] === 0x2F && buf[i + 3] === 0xFD) starts.push(i); starts.push(buf.length); return Buffer.concat(starts.slice(0, -1).map((s, k) => zlib.zstdDecompressSync(buf.subarray(starts[k], starts[k + 1])))).toString('utf8'); }
await sleep(2000);
const newest = [];
(function walk(d) { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (/^session\.v4\.jsonl(\.zstd)?$/.test(e.name) && p.includes(sessionId)) newest.push({ p, m: statSync(p).mtimeMs }); } })(join(HOME, '.dsh', 'sessions'));
const archive = newest[0];
if (!archive) check('父会话写出了 v4 存档', false, sessionId);
else {
  const lines = decode(archive.p).split('\n').filter(l => l.trim());
  let admitted = 0, err = '';
  try { host.releasedV4SessionFormatCodec.decodeHeader(JSON.parse(lines[0])); } catch (e) { err = 'header: ' + e.message; }
  for (let i = 1; i < lines.length && !err; i++) { try { host.assertV4RowAdmission(JSON.parse(lines[i])); admitted++; } catch (e) { err = e.message; } }
  check('父存档 ' + basename(archive.p) + ' 每行过宿主 v4 行准入', err === '', err || admitted + ' 行');
  console.log('INFO  存档: ' + archive.p);
  // 子会话存档为准（评审 2026-12-17：父模型若用 run_code 包着调 omd_delegate，工具结果不会以 JSON 形状出现在页里——
  // 抽取依赖父模型怎么打印，重跑就可能红；子代理两次其实都一字不差回了 DELEGATE-OK）。同一工作区 slug 下除父会话外的会话目录 = 子会话。
  const sibDir = join(archive.p, '..', '..');
  let childReply = null;
  for (const name of readdirSync(sibDir)) {
    if (name === sessionId) continue;
    for (const f of readdirSync(join(sibDir, name))) if (/^session\.v4\.jsonl(\.zstd)?$/.test(f)) {
      try {
        const msgs = decode(join(sibDir, name, f)).split('\n').filter(l => l.trim()).map(l => { try { return JSON.parse(l) } catch { return null } }).filter(m => m && m.type === 'assistant/message');
        const text = ((msgs.at(-1)?.data?.message?.content) || []).filter(x => x && x.type === 'text').map(x => x.text).join('').trim();
        if (text) childReply = text;
      } catch { /* 别的存档读不了：跳过 */ }
    }
  }
  check('子代理返回 DELEGATE-OK（以子会话存档最后一条助手文本为准，不受父模型打印格式影响）', childReply === 'DELEGATE-OK', JSON.stringify(childReply && childReply.slice(0, 80)));
}

// ---- 6. 收尾：杀指定 PID 树，先删 junction 再删目录 ----
if (KEEP) { if (existsSync(join(TEST, 'node_modules'))) spawnSync('cmd', ['/c', 'rmdir', join(TEST, 'node_modules')], { encoding: 'utf8' }); killTree(child && child.exitCode === null ? child.pid : undefined) }
else cleanupThrowaway(cleanupArgs())
await sleep(1000);
check('一次性实例已停（PID ' + (child?.pid ?? '-') + '）', (() => { try { process.kill(child.pid, 0); return false; } catch { return true; } })());
check('源 profile 真实 node_modules 完好（跑前跑后一个样；清理只删链接）', sameSourceProfileSnapshot(sourceBefore, snapshotSourceProfile(WEB, SOURCE_GUARD_ENTRIES)));
if (!KEEP) check('一次性 profile 已清理', !existsSync(TEST));
console.log(failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED');
process.exit(failures === 0 ? 0 : 1);
