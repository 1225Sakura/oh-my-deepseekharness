#!/usr/bin/env node
// scripts/hud-preview.mjs
// HUD 面板可视化预览——没有 GUI 凭证时的「镜子」（2026-12-11，维护者：「整体 HUD 不如 dsh-context 精致」）。
//
// 做什么：用 tests/lib/client-bundle.test.js 同款的假 React 把 lib/client.js 的 HudPanel 渲染成静态 HTML
//（内联样式逐条序列化），链接宿主 design-platform 令牌样式表，交给无头浏览器截图或直接用浏览器打开。
// 只读仓库与宿主，不改任何受版本控制的文件；产物写到 --out 目录（缺省 .omd/tmp/hud-preview——
// 在工作区内且被 .gitignore 的 `.omd/*` 忽略：无头截图工具只接受工作区内的页面）。
//
// 为什么要有它：面板是手工维护的客户端 bundle，沙箱测试只能断言结构与文案；「精致」是视觉事实，
// 必须渲染出来看。场景夹具与 hud.json 数据面契约同形；新增面板元素时在此加场景。
// 局限（如实）：静态渲染——悬停、过渡、原生 title 气泡、真实滚动都不呈现；字体取本机系统字体；面板高度随内容
// 撑开（真实 GUI 里是定高滚动）。
//
// 也可导入（2026-12-14，hud-cockpit P2.5）：`renderScenes()` 把全部场景渲染成元素树返回——双语的「英文环境零中文」
// 测试与镜子共用同一批夹具，不必各维护一份。
//
// 用法：node scripts/hud-preview.mjs [--out <dir>] [--width 380] [--lang en]（--lang en 缺省写到 <out>-en）
// 产物：<out>/index.html（全部场景纵向排列，亮色）+ <out>/<scene>.html 与 <scene>.dark.html（单场景亮/暗，适合截图与 DOM 量测）
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { pathToFileURL as toFileUrl } from 'node:url'
import { fileURLToPath, pathToFileURL } from 'node:url'
import vm from 'node:vm'
import { locateHostRoot } from '../tests/helpers/host-oracle.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

// 宿主令牌样式表：宿主根定位复用 tests/helpers/host-oracle.mjs 的 locateHostRoot()（DSH_HOST_ROOT → 全局 npm 前缀 → 仓内 node_modules）
const THEME_DIR = join(locateHostRoot(), 'node_modules', '@deepseek-ai', 'dsh-client-ui-theme', 'src', 'styles')
// 样式表内联进页面：无头截图工具会拦截 file:// 外链（2026-12-11 实测——外链时全部 --dsw-* 令牌都不解析，
// 渲染出来的是面板代码里的兜底色，评审会被带偏）
const inlineCss = (files) => files.map((f) => readFileSync(join(THEME_DIR, f), 'utf8')).join('\n')

// ---- 假 React（与 tests/lib/client-bundle.test.js 同款：useState 按调用序注入种子，useEffect 不执行）----
function fakeReact(seeds) {
  let i = 0
  return {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState: (init) => { const v = i < seeds.length ? seeds[i] : init; i++; return [v, () => {}] },
    useEffect: () => {},
  }
}

export function loadBundle(react) {
  const rows = []
  const sandbox = { window: { __ModuleLoader__: { load: (row) => rows.push(row) } }, console }
  vm.createContext(sandbox)
  vm.runInContext(readFileSync(join(ROOT, 'lib', 'client.js'), 'utf8'), sandbox)
  return rows[0].factory((name) => { if (name === 'react') return react; throw new Error('unexpected require: ' + name) })
}
let BUNDLE_CSS = '' // 面板自己注入的作用域样式（exports.HUD_CSS）：「?」标记、气泡、骨架屏的样式只在这里，预览页必须内联
export const bundleCss = () => BUNDLE_CSS

