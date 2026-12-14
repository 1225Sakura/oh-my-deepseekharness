// scripts/hud-audit.mjs
// HUD 预览页的真实浏览器量测（hud-cockpit 计划 AC-4）：对 hud-preview.mjs 产出的每个页面，在无头 Chromium 里量
//   ① 横向溢出（scrollWidth > clientWidth）
//   ② 文本被省略号截断（text-overflow: ellipsis 且内容溢出）
//   ③ 被裁切的非文本元素（overflow-x 非 visible 且内容溢出）
//   ④ 文字对比度（WCAG 相对亮度；前景色经 canvas 解析——color-mix()/oklch 等现代色彩语法用正则解析会得到假阳性）
// 任何一项非零 → 退出码 1。它是「镜子」的尺子：改面板后先跑它，再截图目检。
//
// 不给仓库加依赖：puppeteer-core 从宿主 web profile 的 node_modules 解析（tests/helpers/host-oracle.mjs 的 locateHostRoot 同源），
// 浏览器用本机 ms-playwright 缓存里的 Chromium（或 PUPPETEER_EXECUTABLE_PATH / --browser 指定）。
//
// 用法：node scripts/hud-audit.mjs [--dir <预览目录>]... [--browser <chrome 路径>] [--min-contrast 4.5]
//   ⑤ 同级重复卡（滚动容器直接子卡的卡头文本相同）
//   ⑥ 意外折行（短标签/标题被折成多行）
//   ⑦ 声明两列的 KPI 行（data-omd-cols="2"）在真实布局里是否真是两列
// 缺省量六个目录：.omd/tmp/hud-preview{,-320,-480}（中文）与 hud-preview-en{,-320,-480}（英文，hud-cockpit P2.5 起——
// 英文更长，溢出/省略号是真实风险）。先用 scripts/hud-preview.mjs --out … --width 320/480 [--lang en] 生成。
// 退出码：0 全部干净；1 有问题；2 环境/启动致命。
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { locateHostRoot } from '../tests/helpers/host-oracle.mjs';

const argv = process.argv.slice(2);
const flag = (name, dflt) => { const i = argv.indexOf('--' + name); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : dflt; };
const flags = (name) => argv.flatMap((a, i) => (a === '--' + name && argv[i + 1] && !argv[i + 1].startsWith('--') ? [argv[i + 1]] : []));
const HOME = process.env.USERPROFILE || process.env.HOME;
const ROOT = join(import.meta.dirname, '..');
const DIRS = flags('dir').length ? flags('dir') : ['hud-preview', 'hud-preview-320', 'hud-preview-480', 'hud-preview-en', 'hud-preview-en-320', 'hud-preview-en-480'].map((d) => join(ROOT, '.omd', 'tmp', d)); // 380 / 320 / 480（计划 AC-4）
const MIN = Number(flag('min-contrast', '4.5'));

/** 在页面里执行的量测函数（序列化后经 page.evaluate 注入）。 */
function auditPage(minContrast) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgb = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const dark = document.body.hasAttribute('data-ds-dark-theme');
  const bgOf = (el) => {
    let acc = null, n = el;
    while (n && n !== document.documentElement) {
      const [r, g, b, a] = rgb(getComputedStyle(n).backgroundColor);
      if (a > 0) { acc = acc === null ? [r, g, b, a] : [r * a + acc[0] * (1 - a), g * a + acc[1] * (1 - a), b * a + acc[2] * (1 - a), 1]; if (a >= 1) break; }
      n = n.parentElement;
    }
    return acc === null ? (dark ? [20, 20, 21] : [255, 255, 255]) : acc;
  };
  const out = [];
  for (const sc of document.querySelectorAll('.scene')) {
    const hud = sc.querySelector('.omd-hud');
    if (!hud) { out.push({ scene: '(no hud)', problems: ['no .omd-hud in scene'] }); continue; }
    const problems = [];
    if (hud.scrollWidth > hud.clientWidth + 1) problems.push('horizontal overflow: ' + hud.scrollWidth + ' > ' + hud.clientWidth);
    for (const el of hud.querySelectorAll('*')) {
      if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) {
        const st = getComputedStyle(el), t = (el.textContent || '').trim().slice(0, 24) || el.tagName;
        if (st.textOverflow === 'ellipsis') problems.push('ellipsis: ' + t);
        else if (st.overflowX !== 'visible') problems.push('clipped: ' + t);
      }
    }
    const low = new Set();
    for (const el of hud.querySelectorAll('*')) {
      if (el.children.length !== 0 || !(el.textContent || '').trim()) continue;
      const st = getComputedStyle(el);
      if (st.visibility === 'hidden' || st.opacity === '0') continue;
      const [fr, fg, fb, fa] = rgb(st.color), bg = bgOf(el);
      const f = [fr * fa + bg[0] * (1 - fa), fg * fa + bg[1] * (1 - fa), fb * fa + bg[2] * (1 - fa)];
      const l1 = lum(f), l2 = lum(bg), ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      if (ratio < minContrast) low.add((el.textContent || '').trim().slice(0, 16) + '=' + ratio.toFixed(2));
    }
    for (const t of low) problems.push('contrast < ' + minContrast + ': ' + t);
    // 同级重复卡：滚动容器的直接子卡里卡头文本相同即重复（React key 不进 HTML，按卡头认）。
    // 这把尺子第一版漏掉了它，而镜像页面当时已经照出了重复的「谁在干活」卡（独立评审 2026-12-12 HIGH）。
    const body = [...hud.children].find((n) => getComputedStyle(n).overflowY === 'auto') || hud.lastElementChild;
    if (body) {
      const heads = new Map();
      for (const card of body.children) {
        const h = (card.firstElementChild?.textContent || '').replace(/\s+/g, '').slice(0, 40);
        if (h) heads.set(h, (heads.get(h) || 0) + 1);
      }
      for (const [h, n] of heads) if (n > 1) problems.push('duplicate card head x' + n + ': ' + h);
    }
    // 声明两列的 KPI 行必须真是两列：子项的顶边去重后应为 ⌈n/2⌉ 行（flex 换行按内容盒算 basis 时曾排成四行一列，
    // 溢出/截断类检查都量不出来——放大图评审 2026-12-14 才发现）
    for (const row of hud.querySelectorAll('[data-omd-cols="2"]')) {
      const tops = new Set([...row.children].map((c) => Math.round(c.getBoundingClientRect().top)));
      if (tops.size !== Math.ceil(row.children.length / 2)) problems.push('two-column row rendered as ' + tops.size + ' rows: ' + (row.textContent || '').trim().slice(0, 24));
    }
    // 意外折行：短标签/标题（≤ 24 字、字重 ≥ 600、未禁止换行）被折成多行
    for (const el of hud.querySelectorAll('*')) {
      if (el.children.length) continue;
      const txt = (el.textContent || '').trim();
      if (!txt || txt.length > 24) continue;
      const st = getComputedStyle(el);
      if (Number(st.fontWeight) < 600 || st.whiteSpace === 'nowrap') continue;
      if (el.getClientRects().length > 1) problems.push('wrapped: ' + txt);
    }
    out.push({ scene: (sc.querySelector('h1')?.textContent || '').trim().replace(/^\d+\.\s*/, '').slice(0, 40), dark, problems });
  }
  return out;
}

