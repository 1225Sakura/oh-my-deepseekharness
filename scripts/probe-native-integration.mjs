// scripts/probe-native-integration.mjs
// 只读原生能力探测：在一次性 web profile 上观察 root 会话 Team 模式开/关时的 team_task_* 可见性，
// 以及进入 Plan 模式后的 exit_plan_mode 可见性 / 文件编辑工具（apply_patch/edit/write）。
// 不修改源 profile、不改全局宿主、不写业务状态；只创建/清理 own temp profile 与临时工作目录。
//
// 用法：node scripts/probe-native-integration.mjs [--host-root <dsh package dir>] [--label <name>] [--out <json>] [--profile web] [--ready-timeout-ms 180000]
// 退出码：0 所有断言符合预期；1 有不符合项；2 致命（环境/启动，已清理）。
import { readFileSync, writeFileSync, mkdirSync, existsSync, mkdtempSync, openSync, appendFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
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
const BASE_TEST = flag('test-profile', 'omdprobe');
const READY_TIMEOUT_MS = Number(flag('ready-timeout-ms', '180000'));
const OUT_JSON = flag('out', '');
const WEB = join(HOME, '.dsh', 'profiles', SRC_PROFILE);
const SOURCE_GUARD_ENTRIES = ['package.json', 'node_modules/@sakura12/oh-my-deepseekharness/package.json', 'node_modules/dsh-file-mount/lib/index.js'];
const sourceBefore = snapshotSourceProfile(WEB, SOURCE_GUARD_ENTRIES);
const HOST_ROOT = flag('host-root', process.env.DSH_HOST_ROOT || join(HOME, 'AppData', 'Roaming', 'npm', 'node_modules', '@deepseek-ai', 'dsh'));
const DSH_BIN = join(HOST_ROOT, 'lib', 'bin.js');
const HOST_VERSION = (() => { try { return JSON.parse(readFileSync(join(HOST_ROOT, 'package.json'), 'utf8')).version; } catch { return 'unknown'; } })();
const LABEL = flag('label', 'dsh-' + HOST_VERSION);
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai';
const V4_ERROR = 'format v4 message requires a producer-owned source kind';
let failures = 0;
function check(name, ok, detail) { if (ok) console.log('PASS  ' + name + (detail ? ' — ' + detail : '')); else { failures++; console.log('FAIL  ' + name + (detail ? ' — ' + detail : '')); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const TEAM_TOOLS = ['team_task_create', 'team_task_get', 'team_task_list', 'team_task_update'];
const summary = { label: LABEL, hostVersion: HOST_VERSION, hostRoot: HOST_ROOT, fetchedAt: new Date().toISOString(), variants: {} };

if (!existsSync(DSH_BIN)) fatal('宿主 bin 不存在：' + DSH_BIN + '（用 --host-root 指定 @deepseek-ai/dsh 目录）', null);
if (!existsSync(WEB)) fatal('源 profile 不存在：' + WEB, null);
let seamDir;
try { seamDir = resolveSeamsDir(HOST_ROOT); } catch (e) { fatal(e.message, null); }

async function startInstance({ suffix, teamOn, state }) {
  const testName = BASE_TEST + suffix;
  const TEST = join(HOME, '.dsh', 'profiles', testName);
  const work = mkdtempSync(join(HOME, 'AppData', 'Local', 'Temp', 'omd-native-probe-'));
  let child = null;
  const cleanupArgs = () => ({ sourceDir: WEB, testDir: TEST, workDir: work, pid: child && child.exitCode === null ? child.pid : undefined });
  state.cleanupArgs = cleanupArgs;
  const die = (msg) => fatal(msg, cleanupArgs());
  try { assertDistinctProfiles({ sourceName: SRC_PROFILE, testName, sourceDir: WEB, testDir: TEST }); }
  catch (e) { if (e instanceof FatalError) { console.error('FATAL ' + e.message); process.exit(2); } throw e; }
  cleanupThrowaway({ sourceDir: WEB, testDir: TEST, workDir: null });
  mkdirSync(TEST, { recursive: true });
  for (const f of ['cordis.patch.yml', 'cordis.yml', 'pnpm-workspace.yaml', 'compatibility.json']) if (existsSync(join(WEB, f))) writeFileSync(join(TEST, f), readFileSync(join(WEB, f)));
  // 用 standard(stative) preset 让工具逐个进入 request/header；web 默认的 PTC preset 只暴露 run_code，无法直接观察 team_task_*/exit_plan_mode。
  appendFileSync(join(TEST, 'cordis.patch.yml'), '\n- id: agent-preset-registry\n  name: \'@deepseek-ai/dsh-agent-preset-registry\'\n  config:\n    default: standard\n    selectedDefault: standard\n', 'utf8');
  if (teamOn) appendFileSync(join(TEST, 'cordis.patch.yml'), '\n- id: agent-team\n  name: \'@deepseek-ai/dsh-agent-team\'\n  config:\n    defaultEnabled: true\n', 'utf8');
  const pkg = JSON.parse(readFileSync(join(WEB, 'package.json'), 'utf8'));
  const patchPath = join(TEST, 'cordis.patch.yml');
  const patchText = existsSync(patchPath) ? readFileSync(patchPath, 'utf8') : '';
  const GATE_MODEL = (() => { const ms = readProviderModels(patchText, 'sakura'); return ms.includes('glm-5.4') ? 'glm-5.4' : ms[0]; })();
  const curModel = readDefaultModel(patchText);
  if (curModel && curModel.provider !== 'sakura' && !process.env[curModel.provider.toUpperCase().replace(/[^A-Z0-9]/g, '_') + '_API_KEY']) {
    if (!GATE_MODEL) die('无法为一次性 profile 选择 sakura 回退模型');
    const swapped = withDefaultModel(patchText, 'sakura', GATE_MODEL);
    if (!swapped.ok) die('cordis.patch.yml 找不到 agent-default-model 条目，无法切换默认路由');
    writeFileSync(patchPath, swapped.text);
    console.log('INFO  ' + testName + '：默认路由无凭据，临时切到 sakura/' + GATE_MODEL);
  }
  const omd = ensureOmdInTestProfile({ sourceDir: WEB, pkg, repoRoot: fileURLToPath(new URL('..', import.meta.url)) });
  writeFileSync(join(TEST, 'package.json'), JSON.stringify({ ...omd.pkg, name: 'dsh-profile-' + testName }, null, 2));
  if (omd.mode === 'source') {
    const mk = spawnSync('cmd', ['/c', 'mklink', '/J', join(TEST, 'node_modules'), join(WEB, 'node_modules')], { encoding: 'utf8' });
    if (!existsSync(join(TEST, 'node_modules', '@sakura12', 'oh-my-deepseekharness', 'package.json'))) die('junction 创建失败：' + (mk.stderr || mk.stdout));
  } else {
    linkOwnNodeModules({ sourceDir: WEB, testDir: TEST, extras: [{ name: OMD_PKG, target: fileURLToPath(new URL('..', import.meta.url)) }] });
    if (!existsSync(join(TEST, 'node_modules', ...OMD_PKG.split('/'), 'package.json'))) die('自带 node_modules 里没有 omd');
  }
  let env = { ...process.env };
  if (!env.SAKURA_API_KEY) {
    const { parseCredentialsDocument } = await import('file:///' + join(seamDir, 'dsh-credentials-local', 'lib', 'index.js').replace(/\\/g, '/'));
    const doc = parseCredentialsDocument(readFileSync(join(HOME, '.dsh', '.credentials.yaml'), 'utf8'), '.credentials.yaml');
    const key = doc.refs.get('SAKURA_API_KEY');
    if (!key) die('SAKURA_API_KEY 既不在环境变量也不在 vault');
    env.SAKURA_API_KEY = key;
  }
  const logDir = join(HOME, '.dsh', 'cache');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outLog = join(logDir, 'omd-native-probe-' + LABEL + '-' + testName + '-' + stamp + '.out.log');
  const errLog = join(logDir, 'omd-native-probe-' + LABEL + '-' + testName + '-' + stamp + '.err.log');
  const outFd = openSync(outLog, 'a'), errFd = openSync(errLog, 'a');
  child = spawn(process.execPath, [DSH_BIN, '--profile', testName, '--no-open', '--port', '0'], { cwd: work, env, stdio: ['ignore', outFd, errFd] });
  let origin = '', token = '';
  for (let i = 0; i < 90; i++) {
    await sleep(1000);
    const t = existsSync(outLog) ? readFileSync(outLog, 'utf8') : '';
    const m = t.match(/http:\/\/127\.0\.0\.1:(\d+)\/\?token=([^\s"']+)/);
    if (m) { origin = 'http://127.0.0.1:' + m[1]; token = m[2]; break; }
    if (child.exitCode !== null) die('一次性实例提前退出 code=' + child.exitCode + '；见 ' + errLog);
  }
  if (!origin) die('90s 内未打印启动 URL；见 ' + outLog);
  const boot = readFileSync(outLog, 'utf8');
  check(LABEL + '/' + testName + ' 一次性实例启动', !boot.includes(V4_ERROR) && !/plugin tree failed/.test(boot), 'port=' + origin.split(':').pop());
  const auth = await fetch(origin + '/?token=' + token, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
  const setCookie = auth.headers.getSetCookie?.()[0] ?? auth.headers.get('set-cookie');
  if (auth.status !== 303 || !setCookie) die('launch token 交换失败 HTTP ' + auth.status);
  const cookie = setCookie.split(';', 1)[0];
  async function rpc(method, args) {
    const rpcId = randomUUID();
    const res = await fetch(origin + '/api/' + method, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ type: 'client-request', rpcId, method, payload: { args } }), signal: AbortSignal.timeout(120000) });
    const body = await res.text(); let e; try { e = JSON.parse(body); } catch { throw new Error(method + ' HTTP ' + res.status + ': ' + body.slice(0, 200)); }
    return e;
  }
  async function must(method, args) { const e = await rpc(method, args); if (e?.result?.ok !== true) throw new Error(method + ' 失败: ' + JSON.stringify(e?.result?.error ?? e).slice(0, 400)); return e.result.value; }
  const sessionId = 'session-' + randomUUID();
  await must('session/create', { request: { cwd: work, sessionId } });
  function findArchive() {
    const root = join(HOME, '.dsh', 'sessions');
    for (const slug of readdirSync(root)) {
      const dir = join(root, slug, sessionId);
      if (!existsSync(dir)) continue;
      for (const f of readdirSync(dir)) if (/^session\.v4\.jsonl(\.zstd)?$/.test(f)) return join(dir, f);
    }
    return null;
  }
  function decodeArchive(file) {
    const buf = readFileSync(file);
    if (!file.endsWith('.zstd')) return buf.toString('utf8');
    const starts = [];
    for (let i = 0; i + 4 <= buf.length; i++) if (buf[i] === 0x28 && buf[i + 1] === 0xB5 && buf[i + 2] === 0x2F && buf[i + 3] === 0xFD) starts.push(i);
    starts.push(buf.length);
    return Buffer.concat(starts.slice(0, -1).map((s, k) => zlib.zstdDecompressSync(buf.subarray(starts[k], starts[k + 1])))).toString('utf8');
  }
  function records() {
    const file = findArchive();
    if (!file) return [];
    return decodeArchive(file).split('\n').filter(l => l.trim()).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  }
  async function waitHeader(afterCount) {
    const until = Date.now() + READY_TIMEOUT_MS;
    while (Date.now() < until) {
      await sleep(1500);
      let recs = []; try { recs = records(); } catch { continue; }
      const headers = recs.filter(r => r?.type === 'request/header');
      if (headers.length > afterCount) {
        const tools = headers.at(-1)?.data?.header?.tools;
        if (Array.isArray(tools)) return { names: tools.map(t => t?.name).filter(Boolean), headerCount: headers.length, recs };
      }
    }
    throw new Error('等待 request/header 超时（' + READY_TIMEOUT_MS + 'ms）');
  }
  async function prompt(promptText, afterCount) {
    await must('session/prompt', { request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: promptText }], clientTimeZone: TZ } });
    return await waitHeader(afterCount);
  }
  const res = { testProfile: testName, teamOn, outLog, errLog, tools: {} };
  const h1 = await prompt('只回复 OK，不要使用任何工具。', 0);
  res.tools.teamBaseline = h1.names;
  if (!teamOn) { res.teamTaskPresent = TEAM_TOOLS.every(n => h1.names.includes(n)); res.teamTaskAny = TEAM_TOOLS.some(n => h1.names.includes(n)); }
  if (teamOn) {
    res.teamTaskPresent = TEAM_TOOLS.every(n => h1.names.includes(n)); res.teamTaskAny = TEAM_TOOLS.some(n => h1.names.includes(n));
    // 等本轮结束，再 /plan 进入 Plan 模式；下一次 request/header 验证 exit_plan_mode 可见性。
    const until = Date.now() + READY_TIMEOUT_MS; let turnEnded = false;
    while (Date.now() < until) { await sleep(1500); try { if (records().some(r => r?.type === 'turn/end')) { turnEnded = true; break; } } catch { /* retry */ } }
    if (!turnEnded) die(testName + ' 等 turn/end 超时');
    const planCmd = await rpc('commands/execute', { agentId: sessionId, line: '/plan', submittedAttachments: [] });
    res.planCommandOk = planCmd?.result?.ok === true;
    if (!res.planCommandOk) die('commands/execute /plan 失败: ' + JSON.stringify(planCmd?.result?.error ?? planCmd).slice(0, 300));
    const h2 = await prompt('只回复 OK，不要使用任何工具。', h1.headerCount);
    res.tools.planMode = h2.names;
  }
  res.checks = {
    hasApplyPatch: (res.tools.teamBaseline || []).includes('apply_patch'),
    hasEdit: (res.tools.teamBaseline || []).includes('edit'),
    hasWrite: (res.tools.teamBaseline || []).includes('write'),
    hasPluginMarket: (res.tools.teamBaseline || []).includes('plugin_market') || (res.tools.planMode || []).includes('plugin_market'),
    planHasExitPlanMode: (res.tools.planMode || []).includes('exit_plan_mode'),
  };
  return { res, child, TEST, work, cleanupArgs };
}

async function runVariant(suffix, teamOn) {
  let handle = null;
  const state = { cleanupArgs: null };
  try {
    handle = await startInstance({ suffix, teamOn, state });
  } catch (e) {
    console.error('FATAL ' + (e?.stack || e));
    if (state.cleanupArgs) { try { cleanupThrowaway(state.cleanupArgs()); } catch { /* best effort */ } }
    fatal('native probe variant failed: ' + (e?.message || e), null);
  }
  const { res, cleanupArgs } = handle;
  const names = res.tools.teamBaseline || [];
  const relevant = names.filter(n => /^team_task_|^exit_plan_mode$|^apply_patch$|^edit$|^write$|^plugin_market$/.test(n));
  console.log('INFO  ' + LABEL + '/' + suffix + ' baseline tools(' + names.length + '): ' + relevant.join(','));
  if (teamOn) {
    const planRelevant = (res.tools.planMode || []).filter(n => /^team_task_|^exit_plan_mode$|^apply_patch$|^edit$|^write$|^plugin_market$/.test(n));
    console.log('INFO  ' + LABEL + '/' + suffix + ' plan-mode tools: ' + planRelevant.join(','));
  }
  if (!teamOn) {
    check(LABEL + ' Team 默认关闭：team_task_* 不可见', !res.teamTaskAny, TEAM_TOOLS.filter(n => names.includes(n)).join(',') || 'none');
  } else {
    check(LABEL + ' Team defaultEnabled=true：team_task_* 四个工具可见', res.teamTaskPresent, TEAM_TOOLS.filter(n => names.includes(n)).join(',') || 'none');
    check(LABEL + ' Plan 模式：exit_plan_mode 可见', res.checks.planHasExitPlanMode, 'exit_plan_mode=' + res.checks.planHasExitPlanMode);
  }
  check(LABEL + ' 文件工具可见：apply_patch + edit + write', res.checks.hasApplyPatch && res.checks.hasEdit && res.checks.hasWrite, JSON.stringify({ apply_patch: res.checks.hasApplyPatch, edit: res.checks.hasEdit, write: res.checks.hasWrite }));
  summary.variants[suffix] = res;
  try { cleanupThrowaway(cleanupArgs()); await sleep(500); } catch { /* best effort; fatal paths handled in caller */ }
  return res;
}

console.log('== native probe ' + LABEL + ' @ ' + HOST_VERSION + ' (' + HOST_ROOT + ')');
const off = await runVariant('off', false);
const on = await runVariant('on', true);
const sourceOk = sameSourceProfileSnapshot(sourceBefore, snapshotSourceProfile(WEB, SOURCE_GUARD_ENTRIES));
check(LABEL + ' 源 profile 完好（跑前跑后一个样）', sourceOk);
summary.pass = failures === 0;
summary.failures = failures;
if (OUT_JSON) { writeFileSync(OUT_JSON, JSON.stringify(summary, null, 2)); console.log('INFO  报告写入 ' + OUT_JSON); }
console.log(failures === 0 ? 'ALL NATIVE PROBE CHECKS PASSED' : failures + ' NATIVE PROBE CHECK(S) FAILED');
process.exit(failures === 0 ? 0 : 1);