// ---- 元素树 → HTML（内联样式：数字默认 px，无单位属性白名单）----
const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link'])
const UNITLESS = new Set(['lineHeight', 'fontWeight', 'opacity', 'zIndex', 'WebkitLineClamp', 'order', 'flexGrow', 'flexShrink'])
const kebab = (k) => k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
function styleText(style) {
  return Object.entries(style || {}).filter(([, v]) => v != null && v !== false && v !== '').map(([k, v]) => {
    const name = k.startsWith('Webkit') ? '-webkit-' + kebab(k.slice(6)) : kebab(k)
    const val = typeof v === 'number' ? (UNITLESS.has(k) ? String(v) : v + 'px') : String(v)
    return name + ':' + val
  }).join(';')
}
function toHtml(n) {
  if (n == null || n === false || n === true) return ''
  if (typeof n === 'string' || typeof n === 'number') return esc(n)
  if (Array.isArray(n)) return n.map(toHtml).join('')
  if (typeof n.type !== 'string') return toHtml(n.children)
  let attrs = ''
  for (const [k, v] of Object.entries(n.props || {})) {
    if (k === 'key' || k === 'children' || k === 'ref' || v == null || v === false || typeof v === 'function') continue // 事件处理器与 ref 不进 HTML
    if (k === 'style') { const s = styleText(v); if (s) attrs += ' style="' + esc(s) + '"'; continue }
    const name = k === 'className' ? 'class' : k === 'tabIndex' ? 'tabindex' : k === 'htmlFor' ? 'for' : k
    attrs += ' ' + name + '="' + esc(v === true ? '' : v) + '"'
  }
  return VOID.has(n.type) ? '<' + n.type + attrs + '>' : '<' + n.type + attrs + '>' + toHtml(n.children) + '</' + n.type + '>'
}

