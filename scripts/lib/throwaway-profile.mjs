// scripts/lib/throwaway-profile.mjs
// 两个真实轮次验证脚本（verify-host-turn / verify-cancel-e2e）共用的「一次性 profile」纪律，抽成可测模块。
// 起因（2026-12-03 独立评审 CRITICAL/HIGH）：早期版本里 `--test-profile web` 会让守卫走 die()→cleanup()，
// 而 cleanup 对 TEST=源 profile 做 rmSync——一次合理但错误的 flag 就抹掉 ~/.dsh/profiles/web。
// 纪律：① 守卫命中 → 不清理、硬退出；② cleanup 自身再钉一道「testDir 解析后 === sourceDir 即拒绝」；
//       ③ node_modules 若是链接（junction/symlink）先 rmdir 只删链接，绝不穿透到源 node_modules；
//       ④ 路径比较按 resolve 后、win32 下大小写无关。
//       ⑤ 任何递归删除之前先摘自己建的 junction，再过一道「目录内不得残留重解析点」的闸（2026-12-17 自 verify-projection-e2e 抽入）。
//       ⑥ 一次性 profile 自带 node_modules（源 node_modules 各顶层目录的 junction + 自己的条目）——源 profile 没装 omd 时门照跑（2026-12-17：
//          宿主升级重写了 web profile，omd 的 link 被摘掉，三个真实轮次脚本的前提全线失效）。
import { existsSync, lstatSync, readdirSync, mkdirSync, rmSync, unlinkSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';

/** 调用方必须「不清理、直接退出」的致命错误（守卫命中）。 */
export class FatalError extends Error {}

const V4_MODULE = ['dsh-session-format-v3-to-v4', 'lib', 'index.js']
/**
 * 解析宿主 seam 目录（每个 seam 一个包）。两种安装布局都支持：
 *   - 嵌套（npm 全局安装的 dsh）：<dsh 包目录>/node_modules/@deepseek-ai
 *   - 平铺（npm --prefix 临时安装，预飞行用）：<prefix>/node_modules/@deepseek-ai
 * @param hostRoot @deepseek-ai/dsh 包目录
 * @returns seam 目录；两种布局都没有 v4 准入模块即 FatalError
 */
export function resolveSeamsDir(hostRoot) {
  const nested = join(hostRoot, 'node_modules', '@deepseek-ai')
  if (existsSync(join(nested, ...V4_MODULE))) return nested
  const flat = join(hostRoot, '..', '..', '@deepseek-ai')
  if (existsSync(join(flat, ...V4_MODULE))) return flat
  throw new FatalError('宿主 seam 目录不可解析（嵌套与平铺布局下都没有 dsh-session-format-v3-to-v4）：' + hostRoot)
}

/** 解析后比较；win32 下大小写无关（NTFS 不区分大小写）。 */
export function samePath(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length === 0 || b.length === 0) return false;
  const ra = resolve(a), rb = resolve(b);
  return process.platform === 'win32' ? ra.toLowerCase() === rb.toLowerCase() : ra === rb;
}

/** 单段安全名：首字符字母数字，其后仅字母数字 . _ -（显式拒绝 `.`、`..`、`a/b`、`a\\..`——朴素的 [^/\\]+ 会放过它们）。 */
export const SAFE_PROFILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** testDir 是否是 sourceDir 的祖先（含相等）；win32 下大小写无关。 */
export function isAncestorOrSelf(ancestorDir, dir) {
  if (typeof ancestorDir !== 'string' || typeof dir !== 'string' || ancestorDir.length === 0 || dir.length === 0) return false;
  const norm = p => { const r = resolve(p); return process.platform === 'win32' ? r.toLowerCase() : r; };
  const a = norm(ancestorDir), d = norm(dir);
  return d === a || d.startsWith(a.endsWith(sep) ? a : a + sep);
}

/** 守卫：一次性 profile 必须是单段安全名，且绝不能与源 profile 同名或解析到同一目录。抛 FatalError——调用方不得清理。 */
export function assertDistinctProfiles({ sourceName, testName, sourceDir, testDir }) {
  const name = String(testName);
  if (!SAFE_PROFILE_NAME.test(name))
    throw new FatalError('--test-profile 必须是单段安全名（字母数字开头，仅含字母数字 . _ -）：' + JSON.stringify(name));
  const sameName = String(sourceName).trim().toLowerCase() === name.trim().toLowerCase();
  if (sameName || samePath(sourceDir, testDir))
    throw new FatalError('--test-profile 不能与源 profile 相同（会删掉在跑的 profile）：' + name);
  // 目录本身是链接（指向源 profile 或别处的 junction/symlink）：守卫按路径字符串比较不认链接，后续任何写入都会穿透到目标
  // （评审 2026-12-17 组合反例：残留的 test profile 是指向源的 junction → 残留清理穿透 + package.json 写进了源 profile）
  if (isLink(testDir))
    throw new FatalError('--test-profile 目录本身是链接（junction/symlink），拒绝：' + testDir + ' → 先手动删掉这个链接');
}

