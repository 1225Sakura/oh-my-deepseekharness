// peer range 覆盖断言（0.9.0 起收窄到 dsh 0.2.x 线）。
// 目的：把「已知宿主版本线 ∈ peerDependencies range」钉死——下次宿主升级静默越界时
// 本测试在 npm test / prepublishOnly 门禁直接变红（仓库无 CI，门禁=本地 npm test）。
//
// 判定口径与宿主一致：dsh-app-boot 用 semver.satisfies(v, range, { includePrerelease: true })
// 校验 engines.dsh / DSH peerDependencies，因此 0.2.x 的 rc 预发布线（如 0.2.2-rc.5）
// 对 `>=0.2.0-rc.1 <0.3.0` 判定为满足——本测试同口径，避免「测试说红、宿主说绿」的口径分裂。
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import semver from 'semver';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));

// 0.9.0 起 dsh-mcp-client 退出 peer 清单：omd 代码零引用（MCP 时代遗留），进程内注册不再经 MCP 客户端。
const DSH_PEERS = [
  '@deepseek-ai/dsh-commands',
  '@deepseek-ai/dsh-llm',
  '@deepseek-ai/dsh-skill',
  '@deepseek-ai/dsh-storage',
  '@deepseek-ai/dsh-storage-domain',
  '@deepseek-ai/dsh-system-prompt',
  '@deepseek-ai/dsh-tools',
];
// `<0.3.0-0` 是排除 0.3.0 全部预发布的标准写法：宿主用 includePrerelease:true 判定，
// 裸 `<0.3.0` 会把 0.3.0-rc.1 也放进来（实测），`-0` 下界把 rc 线挡在外面。
const RANGE = '>=0.2.0-rc.1 <0.3.0-0';
// 宿主判定口径（dsh-app-boot satisfies()）
const OPTS = { includePrerelease: true };

// 已知宿主版本线样本：0.2.0 rc 线地板 + 0.2.0/0.2.1 stable + 0.2.2 rc 线（当前实装）
const IN_RANGE = ['0.2.0-rc.1', '0.2.0-rc.2', '0.2.0', '0.2.1-rc.5', '0.2.1', '0.2.2-rc.5', '0.2.2', '0.2.7'];
// 范围外：0.1.x 旧线（0.9.0 起放弃）、低于 rc.1 的 0.2.0 预发布、0.3.0 及其 rc
const OUT_OF_RANGE = ['0.1.7-rc.1', '0.2.0-rc.0', '0.3.0-rc.1', '0.3.0', '1.0.0'];

describe('peer range 覆盖（package.json vs 已知宿主版本线，宿主同口径 includePrerelease）', () => {
  test('7 个 @deepseek-ai/dsh-* peer 全部在册', () => {
    for (const name of DSH_PEERS) {
      expect(pkg.peerDependencies[name], `missing peerDep ${name}`).toBeTypeOf('string');
    }
    expect(Object.keys(pkg.peerDependencies).filter(k => k.startsWith('@deepseek-ai/dsh-'))).toHaveLength(7);
    expect(pkg.peerDependencies['@deepseek-ai/dsh-mcp-client'], 'dsh-mcp-client 应已退出').toBeUndefined();
  });

  test('engines.dsh 与 7 包 range 完全一致（单一来源，防漂移）', () => {
    expect(pkg.engines.dsh).toBe(RANGE);
    for (const name of DSH_PEERS) {
      expect(pkg.peerDependencies[name], name).toBe(RANGE);
    }
  });

  test('0.1.x 旧线已从 range 移除（0.9.0 收窄决定）', () => {
    for (const name of DSH_PEERS) {
      expect(pkg.peerDependencies[name], name).not.toContain('0.1.');
    }
    expect(pkg.engines.dsh).not.toContain('0.1.');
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

  test('schemastery 不在收窄范围（防误伤）', () => {
    expect(pkg.peerDependencies['@deepseek-ai/schemastery']).toBe('^3.18.2');
  });

  test('peerDependenciesMeta：7 包 optional=true 契约不变', () => {
    for (const name of DSH_PEERS) {
      expect(pkg.peerDependenciesMeta?.[name]?.optional, name).toBe(true);
    }
  });
});