// ---- 场景（hud.json 契约形状；数值取 2026-12-11 实况量级）----
const CX = { protocolChars: 2729, catalogChars: 2296, core: 13, extension: 37, skills: 50 }
const PRESSURE = { contextWindow: 128000, projectedTokens: 51700, pressureTokens: 49800 }
const BREAKDOWN = { systemTokens: 17400, toolsTokens: 14300, messageTokens: 20100 }
const COUNTS = { scope: 'session', sessions: 1, toolCalls: 37, toolErrors: 2, subagents: 3, skillLoads: 4 }
const EFFORT = { map: { low: 'high', medium: 'high', high: 'max' }, last: { tier: 'medium', effort: 'high', at: '2026-12-11T09:40:00.000Z' } }
const NOW = '2026-12-11T10:00:05.000Z'
const idleSummary = { mode: 'idle', round: null, story: null, agents: 0, todo: { working: 2, priority: 9, manual: 0 } }
const ralph = { mode: 'ralph', label: 'Ralph 循环', sessionId: 's1', state: 'active', iteration: 3, current_story: 'S2 评审修复', current_phase: 'verify', active_agents: [{ id: 'w-1' }, { id: 'w-2' }], updatedAt: '2026-12-11T09:58:00.000Z', stale: false, prompt_echo: '把评审发现逐条修掉并补测试' }
const minor = { mode: 'autopilot', label: '自动驾驶', sessionId: 's1', state: 'active', iteration: 1, current_story: 'S-1', current_phase: 'execute', active_agents: [], updatedAt: '2026-12-11T09:30:00.000Z', stale: false }
// 宿主投影面（P1，hud-cockpit）：目标 / 任务清单 / 待回答的提问 / 子代理身份与计时 / token 用量 / 模型
const GOAL = { goal: { objective: '把评审发现逐条修掉并补测试，然后请独立评审签字', phase: 'active', maxGoalRounds: 10 }, roundsStarted: 3, createdAt: 1, updatedAt: 2 }
const TODOS = [{ content: '修 M1：瓦片口径贴错规则', status: 'in_progress' }, { content: '重钉 ㉓–㉛ 测试', status: 'pending' }, { content: '镜子加宿主投影场景', status: 'pending' }, { content: '调研 dsh-context 根源', status: 'completed' }]
const QUESTIONS = { active: [{ callId: 'c1', questions: [{ header: '确认', question: 'D1 顺序选 A（内容优先）吗？' }, { header: '重启', question: 'P3 需要重启一次，现在方便吗？' }], state: 'pending' }], settled: [] }
const USAGE = { uncachedInputTokens: 18400, outputTokens: 9600, cacheReadTokens: 1250000, cacheWriteTokens: 31000 }
const MODEL = { lastUsed: { provider: 'sakura', model: 'glm-5.4', reasoningEffort: 'high' }, next: null }
const SUBAGENT = { mode: 'one-shot', label: 'smoke-1' }
const SUBAGENT_TIMING = { settledMs: 75000, active: { since: Date.now() - 91000, through: Date.now() - 1000 } }
/** 座注入 props 工厂：live=上下文投影；faces=宿主投影面（按需挑选）。 */
const propsWith = (live, faces = {}) => ({
  sessionId: 's1',
  useSessions: (sel) => sel({ byId: { s1: { cwd: 'D:/omd' } } }),
  useProjection: (key) => ({ contextPressure: live ? PRESSURE : undefined, contextBreakdown: live ? BREAKDOWN : undefined, ...faces })[key],
})
const liveProps = () => propsWith(true)
const pressureOnlyProps = () => ({ sessionId: 's1', useSessions: (sel) => sel({ byId: { s1: { cwd: 'D:/omd' } } }), useProjection: (key) => ({ contextPressure: PRESSURE })[key] }) // 有占用率、无构成：气泡走「已用 N% —」分支
const noLiveProps = () => propsWith(false)
// omd 自有投影 omdActivity（P3.3 活动时间线的原料）：14 轮，调用数有起伏，带错误/派发/压缩旗标
const T0 = Date.parse('2026-12-14T03:50:00.000Z')
const ACTIVITY_TURNS = [
  [2, 0, 0, 0, 0], [5, 1, 0, 0, 0], [9, 2, 1, 0, 0], [4, 0, 0, 1, 0], [12, 3, 2, 1, 0], [7, 1, 0, 0, 1], [15, 5, 3, 1, 0], [3, 0, 0, 0, 0],
  [10, 4, 1, 2, 0], [6, 2, 0, 0, 0], [11, 3, 2, 0, 1], [8, 1, 0, 1, 0], [13, 6, 4, 2, 0], [5, 2, 1, 0, 0],
].map((c, i) => ({ turn: i + 1, start: T0 + i * 90000, end: T0 + i * 90000 + 40000 + i * 1500, endKind: i === 4 ? 'blocked' : (i === 10 ? 'max-tokens' : 'completed'), steps: 1 + (i % 4), calls: { files: c[0], shell: c[1], omd: c[2], web: c[3], other: c[4] }, errors: i === 3 || i === 9 ? 1 : 0, dispatches: i === 2 || i === 6 || i === 12 ? (i === 12 ? 2 : 1) : 0, compactions: i === 7 ? 1 : 0, approvals: i === 9 ? 1 : 0, retries: i === 5 ? 1 : 0, skills: i === 1 || i === 12 ? 1 : 0 }))
const nulls = { step: null, name: null, kind: null, tier: null, role: null, label: null, n: null }
const ACTIVITY = {
  turns: ACTIVITY_TURNS,
  recent: [
    { t: 'error', at: T0, turn: 9, ...nulls, step: 2, name: 'pwsh' },
    { t: 'skill', at: T0, turn: 12, ...nulls, step: 1, name: 'tdd' },
    { t: 'dispatch', at: T0, turn: 12, ...nulls, step: 3, tier: 'low', role: 'omd-agent-explore', label: 'inventory' },
    { t: 'dispatch', at: T0, turn: 12, ...nulls, step: 3, tier: 'high', role: 'omd-agent-code-reviewer', label: 'batch-reviewer' },
    { t: 'cmd', at: T0, turn: 13, ...nulls, name: 'omd-doctor' },
    { t: 'end', at: T0, turn: 10, ...nulls, kind: 'max-tokens' },
  ],
  skills: [{ name: 'hud', n: 3, lastAt: T0 }, { name: 'tdd', n: 2, lastAt: T0 }, { name: 'debug', n: 1, lastAt: T0 }, { name: 'plan', n: 1, lastAt: T0 }],
  totals: { calls: 110, errors: 2, dispatches: 4 },
}
const OUTLINE = [
  { turn: 13, seq: 90, prompt: '继续做 P3：先写折叠的性质测试，再接时间线卡', response: '折叠 13 条测试全绿，八处变异各自变红；接下来把卡接上。' },
  { turn: 14, seq: 99, prompt: '更新镜子，加带时间线的场景，过一遍尺子', response: '' },
]
const ALL_FACES = { goal: GOAL, todos: TODOS, userQuestions: QUESTIONS, subagent: null, subagentTiming: null, tokenUsage: USAGE, modelSelection: MODEL, omdActivity: ACTIVITY, turnOutline: OUTLINE }
// P4：team 模式状态（编队泳道的原料）与队员名单
const teamMode = { mode: 'team', label: '编队', sessionId: 's1', state: 'active', iteration: 2, current_phase: 'team-exec', active_agents: ['w-1', 'w-2'], updatedAt: '2026-12-17T04:20:00.000Z', stale: false, prompt_echo: '用 team 做 hud-cockpit P4 收口' }
const TEAMMATES = { scope: 'session', items: [
  { name: 'builder-a', id: 'sub-1', running: true, seconds: 812, stopReason: null },
  { name: 'builder-b', id: 'sub-2', running: true, seconds: 305, stopReason: null },
  { name: 'batch-reviewer', id: 'sub-3', running: false, seconds: 1240, stopReason: 'completed' },
] }
const snap = (over) => ({ ok: true, cwd: 'D:/omd', at: NOW, summary: idleSummary, card: '[omd] 编排状态', preset: 'focused', detail: { primary: null, modes: [], tier: 'ok' }, modeCatalog: [{ mode: 'autopilot', label: '自动驾驶', hint: 'autopilot <你的任务>' }, { mode: 'ralph', label: 'Ralph 循环', hint: 'ralph: <任务>' }, { mode: 'team', label: '团队', hint: '用 team 做 <任务>' }, { mode: 'ralplan', label: '共识规划', hint: '用 ralplan 规划 <主题>' }, { mode: 'deep-interview', label: '深度访谈', hint: '用 deep-interview 访谈 <主题>' }], ...over })
const idleDetail = (over) => ({ primary: null, modes: [], tier: 'ok', lastActivity: { mode: 'ralph', updatedAt: '2026-12-11T08:10:00.000Z' }, ...over })
const activeDetail = (over) => ({ primary: 'ralph', modes: [ralph, minor], tier: 'ok', prd: { total: 6, done: 3, current: 'S2 评审修复' }, ...over })
const fullDetail = (base) => base({ counts: COUNTS, effort: EFFORT, context: CX })
const SCENES = [
  { id: 'idle-focused', title: '空闲 · focused（默认预设）· 有投影', snap: snap({ detail: idleDetail({ counts: COUNTS, context: CX }) }), props: liveProps },
  { id: 'idle-focused-nolive', title: '空闲 · focused · 无投影（退回静态字符面）', snap: snap({ detail: idleDetail({ counts: COUNTS, context: CX }) }), props: noLiveProps },
  { id: 'idle-full', title: '空闲 · full', snap: snap({ preset: 'full', detail: fullDetail(idleDetail) }), props: liveProps },
  { id: 'active-focused', title: '活跃 · focused', snap: snap({ summary: { mode: 'ralph', round: 3, story: 'S2 评审修复', agents: 2, todo: { working: 1, priority: 2, manual: 0 } }, detail: activeDetail({ counts: COUNTS, context: CX }) }), props: liveProps },
  { id: 'active-full', title: '活跃 · full', snap: snap({ preset: 'full', summary: { mode: 'ralph', round: 3, story: 'S2 评审修复', agents: 2, todo: { working: 2, priority: 4, manual: 1 } }, detail: fullDetail(activeDetail), toolCalls: { total: 12, byTier: { low: 6, medium: 4, high: 2, explicit: 0 }, fallbackCount: 1 } }), props: liveProps },
  { id: 'active-full-stale', title: '活跃 · full · stale + 干预信号', snap: snap({ preset: 'full', summary: { mode: 'ralph', round: 3, story: 'S2 评审修复', agents: 2, todo: { working: 1, priority: 2, manual: 0 } }, detail: fullDetail(activeDetail).modes ? { ...fullDetail(activeDetail), modes: [{ ...ralph, stale: true, staleAfterMs: 7200000, state: 'failed' }, minor], tier: 'danger', interventions: [{ code: 'repeated-error', message: '同错误 3 次：vitest 解析失败' }] } : {} }), props: liveProps },
  { id: 'cockpit-idle', title: '驾驶舱 · 空闲 · focused · 有目标/任务/用量/模型（P1）', snap: snap({ detail: idleDetail({ counts: COUNTS, context: CX }) }), props: () => propsWith(true, { goal: GOAL, todos: TODOS, tokenUsage: USAGE, modelSelection: MODEL }) },
  { id: 'cockpit-active', title: '驾驶舱 · 活跃 · full · 全部宿主投影 + 干预信号（P1）', snap: snap({ preset: 'full', summary: { mode: 'ralph', round: 3, story: 'S2 评审修复', agents: 2, todo: { working: 2, priority: 4, manual: 1 } }, detail: { ...fullDetail(activeDetail), interventions: [{ code: 'repeated-error', severity: 'warn', message: '同一错误已出现 3 次（协议阈值 3：同错误 3 次提前停——换策略而非重试）' }], teammates: { scope: 'session', items: [{ name: 'batch-reviewer', id: 'c-1', running: true, seconds: 1240 }, { name: 'inventory', id: 'c-2', running: false, seconds: 312, stopReason: 'completed' }, { name: 'smoke-1', id: 'c-3', running: false, seconds: 75, stopReason: 'completed' }] } }, toolCalls: { total: 12, byTier: { low: 6, medium: 4, high: 2, explicit: 0 }, fallbackCount: 1 } }), props: () => propsWith(true, { ...ALL_FACES, subagent: SUBAGENT }) }, // 带名字的子代理身份行（最终复审：「子代理 · label」曾无场景覆盖）
  { id: 'cockpit-needs', title: '驾驶舱 · 活跃 · focused · 待回答的提问 + 干预信号（P1）', snap: snap({ summary: { mode: 'ralph', round: 3, story: 'S2 评审修复', agents: 2, todo: { working: 1, priority: 2, manual: 0 } }, detail: { ...activeDetail({ counts: COUNTS, context: CX }), interventions: [{ code: 'repeated-error', severity: 'warn', message: '同一错误已出现 3 次（协议阈值 3：同错误 3 次提前停——换策略而非重试）' }] } }), props: () => propsWith(true, { goal: GOAL, todos: TODOS, userQuestions: QUESTIONS }) },
  { id: 'subagent-session', title: '驾驶舱 · 子代理会话 · focused · 身份与计时（P1）', snap: snap({ summary: { mode: 'idle', round: null, story: null, agents: 0, todo: { working: 0, priority: 0, manual: 0 } }, detail: { primary: null, modes: [], tier: 'ok', counts: COUNTS, context: CX } }), props: () => propsWith(true, { subagent: SUBAGENT, subagentTiming: SUBAGENT_TIMING, tokenUsage: USAGE }) },
  { id: 'timeline-idle', title: '驾驶舱 · 空闲 · focused · 活动时间线 + 已加载技能（P3）', snap: snap({ detail: idleDetail({ counts: COUNTS, context: CX }) }), props: () => propsWith(true, { goal: GOAL, todos: TODOS, tokenUsage: USAGE, omdActivity: ACTIVITY, turnOutline: OUTLINE }) },
  { id: 'team-lanes', title: '驾驶舱 · team 活跃 · focused · 编队泳道（P4）', snap: snap({ summary: { mode: 'team', round: 2, story: 'team-exec', agents: 3, todo: { working: 2, priority: 1, manual: 0 } }, detail: { ...activeDetail({ counts: COUNTS, context: CX }), modes: [teamMode, ralph], handoffs: ['team-plan', 'team-prd'], teammates: TEAMMATES } }), props: liveProps },
  { id: 'settings-open', title: '驾驶舱 · 设置卡：预设切换 + 卡片显示开关（P4）', mirror: 'settings' },
  { id: 'stress-three', title: '压测 · 三个会话同时挂载 · full · 全部投影 + 队员 + 时间线（P4）', sessions: 3, snap: snap({ preset: 'full', summary: { mode: 'ralph', round: 3, story: 'S2 评审修复', agents: 3, todo: { working: 3, priority: 4, manual: 1 } }, detail: { ...fullDetail(activeDetail), handoffs: ['team-plan', 'team-prd'], teammates: TEAMMATES }, toolCalls: { total: 12, byTier: { low: 6, medium: 4, high: 2, explicit: 0 }, fallbackCount: 1 } }), props: () => propsWith(true, ALL_FACES) },
  { id: 'loading', title: '加载中', snap: null, props: liveProps },
  { id: 'error', title: '数据面不可用', snap: null, err: 'HTTP 404', props: liveProps },
]

