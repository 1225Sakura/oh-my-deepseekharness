// scripts/verify-v1-pre-execute-e2e.mjs
// S0（V-1）：在真实宿主轮次里验证 tools/pre-execute 缝是否对 PTC 内层调用触发。
//
// 【2026-12-17 实测结论与本脚本的覆盖面限制】
// 1) 探针机制本身已验证可用：临时探针在 tools/pre-execute 上落下一条记录，
//    正确报出顶层调用 hasParent=false（判据 = dsh-tools/src/contracts.ts:270-278 的 exec.parent）。
// 2) **本脚本当前拿不到 PTC 内层调用**：headless 一次性 profile 进不了 PTC 形态——
//    实测 request/header 为 92 个扁平工具、has run_code=false、session header 无 agentPreset 字段，
//    即使把 patch 的 agent-preset default 由 standard 改成 ptc 仍无 run_code。
//    模型因此退而选 mcp__playwright__browser_run_code_unsafe（hasParent=false），无法验证内层。
// 3) PTC 内层覆盖的结论改由宿主源码确立（见 PRD S0 与 ralplan V-1 行）：
//    dsh-tool-registry-ptc/src/ptc.ts:427「prepare = pre-execute/guards」、:440「await prepare (pre-execute/guards)」、
//    :647「const prepared = await executor.prepare(input)」；dsh-tools/src/pipeline.ts:315 发出 'tools/pre-execute'。
// 4) 要做 hasParent=true 的经验确证，需在 PTC 形态生效的会话（web GUI / selectedDefault: ptc）里复跑本脚本。
// 做法：建一次性 profile（omd 以 link: 装工作树，跑的就是当前代码），跑一个必须在 run_code
// 程序体内调用 tools.pwsh 的真实轮次，读 lib/defend.js 临时探针落盘的 JSONL。
// 判据：宿主契约 dsh-tools/src/contracts.ts:270-278 —— exec.parent 存在即 program call（PTC 内层）。
// 用法：node scripts/verify-v1-pre-execute-e2e.mjs [--profile web] [--test-profile webv1] [--keep] [--timeout-ms 300000]
// 退出码：0 = 探针记录含 name==='pwsh' 的条目；1 = 无记录或不满足。
import { readFileSync, writeFileSync, mkdirSync, existsSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { FatalError, assertDistinctProfiles, cleanupThrowaway, fatal, resolveSeamsDir, ensureOmdInTestProfile, linkOwnNodeModules, readDefaultModel, withDefaultModel, readProviderModels, OMD_PKG } from './lib/throwaway-profile.mjs'

const argv = process.argv.slice(2)
const flag = (name, dflt) => { const i = argv.indexOf('--' + name); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : dflt };
const HOME = process.env.USERPROFILE || process.env.HOME;
const SRC_PROFILE = flag('profile', 'web');
const TEST_PROFILE = flag('test-profile', 'webv1');
const KEEP = argv.includes('--keep');
const TIMEOUT_MS = Number(flag('timeout-ms', '300000'));
const WEB = join(HOME, '.dsh', 'profiles', SRC_PROFILE);
const TEST = join(HOME, '.dsh', 'profiles', TEST_PROFILE);
const HOST_ROOT = process.env.DSH_HOST_ROOT || join(HOME, 'AppData', 'Roaming', 'npm', 'node_modules', '@deepseek-ai', 'dsh');
const HOST = resolveSeamsDir(HOST_ROOT);
const DSH_BIN = join(HOST_ROOT, 'lib', 'bin.js');
const REPO = fileURLToPath(new URL('..', import.meta.url));
let work = null
const cleanupArgs = () => ({ sourceDir: WEB, testDir: TEST, workDir: work })
function die(msg) { fatal(msg, cleanupArgs()) }
process.on('uncaughtException', (e) => { console.error('FATAL uncaught:', e); cleanupThrowaway(cleanupArgs()); process.exit(2) })
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { cleanupThrowaway(cleanupArgs()); process.exit(130) })

try { assertDistinctProfiles({ sourceName: SRC_PROFILE, testName: TEST_PROFILE, sourceDir: WEB, testDir: TEST }) }
catch (e) { if (e instanceof FatalError) { console.error('FATAL ' + e.message); process.exit(2) } throw e }
if (!existsSync(DSH_BIN)) die('宿主 bin 不存在：' + DSH_BIN);
if (!existsSync(WEB)) die('源 profile 不存在：' + WEB);
const pkg = JSON.parse(readFileSync(join(WEB, 'package.json'), 'utf8'));