async function resolveBrowser() {
  if (process.env.PUPPETEER_EXECUTABLE_PATH && existsSync(process.env.PUPPETEER_EXECUTABLE_PATH)) return process.env.PUPPETEER_EXECUTABLE_PATH;
  if (flag('browser', '') && existsSync(flag('browser', ''))) return flag('browser', '');
  const cache = join(HOME, 'AppData', 'Local', 'ms-playwright');
  if (existsSync(cache)) {
    const cands = readdirSync(cache).filter((n) => /^chromium-\d+$/.test(n)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
    for (const c of cands) { for (const rel of ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe']) { const p = join(cache, c, ...rel.split('/')); if (existsSync(p)) return p; } }
  }
  for (const p of ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe']) if (existsSync(p)) return p;
  return null;
}

const pages = DIRS.flatMap((d) => existsSync(d) ? readdirSync(d).filter((f) => f.endsWith('.html')).map((f) => join(d, f)) : []);
const missing = DIRS.filter((d) => !existsSync(d));
if (!pages.length) { console.error('FATAL 没有可量的页面（' + (missing.join(', ') || '目录为空') + '）：先跑 node scripts/hud-preview.mjs'); process.exit(2); }
const exe = await resolveBrowser();
if (!exe) { console.error('FATAL 找不到 Chromium/Chrome：可用 --browser 或 PUPPETEER_EXECUTABLE_PATH 指定'); process.exit(2); }

// puppeteer-core 住在宿主 web profile 的 node_modules（不进仓依赖）：按该 profile 的解析上下文取，取不到再试宿主根
let puppeteer = null;
for (const anchor of [join(HOME, '.dsh', 'profiles', 'web', 'package.json'), (() => { try { return join(locateHostRoot(), 'package.json') } catch { return null } })()]) {
  if (!anchor) continue;
  try { puppeteer = createRequire(anchor)('puppeteer-core'); if (puppeteer) break; } catch { /* 下一个候选 */ }
}
if (!puppeteer) { console.error('FATAL 找不到 puppeteer-core（宿主 web profile 与宿主根都没有）：装了 dsh web profile 的机器才有'); process.exit(2); }

const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--allow-file-access-from-files'] });
let bad = 0;
try {
  const page = await browser.newPage();
  for (const file of pages.sort()) {
    await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
    const rows = await page.evaluate(auditPage, MIN);
    const problems = rows.flatMap((r) => r.problems.map((p) => '[' + r.scene + '] ' + p));
    const tag = problems.length ? 'FAIL' : 'ok  ';
    if (problems.length) bad++;
    console.log(tag + '  ' + basename(file));
    for (const p of problems) console.log('        ' + p);
  }
} finally { await browser.close(); }
console.log('RESULT  ' + (pages.length - bad) + '/' + pages.length + ' pages clean (min contrast ' + MIN + ')');
process.exit(bad ? 1 : 0);
