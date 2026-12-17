// peer range 覆盖断言（0.9.1 兼容加固：下限抬到真实可用线 0.2.2-rc.1）。
// 目的：把「已安装宿主真实版本 ∈ peerDependencies range / engines.dsh」钉死——宿主升级静默越界时
// 本测试在 npm test / prepublishOnly 门禁直接变红（仓库无 CI，门禁=本地 npm test）。
//
// 判定口径与宿主一致：dsh-app-boot 用 semver.satisfies(runtimeVersion, range, { includePrerelease: true })
// 校验 engines.dsh（有 engines.dsh 时它独自决定，peerDependencies 被忽略）；本测试同口径。
//
// 下限为什么是 0.2.2-rc.1（而不是 0.2.0-rc.1）：
//   - team 协作协议与 omd_delegate({name}) 依赖宿主 0.2.2 线的 subagent-names（startActivation({name}) /
//     send_message({agent}) / list_agents 按名）——低线上协议文案指示模型用不存在的参数与寻址；
//   - dsh-subagent 的 spawn API 在 0.2.0→0.2.1 无 deprecation 断裂（start→startActivation，lib/delegate.js），
//     证明 0.2.2 之前的 rc 线插件 API 未冻结；
//   - 仓内全部真模块测试只对 0.2.2-rc.5（devDeps 钉死）跑过——如实 = 只声称被 exercised 的线。
//   0.2.2-alpha.x 是 alpha 线，<0.2.2-rc.1 排除；<0.3.0-0 是排除 0.3.0 全部预发布的标准写法。
//
// 0.3.0 线（2026-12-17）：宿主升到 0.3.0-rc.3 后旧范围把它拒在外面（incompatible-version），升级还把 web profile 里的 omd 条目重写掉了。
// 按「先收窄挡住 → 预飞行 → 再纳入」：oracle（真模块判据）全绿 + 真实轮次三脚本 ALL PASS 后，以并集纳入——下界逐字复制运行版本
// （dsh-doc/references/dsh-version.md：带预发布后缀），0.3.0-rc.1 / rc.2 未验证不纳入；0.2.2–0.2.x 线保持此前已验证的声明。
import { describe, test, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import semver from 'semver';
import { locateHostRoot, hostVersion, seamsRoot, ORACLE_SKIP_REQUESTED } from './helpers/host-oracle.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));

// 0.9.0 起 dsh-mcp-client 退出 peer 清单；0.9.1 起 dsh-subagent 进清单（lib/index.js 硬 inject subagents 缝）。
const DSH_PEERS = [
  '@deepseek-ai/dsh-commands',
  '@deepseek-ai/dsh-llm',
  '@deepseek-ai/dsh-skill',
  '@deepseek-ai/dsh-storage',
  '@deepseek-ai/dsh-storage-domain',
  '@deepseek-ai/dsh-subagent',
  '@deepseek-ai/dsh-system-prompt',
  '@deepseek-ai/dsh-tools',
];
// lib/index.js 硬 inject 的 6 个服务 → 提供它的宿主包（cordis 对未 inject 服务访问抛错：缺任一插件根本不激活）：
// tools/skills/systemPrompt/commands 为 CORE_SERVICES（缺失即抛错），storage/subagents 进 inject 全量。
// 真正的软依赖只有 dsh-llm / dsh-storage-domain（动态 import + try/catch 降级路径）。
const HARD_PEERS = ['@deepseek-ai/dsh-tools', '@deepseek-ai/dsh-system-prompt', '@deepseek-ai/dsh-commands', '@deepseek-ai/dsh-skill', '@deepseek-ai/dsh-subagent', '@deepseek-ai/dsh-storage'];
// 0.2.x 段上限 `<0.3.0-0`：排除 0.3.0 全部预发布的标准写法（宿主 includePrerelease:true 判定，裸 `<0.3.0` 会把
// 0.3.0-rc.1 放进来，`-0` 下界把 rc 线挡在外面）。
// 0.2.3 线的纳入经过预飞行（2026-12-09）：先收窄到 `<0.2.3-0` 不放行未验证宿主，再用临时安装的
// 0.2.3-alpha.4 跑 oracle + 三个真实轮次脚本，全绿后放宽——与缺口 3 同一纪律：先证明再纳入。
const RANGE = '>=0.2.2-rc.1 <0.3.0-0 || >=0.3.0-rc.3 <0.4.0-0';
const RANGE_02X = '>=0.2.2-rc.1 <0.3.0-0', RANGE_03X = '>=0.3.0-rc.3 <0.4.0-0'; // 两段并集：旧线保留、新线只认验证过的
// 宿主判定口径（dsh-app-boot satisfies()）
const OPTS = { includePrerelease: true };

// 版本样本矩阵（npm 实际发布线 + 假想稳定版）：0.2.2 rc 线地板 + 实装 rc.5 + 预飞行验证过的 0.2.3-alpha.4 + 后续 0.2.x
// + 0.3.0 线（2026-12-17 预飞行验证过的 rc.3 + 假想稳定版）
const IN_RANGE = ['0.2.2-rc.1', '0.2.2-rc.5', '0.2.2', '0.2.3-alpha.4', '0.2.3', '0.2.9', '0.3.0-rc.3', '0.3.0', '0.3.5'];
// 范围外：0.1.x 旧线、0.2.0/0.2.1 线（API 未冻结、无 subagent-names）、0.2.2 alpha 线、0.3.0 未验证的预发布（alpha.1 / rc.1 / rc.2）、0.4.0 起
const OUT_OF_RANGE = ['0.1.7-rc.1', '0.2.0-rc.1', '0.2.0-rc.2', '0.2.1-rc.5', '0.2.2-alpha.3', '0.3.0-alpha.1', '0.3.0-rc.1', '0.3.0-rc.2', '0.4.0-rc.1', '0.4.0', '1.0.0'];

describe('peer range 覆盖（package.json vs 已知宿主版本线，宿主同口径 includePrerelease）', () => {
  test('8 个 @deepseek-ai/dsh-* peer 全部在册（含 0.9.1 新增的 dsh-subagent）', () => {
    for (const name of DSH_PEERS) {
      expect(pkg.peerDependencies[name], `missing peerDep ${name}`).toBeTypeOf('string');
    }
    expect(Object.keys(pkg.peerDependencies).filter(k => k.startsWith('@deepseek-ai/dsh-'))).toHaveLength(8);
    expect(pkg.peerDependencies['@deepseek-ai/dsh-mcp-client'], 'dsh-mcp-client 应已退出').toBeUndefined();
  });

  test('engines.dsh 与 8 包 range 完全一致（单一来源，防漂移）', () => {
    expect(pkg.engines.dsh).toBe(RANGE);
    for (const name of DSH_PEERS) {
      expect(pkg.peerDependencies[name], name).toBe(RANGE);
    }
  });

  test('0.1.x 旧线与 0.2.0/0.2.1 线已从 range 移除（0.9.1 抬下限）；0.2.3 线经预飞行后纳入', () => {
    for (const name of DSH_PEERS) {
      expect(pkg.peerDependencies[name], name).not.toMatch(/0\.1\.|0\.2\.0|0\.2\.1/);
    }
    expect(pkg.engines.dsh).not.toMatch(/0\.1\.|0\.2\.0|0\.2\.1/);
    for (const name of ['engines.dsh', ...DSH_PEERS]) {
      const range = name === 'engines.dsh' ? pkg.engines.dsh : pkg.peerDependencies[name];
      expect(semver.satisfies('0.2.3-alpha.4', range, OPTS), name + ' 应纳入预飞行已验证的 0.2.3-alpha.4').toBe(true);
    }
  });

  for (const name of ['engines.dsh', ...DSH_PEERS]) {
    const range = name === 'engines.dsh' ? pkg.engines.dsh : pkg.peerDependencies[name];
    test(`${name}：版本样本矩阵 satisfies 判定`, () => {
      for (const v of IN_RANGE) {
        expect(semver.satisfies(v, range, OPTS), `${name} 应含 ${v}`).toBe(true);
      }
      for (const v of OUT_OF_RANGE) {
        expect(semver.satisfies(v, range, OPTS), `${name} 不应含 ${v}`).toBe(false);
      }
    });
  }

  test('0.3.0 线经预飞行纳入（2026-12-17）：两段并集，新段下界逐字等于验证过的运行版本（带预发布后缀）；两段之间没有空隙也没有重叠', () => {
    expect(RANGE).toBe(RANGE_02X + ' || ' + RANGE_03X);
    for (const name of ['engines.dsh', ...DSH_PEERS]) {
      const range = name === 'engines.dsh' ? pkg.engines.dsh : pkg.peerDependencies[name];
      expect(range, name).toBe(RANGE);
    }
    // 下界为什么是 rc.3 而不是这条线的第一个预发布：宿主 includePrerelease:true 口径下 `^0.3.0-alpha.1` 会把未验证的 alpha/rc.1/rc.2
    // 一并放行（「能过闸门但没被证明」）；并集的第二段从验证过的版本起算，只认 rc.3 及之后
    expect(semver.satisfies('0.3.0-rc.2', '^0.3.0-alpha.1', OPTS)).toBe(true);
    expect(semver.satisfies('0.3.0-rc.4', RANGE_03X, OPTS)).toBe(true); // 同线更晚的 rc 仍然收（不写死到 rc.3 为止）
    // 两段衔接：0.2.x 段的末尾之后、0.3.0-rc.3 之前的任何版本都不在范围内
    for (const v of ['0.2.99', '0.3.0-rc.2']) expect(semver.satisfies(v, RANGE, OPTS), v).toBe(v === '0.2.99');
  });

  test('schemastery 不在收窄范围（防误伤）', () => {
    expect(pkg.peerDependencies['@deepseek-ai/schemastery']).toBe('^3.18.2');
  });

  test('peerDependenciesMeta 如实：硬 inject 的 6 包 optional=false；llm/storage-domain 保持 optional（动态 import/降级路径）', () => {
    for (const name of HARD_PEERS) {
      expect(pkg.peerDependenciesMeta?.[name]?.optional, `${name} 是硬依赖，不得标 optional`).toBe(false);
    }
    for (const name of ['@deepseek-ai/dsh-llm', '@deepseek-ai/dsh-storage-domain']) {
      expect(pkg.peerDependenciesMeta?.[name]?.optional, name).toBe(true);
    }
  });
});

// 缺口 4：对本机已安装宿主的真实版本断言（而不是只对硬编码矩阵）。宿主缺席默认变红；OMD_HOST_ORACLE=skip 显式跳过。
const hostRoot = ORACLE_SKIP_REQUESTED ? null : locateHostRoot();
describe.skipIf(!hostRoot)('对本机已安装宿主的真实版本断言', () => {
  test('前置：宿主可定位', () => {
    expect(hostRoot).toBeTruthy();
  });
  test(`宿主 ${hostRoot ? hostVersion(hostRoot) : '?'} 满足 engines.dsh 与全部 dsh peer range（宿主 app-boot 同口径）`, () => {
    const v = hostVersion(hostRoot);
    expect(semver.satisfies(v, pkg.engines.dsh, OPTS), `宿主 ${v} 不满足 engines.dsh=${pkg.engines.dsh}`).toBe(true);
    for (const name of DSH_PEERS) {
      expect(semver.satisfies(v, pkg.peerDependencies[name], OPTS), `宿主 ${v} 不满足 ${name}=${pkg.peerDependencies[name]}`).toBe(true);
    }
  });
  test('宿主树里每个 peer 包都真实存在，且版本 = 宿主版本（peer 清单与实装一一对应，无幻觉 peer）', () => {
    const v = hostVersion(hostRoot);
    const seams = seamsRoot(hostRoot);
    for (const name of DSH_PEERS) {
      const manifest = path.join(seams, name.replace('@deepseek-ai/', ''), 'package.json'); // seamsRoot 已含 scope
      expect(existsSync(manifest), `宿主树缺 ${name}（peer 清单引用了宿主不存在的包）`).toBe(true);
      expect(JSON.parse(readFileSync(manifest, 'utf8')).version, name).toBe(v);
    }
  });
  test('devDependencies 钉死的宿主包版本在支持范围内；宿主在钉死线上时须与之一致（预飞行/他线宿主不要求一致——按版本判定，不按 DSH_HOST_ROOT 是否设置）', () => {
    const v = hostVersion(hostRoot);
    const pinned = Object.entries(pkg.devDependencies).filter(([k]) => k.startsWith('@deepseek-ai/dsh-'));
    expect(pinned.length).toBeGreaterThan(0);
    for (const [, range] of pinned) expect(semver.satisfies(range, RANGE, OPTS), `钉死值 ${range} 须在支持范围 ${RANGE} 内`).toBe(true);
    // 独立评审 2026-12-09 LOW：不能仅凭 DSH_HOST_ROOT 存在就关掉同源断言——开发者把该变量长期指向常规宿主时会静默降级。
    // 判据改为「宿主版本是否在钉死线上」：在 → 必须一致；不在（预飞行装了别的线）→ 只要求钉死值在支持范围内。
    if (!semver.satisfies(v, pinned[0][1], OPTS)) { console.log(`INFO  宿主 ${v} 不在 devDeps 钉死线 ${pinned[0][1]} 上（预飞行/他线）——不要求一致`); return; }
    for (const [name, range] of pinned) {
      expect(semver.satisfies(v, range, OPTS), `${name}@${range} 与宿主 ${v} 不一致`).toBe(true);
    }
  });
});