function isLink(p) { try { return lstatSync(p).isSymbolicLink() } catch { return false } }

/** 只删链接本身（junction / symlink），绝不穿透；返回链接是否已不存在。 */
export function rmdirLink(p) {
  // 只删链接本身；目录型链接（junction / 目录 symlink）用 rmdir，文件型 symlink 用 unlink（rmdir 删不掉，会永久拒绝——评审 2026-12-17）
  try {
    if (!lstatSync(p).isSymbolicLink()) return false;
    if (process.platform === 'win32') spawnSync('cmd', ['/c', 'rmdir', p], { encoding: 'utf8' });
    else spawnSync('rm', [p], { encoding: 'utf8' });
    if (!existsSync(p)) return true;
    try { unlinkSync(p); } catch { /* 目录型链接到这一步说明被占用 */ }
    return !existsSync(p);
  } catch { return true; /* 已不存在 */ }
}

/** 目录下（递归，不跟随链接）是否还有重解析点——有就不许递归删。 */
export function reparsePointsUnder(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    try { if (lstatSync(p).isSymbolicLink()) out.push(p); else if (e.isDirectory()) out.push(...reparsePointsUnder(p)); } catch { /* 已消失 */ }
  }
  return out;
}

/**
 * 给一次性 profile 自带一份 node_modules：真目录 + 源 node_modules 每个顶层目录一个 junction + extras（自己的条目，如工作树的 omd）。
 * 顶层文件（.modules.yaml 等）不参与模块解析，不复制；与 extras 同名的源条目留给 extras。
 * @returns {{ links: string[], linked: number, extras: number }} links = 建出的链接路径（清理时逐个 rmdir）
 */
export function linkOwnNodeModules({ sourceDir, testDir, extras = [] }) {
  const srcModules = join(sourceDir, 'node_modules'), testModules = join(testDir, 'node_modules');
  // extras 占用自己的顶层名：非作用域包占该目录名；作用域包（@scope/pkg）占整个 @scope 目录——否则往「源 @scope 的 junction」里建链接
  // 就是写进源 profile 的 node_modules（2026-12-17 实测：源里留着旧的 omd 链接时 mklink 报「已存在」才没写进去；没有旧链接时就会写进去）
  const ownTop = new Set(extras.map((x) => x.name.split('/')[0]));
  const mk = (link, target, label) => {
    const r = spawnSync('cmd', ['/c', 'mklink', '/J', link, target], { encoding: 'utf8' });
    if (r.status !== 0 || !existsSync(link)) throw new Error('junction 创建失败：' + label + ' → ' + target + ' — ' + String(r.stderr || r.stdout || '').slice(0, 200));
  };
  mkdirSync(testModules, { recursive: true });
  const links = []; let linked = 0;
  for (const e of readdirSync(srcModules, { withFileTypes: true })) {
    if (!e.isDirectory() || ownTop.has(e.name)) continue; // 顶层文件（.modules.yaml 等）不参与解析；extras 的顶层名留给 extras
    const link = join(testModules, e.name);
    mk(link, join(srcModules, e.name), e.name);
    links.push(link); linked++;
  }
  for (const x of extras) {
    const parts = x.name.split('/');
    if (parts.length === 2) {
      // 作用域包：@scope 建成真目录；源 @scope 里的其他包各建一个链接，同名旧条目让位给工作树
      const scopeDir = join(testModules, parts[0]), srcScope = join(srcModules, parts[0]);
      mkdirSync(scopeDir, { recursive: true });
      if (existsSync(srcScope)) for (const e of readdirSync(srcScope, { withFileTypes: true })) {
        if (e.name === parts[1] || !e.isDirectory()) continue;
        const link = join(scopeDir, e.name);
        mk(link, join(srcScope, e.name), parts[0] + '/' + e.name);
        links.push(link); linked++;
      }
      const link = join(scopeDir, parts[1]);
      mk(link, x.target, x.name);
      links.push(link);
    } else {
      const link = join(testModules, x.name);
      mk(link, x.target, x.name);
      links.push(link);
    }
    if (!existsSync(join(testModules, ...x.name.split('/'), 'package.json'))) throw new Error('自带条目里没有 package.json：' + x.name + ' → ' + x.target);
  }
  return { links, linked, extras: extras.length };
}

export const OMD_PKG = '@sakura12/oh-my-deepseekharness';