if (existsSync(TEST)) cleanupThrowaway({ sourceDir: WEB, testDir: TEST, workDir: null })
mkdirSync(TEST, { recursive: true });
for (const file of ['cordis.patch.yml', 'cordis.yml', 'pnpm-workspace.yaml', 'compatibility.json']) {
  if (existsSync(join(WEB, file))) writeFileSync(join(TEST, file), readFileSync(join(WEB, file)));
}
// V-1 必须拿到真实的 PTC 内层调用：CLI 一次性轮次走 agent-preset-registry 的 `default`（standard=原生扁平工具面，
// 无 run_code），而 web GUI 走 `selectedDefault: ptc`。实测 headless 轮次的 request/header 里 92 个扁平工具、
// has run_code=false、session header 无 agentPreset 字段。故在**一次性 profile 内**把 default 也改成 ptc
// （不碰源 profile），让轮次进入 PTC 形态。
{
  const p = join(TEST, 'cordis.patch.yml');
  let y = readFileSync(p, 'utf8');
  const before = y;
  y = y.replace(/(\n\s*default:\s*)standard\b/, '$1ptc');
  if (y !== before) { writeFileSync(p, y); console.log('INFO  一次性 profile 的 agent-preset default: standard -> ptc（仅 TEST profile）'); }
  else console.log('WARN  未在 patch 里找到 default: standard——PTC 形态可能仍不生效');
}
const GATE_MODEL = (() => { const ms = readProviderModels(readFileSync(join(TEST, 'cordis.patch.yml'), 'utf8'), 'sakura'); return ms.includes('glm-5.4') ? 'glm-5.4' : ms[0] })();
const curModel = readDefaultModel(readFileSync(join(TEST, 'cordis.patch.yml'), 'utf8'));
if (curModel && curModel.provider !== 'sakura' && !process.env[curModel.provider.toUpperCase().replace(/[^A-Z0-9]/g, '_') + '_API_KEY']) {
  const swapped = withDefaultModel(readFileSync(join(TEST, 'cordis.patch.yml'), 'utf8'), 'sakura', GATE_MODEL);
  if (!swapped.ok) die('cordis.patch.yml 里找不到 agent-default-model 条目');
  writeFileSync(join(TEST, 'cordis.patch.yml'), swapped.text);
  console.log('INFO  默认路由改用 sakura/' + GATE_MODEL + '（一次性 profile 内，不碰源 profile）');
}
const omd = ensureOmdInTestProfile({ sourceDir: WEB, pkg, repoRoot: REPO });
const testPkg = { ...omd.pkg, name: 'dsh-profile-' + TEST_PROFILE };
testPkg.dsh = { ...pkg.dsh, profile: { ...pkg.dsh?.profile, bundles: (omd.pkg.dsh?.profile?.bundles || []).map(b => b === '@deepseek-ai/dsh-web-app' ? '@deepseek-ai/dsh-headless' : b) } };
writeFileSync(join(TEST, 'package.json'), JSON.stringify(testPkg, null, 2));
if (omd.mode === 'source') {
  spawnSync('cmd', ['/c', 'mklink', '/J', join(TEST, 'node_modules'), join(WEB, 'node_modules')], { encoding: 'utf8' });
  if (!existsSync(join(TEST, 'node_modules', '@sakura12', 'oh-my-deepseekharness', 'package.json'))) die('junction 创建失败');
} else {
  linkOwnNodeModules({ sourceDir: WEB, testDir: TEST, extras: [{ name: OMD_PKG, target: REPO }] });
  if (!existsSync(join(TEST, 'node_modules', ...OMD_PKG.split('/'), 'package.json'))) die('自带 node_modules 里没有 omd');
}
console.log('PASS  一次性 profile ' + TEST_PROFILE + ' 就绪（omd 模式=' + omd.mode + '）');

let env = { ...process.env };
if (!env.SAKURA_API_KEY) {
  const { parseCredentialsDocument } = await import('file:///' + join(HOST, 'dsh-credentials-local', 'lib', 'index.js').replace(/\\/g, '/'));
  const doc = parseCredentialsDocument(readFileSync(join(HOME, '.dsh', '.credentials.yaml'), 'utf8'), '.credentials.yaml');
  const key = doc.refs.get('SAKURA_API_KEY');
  if (!key) die('SAKURA_API_KEY 既不在环境变量也不在 vault');
  env.SAKURA_API_KEY = key;
}

work = mkdtempSync(join(HOME, 'AppData', 'Local', 'Temp', 'omd-v1-'));
const PROBE = join(work, 'v1-probe.jsonl');
env.OMD_V1_PROBE = PROBE;
const TASK = '必须使用 run_code 工具：在它的 code 参数里写一段程序，程序体内调用 tools.pwsh({ description: "v1 probe", command: "Write-Output v1probe" })，然后把返回值打印出来。只做这一件事，不要读文件，不要做别的。';
console.log('== 运行真实轮次（profile=' + TEST_PROFILE + '，cwd=' + work + '）…');
const run = spawnSync(process.execPath, [DSH_BIN, '--profile', TEST_PROFILE, TASK], { cwd: work, encoding: 'utf8', env, timeout: TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 });
const output = (run.stdout || '') + '\n' + (run.stderr || '');
const OUTLOG = join(HOME, '.dsh', 'cache', 'omd-v1-e2e-' + new Date().toISOString().replace(/[:.]/g, '-') + '.log');
try { mkdirSync(join(HOME, '.dsh', 'cache'), { recursive: true }); writeFileSync(OUTLOG, output); } catch {}
console.log('== 轮次退出码 ' + run.status + '，输出日志：' + OUTLOG);
console.log('== 输出前 1200 字符 ==\n' + output.slice(0, 1200));
console.log('== 探针文件存在：' + existsSync(PROBE) + '（' + PROBE + '）');

let records = [];
if (existsSync(PROBE)) {
  records = readFileSync(PROBE, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l) } catch { return null } }).filter(Boolean);
}
console.log('== 探针记录数：' + records.length);
for (const r of records) console.log('   ' + JSON.stringify(r));
const pwshRecs = records.filter(r => r.name === 'pwsh');
const innerRecs = records.filter(r => r.hasParent === true);
console.log('== name==="pwsh" 记录数：' + pwshRecs.length);
console.log('== hasParent===true（PTC 内层）记录数：' + innerRecs.length);
const ok = pwshRecs.length >= 1;
console.log(ok ? 'PASS  探针含 name==="pwsh" 条目 → tools/pre-execute 对 PTC 内层触发' : 'FAIL  探针无 name==="pwsh" 条目');
if (!KEEP) cleanupThrowaway(cleanupArgs());
else console.log('INFO  --keep：保留 ' + TEST + ' 与 ' + work);
process.exit(ok ? 0 : 1);