const page = (title, body, dark, lang = 'zh-CN') => '<!doctype html><html lang="' + lang + '"><head><meta charset="utf-8"><title>' + esc(title) + '</title>' +
  '<style>' + inlineCss(['base.css', 'design-platform.css', 'focus.css']) + '\n' + BUNDLE_CSS + '</style>' +
  '<style>body{margin:0;background:var(--dsw-alias-bg-layer-2,#f6f8fa);font-family:var(--dsw-font-family);}</style></head><body' + (dark ? ' data-ds-dark-theme=""' : '') + '>' + body + '</body></html>'
const section = (s, inner, i) => '<section class="scene"><h1>' + i + '. ' + esc(s.title) + ' <code>' + s.id + '</code></h1>' + inner + '</section>'
const paneHtml = (html) => '<div class="pane">' + html + '</div>'
const pane = (s, html, i) => section(s, paneHtml(html), i)
const sceneCss = (width, min) => '.scene{margin:24px}.scene>h1{font-size:13px;font-weight:600;color:#57606a;margin:0 0 8px}.scene>h1 code{font-weight:400;opacity:.7}.pane{width:' + width + 'px;min-height:' + min + 'px;border:1px solid #d0d7de;border-radius:8px;background:var(--dsw-alias-bg-layer-1)}'