/**
 * 让一次性 profile 里一定有 omd（跑工作树代码）。源 profile 以 link: 装着且 node_modules 里在位 → 沿用（mode 'source'，node_modules 整体 junction）；
 * 否则 package.json 补依赖 link:<工作树> 与 bundle 条目（mode 'own'，由调用方用 linkOwnNodeModules 自带 node_modules）。
 * 真实轮次门不得依赖「源 profile 恰好装着 omd」——2026-12-17 宿主升级重写了 profile，三个脚本的前提同时失效。
 */
export function ensureOmdInTestProfile({ sourceDir, pkg, repoRoot, name = OMD_PKG }) {
  const spec = pkg?.dependencies?.[name];
  const inTree = existsSync(join(sourceDir, 'node_modules', ...name.split('/'), 'package.json')); // 源 node_modules 里有没有这个包（跑前状态，供脚本跑后核对「源没被动过」）
  const present = typeof spec === 'string' && /^link:/i.test(spec) && inTree;
  const next = { ...pkg, dependencies: { ...(pkg?.dependencies || {}) } };
  if (!present) next.dependencies[name] = 'link:' + String(repoRoot).replace(/\\/g, '/').replace(/\/+$/, '');
  const bundles = pkg?.dsh?.profile?.bundles || [];
  if (!bundles.includes(name)) next.dsh = { ...pkg?.dsh, profile: { ...pkg?.dsh?.profile, bundles: [...bundles, name] } };
  return { mode: present ? 'source' : 'own', pkg: next, sourceSpec: spec, inTree };
}