/** 渲染全部场景：元素树 + 夹具原样返回（测试据此区分「面板自己的文案」与「服务端/用户内容」）。
 *  setup(exports)：在每个 bundle 实例上先做一次接线（如 bindLocale），再渲染。 */
export function renderScenes(opts = {}) {
  // 双语预览：假装宿主当前语言。HTML 的 lang 标签（zh-CN / en）不是宿主的 locale id（zh / en）——按前缀归一，否则 zh-CN 会被当成「非中文」而回落英文（2026-12-14 踩过）
  const loc = String(opts.locale || 'zh').toLowerCase()
  const localeRt = loc.startsWith('en') ? { getLocale: () => ({ active: 'en', revision: 1 }), subscribe: () => () => {} } : null
  return SCENES.map((s) => {
    let props = typeof s.props === 'function' ? s.props() : s.props // 场景 props 是工厂：每个场景各自一份
    const projections = {} // 面板实际取到的宿主投影（测试据此区分「面板自己的文案」与「投影里的用户内容」）
    if (props && typeof props.useProjection === 'function') {
      const orig = props.useProjection
      props = { ...props, useProjection: (k) => { const v = orig(k); projections[k] = v; return v } }
    }
    const exports = loadBundle(fakeReact([s.snap, s.err ?? null]))
    if (exports.HUD_CSS) BUNDLE_CSS = exports.HUD_CSS
    if (localeRt) exports.bindLocale(localeRt)
    if (typeof opts.setup === 'function') opts.setup(exports)
    const t0 = performance.now()
    const tree = exports.HudPanel(props)
    const ms = performance.now() - t0 // 假 React 下的渲染耗时：只量面板自己的树构建开销（不含浏览器布局）
    // P4：设置卡走镜像专用入口（展开态在真面板里是点击出来的）；压测场景把 N 个面板并排渲染（trees），量的是「多会话同时挂载」
    // 压测场景的每个面板各用一个新 bundle 实例：假 React 的 hook 计数按实例递增、不随渲染清零——同一实例连调三次，
    // 第二、三个面板会把种子用光而渲染成骨架屏（2026-12-17 单测抓到）
    const trees = s.sessions ? [tree, ...Array.from({ length: s.sessions - 1 }, () => {
      const ex2 = loadBundle(fakeReact([s.snap, s.err ?? null]))
      if (localeRt) ex2.bindLocale(localeRt)
      if (typeof opts.setup === 'function') opts.setup(ex2)
      return ex2.HudPanel(typeof s.props === 'function' ? s.props() : s.props)
    })] : null
    return { id: s.id, title: s.title, tree: s.mirror === 'settings' ? exports.renderSettingsForMirror(s.snap && s.snap.preset) : tree, trees, ms, snap: s.snap, err: s.err ?? null, props, projections }
  })
}