/** 读 patch 里 agent-default-model 的默认路由（provider / model）；没有该行 → null。 */
export function readDefaultModel(patchText) {
  const lines = String(patchText).split(/\r?\n/);
  const start = lines.findIndex((l) => /^\s*-\s*id:\s*agent-default-model\s*$/.test(l));
  if (start < 0) return null;
  let provider = null, model = null;
  for (let i = start + 1; i < lines.length && !/^\s*-\s*id:/.test(lines[i]); i++) {
    const p = /^\s+provider:\s*(.+?)\s*$/.exec(lines[i]); if (p) provider = p[1].replace(/^['"]|['"]$/g, '');
    const m = /^\s+model:\s*(.+?)\s*$/.exec(lines[i]); if (m) model = m[1].replace(/^['"]|['"]$/g, '');
  }
  return provider && model ? { provider, model } : null;
}

/**
 * 读 patch 里 llm-pi-ai 的 providers.<provider>.models 的模型 id 列表（按出现顺序）。
 * 真实轮次门切换默认路由时用它挑一个「该 provider 真配置了的」模型——写死模型名会被 UNKNOWN_MODEL 打回（2026-12-17 实测：sakura 没有 k3）。
 */
export function readProviderModels(patchText, provider) {
  const lines = String(patchText).split(/\r?\n/);
  const esc = String(provider).replace(/[^A-Za-z0-9_-]/g, (c) => '\\' + c);
  const provRe = new RegExp('^(\\s*)' + esc + ':\\s*$');
  const start = lines.findIndex((l, i) => provRe.test(l) && lines.slice(Math.max(0, i - 40), i).some((x) => /^\s*providers:\s*$/.test(x)));
  if (start < 0) return [];
  const indent = lines[start].match(/^\s*/)[0].length;
  const out = [];
  let inModels = false, modelsIndent = -1; // 只收 models: 键之后的条目：provider 块里可能有别的同层列表（回退路由等），深度启发式分不开
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i], depth = l.match(/^\s*/)[0].length;
    if (l.trim() && depth <= indent) break; // 回到 provider 键的缩进：块结束
    if (/^\s*models:\s*$/.test(l)) { inModels = true; modelsIndent = depth; continue }
    if (!inModels) continue;
    if (l.trim() && depth <= modelsIndent) { inModels = false; continue } // models: 结束
    const m = /^\s*-\s*id:\s*['"]?([^'"\s#]+)['"]?\s*(?:#.*)?$/.exec(l);
    if (m) out.push(m[1]);
  }
  return out;
}

/** 把 patch 里 agent-default-model 的默认路由改写为给定 provider / model（只动这一块）。找不到该块 → ok:false、原文返回。 */
export function withDefaultModel(patchText, provider, model) {
  const text = String(patchText);
  const lines = text.split(/(\r?\n)/); // 保留换行符：奇数下标是分隔符
  const start = lines.findIndex((l) => /^\s*-\s*id:\s*agent-default-model\s*$/.test(l));
  if (start < 0) return { ok: false, text };
  let ok = false;
  for (let i = start + 2; i < lines.length && !/^\s*-\s*id:/.test(lines[i]); i += 2) { // 内容行在偶数下标（奇数是分隔符）
    if (/^\s+provider:/.test(lines[i])) { lines[i] = lines[i].replace(/^(\s+provider:).*/, '$1 ' + provider); ok = true }
    if (/^\s+model:/.test(lines[i])) { lines[i] = lines[i].replace(/^(\s+model:).*/, '$1 ' + model); ok = true }
  }
  return { ok, text: ok ? lines.join('') : text };
}

/** 只杀自己起的子进程树（精确 PID），绝不按名字匹配。 */
export function killTree(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return;
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { encoding: 'utf8' });
    else process.kill(pid, 'SIGTERM');
  } catch { /* 已退出 */ }
}

/**
 * 清理一次性 profile 与临时工作区。永不触碰 sourceDir（双保险：即便调用方漏了守卫）。
 * @returns {{ skipped: string | null }} skipped 非空表示拒绝执行及原因。
 */
export function cleanupThrowaway({ sourceDir, testDir, workDir, pid }) {
  // 双保险：源目录缺席即拒绝；testDir 是源目录的祖先（含相等、含 ~/.dsh 这类穿越结果）即拒绝。拒绝一律打 WARNING：调用方大多不看 skipped（评审 2026-12-17）
  const refuse = (why) => { try { console.error('WARNING [throwaway-profile] 清理被拒绝：' + why); } catch { /* 控制台不可用 */ } return { skipped: why }; };
  if (typeof sourceDir !== 'string' || sourceDir.length === 0) return refuse('source-dir 缺席（拒绝清理）');
  if (isAncestorOrSelf(testDir, sourceDir)) return refuse('test-dir 是 source-dir 的祖先或同一目录（拒绝清理）');
  killTree(pid);
  // testDir 本身是链接（指向源目录的 junction 等）：守卫按路径字符串比较不认链接——按链接拒绝，否则会先摘掉源 node_modules 里的链接（评审 2026-12-17 反例 1）
  if (typeof testDir === 'string' && isLink(testDir)) return refuse('test-dir 本身是链接（junction/symlink），拒绝清理');
  const nm = typeof testDir === 'string' ? join(testDir, 'node_modules') : null;
  // isLink 而不是 existsSync：悬空的 junction existsSync 为假，摘链接分支会被跳过而闸却仍报重解析点 → 永久拒绝（评审 2026-12-17 反例 2）
  if (nm && isLink(nm)) {
    // 整体 junction（源 profile 装着 omd 的旧布局，或悬空链接）：只删链接
    if (process.platform === 'win32') spawnSync('cmd', ['/c', 'rmdir', nm], { encoding: 'utf8' });
    else spawnSync('rm', [nm], { encoding: 'utf8' });
  } else if (nm && existsSync(nm)) {
    // 自带布局（真目录 + junction）：把 node_modules 子树里仍是链接的条目都摘掉（顶层，以及 @scope/ 真目录里的）——只删链接，不穿透
    try { for (const p of reparsePointsUnder(nm)) rmdirLink(p); } catch { /* 已消失 */ }
  }
  if (typeof testDir === 'string') {
    if (existsSync(testDir)) {
      // 递归删除前的闸：目录里若还有重解析点就拒绝（不清理、如实报告）——绝不给 rmSync 穿越到源目录的机会
      let left = [];
      try { left = reparsePointsUnder(testDir); } catch { /* 已消失 */ }
      if (left.length) return refuse('test-dir 内仍有重解析点，拒绝递归删除：' + left.slice(0, 3).join(', '));
    }
    rmSync(testDir, { recursive: true, force: true });
  }
  if (typeof workDir === 'string' && !samePath(workDir, sourceDir)) rmSync(workDir, { recursive: true, force: true });
  return { skipped: null };
}

/**
 * 清残留 profile 的 node_modules（上次被硬杀留下的）。node_modules 若是指向源 node_modules 的**整体 junction**（三个真实轮次脚本 source 模式的布局），
 * 只删链接本身——扫进去会穿过 junction 把源 node_modules 里的链接逐个删掉（评审 2026-12-17 沙箱复现：源里的 omd link 没了）。
 * 真目录（自带布局）→ 摘掉子树里的链接。返回仍残留的链接（调用方据此决定是否硬退出）。
 */
export function sweepStaleNodeModules(testDir) {
  const nm = join(testDir, 'node_modules');
  if (isLink(testDir)) return [testDir]; // 经父级 junction 进去 nm 就是目标的真目录——扫进去就是穿透；交给调用方致命退出
  if (isLink(nm)) { rmdirLink(nm); return existsSync(nm) ? [nm] : []; }
  if (!existsSync(nm)) return [];
  for (const p of reparsePointsUnder(nm)) rmdirLink(p);
  return reparsePointsUnder(nm);
}

/** 脚本致命退出：守卫类错误不清理（传 null），其余清理后退出。 */
export function fatal(message, cleanupArgs) {
  console.error('FATAL ' + message);
  if (cleanupArgs) cleanupThrowaway(cleanupArgs);
  process.exit(2);
}