/** 写出预览页：<out>/index.html + 每个场景的亮/暗两页。返回写出的页面数。 */
export function generate(out, width = 380, lang = 'zh-CN') {
  mkdirSync(out, { recursive: true })
  let index = ''
  renderScenes({ locale: lang }).forEach((r, i) => { // lang=en 时面板按英文渲染（服务端下发的目录文案仍是夹具里的中文——那是服务端语言决定的）
    const trees = r.trees || [r.tree]
    const html = trees.map((t) => toHtml(t)).map(paneHtml).join('') // 压测场景：多个面板同一页
    const css = sceneCss(width, r.id === 'active-full' || r.id === 'active-full-stale' || r.id === 'stress-three' ? 980 : 720)
    writeFileSync(join(out, r.id + '.html'), page('omd HUD · ' + r.title, '<style>' + css + '</style>' + section(r, html, i + 1), false, lang))
    writeFileSync(join(out, r.id + '.dark.html'), page('omd HUD · ' + r.title, '<style>' + css + '</style>' + section(r, html, i + 1), true, lang))
    index += section(r, html, i + 1)
  })
  writeFileSync(join(out, 'index.html'), page('omd HUD 预览', '<style>' + sceneCss(width, 760) + '</style>' + index, false, lang))
  return SCENES.length * 2 + 1
}

if (process.argv[1] && import.meta.url === toFileUrl(process.argv[1]).href) {
  const argv = process.argv.slice(2)
  const arg = (name, dflt) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt }
  const out = arg('--out', join(ROOT, '.omd', 'tmp', 'hud-preview'))
  const width = Number(arg('--width', '380'))
  const lang = arg('--lang', 'zh-CN')
  const n = generate(lang !== 'zh-CN' && !arg('--out', null) ? out + '-' + lang : out, width, lang)
  console.log('wrote ' + n + ' pages to ' + out + ' (width ' + width + 'px, lang ' + lang + ', theme sheets from ' + THEME_DIR + ')')
}

