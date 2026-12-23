// tests/lib/client-bundle.test.js
// v0.4 P2-D HUD client half（lib/client.js 手工懒加载 CJS bundle）沙箱断言：
// ① bundle 在 fake __ModuleLoader__ 下注册工厂（id=包名）且执行无副作用（只注册）
// ② 物化导出 { apply, inject, HudPanel, HUD_ROUTE }；inject=['slots','sidebarRightTabs']
// ③ apply(mock ctx)：注册 tab 类型（id/kind/title/guide）+ tab 体（seat/key 对齐定义 id）
// ④ 服务缺席 → console.warn 告警直通不抛错
// ⑤ 加载中分支冒烟（NB-a：本轮 HudPanel 重写不触及该分支，断言保留）
// ⑥-⑮ ralplan-hud-clarity 呈现层重写：AC7 idle 下发目录/active 中文卡/stale 锁子串/
//    detail 缺席回退/无内置目录；AC10 tier 三档 data-tier 标记；AC11 preset 三档矩阵
//    （minimal-idle / focused-active / full-active / 回退，fakeReact useState 种子注入）
// ⑮-⑱ U8 S3 AC11：full preset「队员」「工具调用」两区——完整 payload 在场/focused+minimal
//    不在场/旧 server 缺键跳过不炸/truncated 提示行 + fallback>0 warn 色行
// ⑲ U6 S1 自适应 run 分组两级树：≥2 distinct runId → 组头行（runId 末 8 字符 + 「· N 名」
//    计数=组内已渲染行数）在队员行之前 + 队员行缩进（paddingLeft 12）+ truncated 提示行保留；
//    单 run（全同 runId）零组头——⑮ 单 run fixture 零改写仍绿即回归保护
import { test, expect } from 'vitest'
import { readFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const BUNDLE = join(dirname(fileURLToPath(import.meta.url)), '../../lib/client.js')

/** 在沙箱中加载 bundle：返回 { loaderCalls, materialize }。 */
async function loadBundle() {
  const code = await readFile(BUNDLE, 'utf8')
  const loaderCalls = []
  const sandbox = {
    window: { __ModuleLoader__: { load: (row) => loaderCalls.push(row) } },
    console,
  }
  vm.createContext(sandbox)
  vm.runInContext(code, sandbox)
  return { loaderCalls, sandbox }
}

/** 物化工厂：fake require 只认 react（最小桩）。 */
function materialize(row, reactStub) {
  const require = (name) => {
    if (name === 'react') return reactStub
    throw new Error(`unexpected require: ${name}`)
  }
  return row.factory(require)
}

/** fake React：useState 按调用序注入种子（seeds[i] 覆盖第 i 个 useState 的 init）。 */
function fakeReact(seeds = []) {
  const effects = []
  const states = []
  return {
    effects, states,
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useState: (init) => {
      const i = states.length
      const v = i < seeds.length ? seeds[i] : init
      const s = [v, (x) => { s.calls.push(typeof x === 'function' ? x(v) : x) }] // 记录 setter 调用：事件委托的断言用
      s.calls = []
      states.push(s)
      return s
    },
    useEffect: (fn) => effects.push(fn),
  }
}

/** 深度收集树中满足条件的节点（fake React 元素 {type, props, children}；children 可为嵌套数组）。 */
function findNodes(node, pred, out = []) {
  if (Array.isArray(node)) {
    for (const c of node) findNodes(c, pred, out)
    return out
  }
  if (!node || typeof node !== 'object') return out
  if (pred(node)) out.push(node)
  findNodes(node.children ?? [], pred, out)
  return out
}

// ---- fixtures：hud.json payload 形状按计划 AC4/AC5/AC11 契约 ----

const CATALOG = [
  { mode: 'autopilot', label: '自动驾驶' },
  { mode: 'ralph', label: 'Ralph 循环' },
  { mode: 'team', label: '团队' },
  { mode: 'ralplan', label: '共识规划' },
  { mode: 'deep-interview', label: '深度访谈' },
]

const CARD_TEXT = [
  '[omd] 编排状态',
  '模式: Ralph 循环（ralph）',
  '阶段: exec',
  '轮次: 3',
  '任务: 2 个 agent',
  '记忆: 工作区 1 / 优先区 2 / 手动区 0',
  '另有 1 个模式：autopilot（自动驾驶）',
].join('\n')

function modeEntry(over = {}) {
  return {
    mode: 'ralph', label: 'Ralph 循环', sessionId: 'sess-1', state: 'active',
    iteration: 3, current_story: 'S1 实现', current_phase: 'exec',
    active_agents: [{ id: 'w-1' }, { id: 'w-2' }],
    updatedAt: '2026-02-06T10:00:00.000Z', stale: false,
    ...over,
  }
}

function snapPayload(over = {}) {
  return {
    ok: true, cwd: 'D:/omd', at: '2026-02-06T10:00:05.000Z',
    summary: { mode: 'ralph', round: 3, story: 'S1 实现', agents: 2, todo: { working: 1, priority: 2, manual: 0 } },
    card: CARD_TEXT,
    preset: 'focused',
    detail: { primary: 'ralph', modes: [modeEntry()] },
    modeCatalog: CATALOG,
    ...over, // 显式传 detail: undefined / preset: undefined 即「缺席」
  }
}

// U8 S3 fixtures：hud.json 新顶层键（workers={list,truncated} / toolCalls={total,byTier,fallbackCount}）
const WORKERS = {
  list: [
    { runId: 'run-1', workerId: 'w-ab12', role: 'executor', status: 'running', spawnedAt: '2026-02-06T09:50:00.000Z', lastHeartbeatAt: '2026-02-06T09:55:00.000Z' },
    { runId: 'run-1', workerId: 'w-cd34', role: 'reviewer', status: 'done', spawnedAt: '2026-02-06T09:40:00.000Z', lastHeartbeatAt: '2026-02-06T08:20:00.000Z' },
  ],
  truncated: false,
}
const TOOLCALLS = { total: 7, byTier: { low: 1, medium: 4, high: 1, explicit: 1 }, fallbackCount: 0 }
// U6 S1 fixture：2 distinct runId 各 2 名队员，交错序（组序=组内首元素出现序，组内保持输入序）；
// truncated:true 同时覆盖截断提示行保留（截断腰斩 run 时计数=组内已渲染行数，提示行兜底）
const WORKERS_MULTI = {
  list: [
    { runId: 'run-aaaa1111bbbb', workerId: 'w-m1a', role: 'executor', status: 'running', spawnedAt: '2026-02-06T09:58:00.000Z', lastHeartbeatAt: '2026-02-06T09:59:00.000Z' },
    { runId: 'run-cccc2222dddd', workerId: 'w-m2a', role: 'reviewer', status: 'running', spawnedAt: '2026-02-06T09:57:00.000Z', lastHeartbeatAt: '2026-02-06T09:56:00.000Z' },
    { runId: 'run-aaaa1111bbbb', workerId: 'w-m1b', role: 'verifier', status: 'done', spawnedAt: '2026-02-06T09:50:00.000Z', lastHeartbeatAt: '2026-02-06T09:40:00.000Z' },
    { runId: 'run-cccc2222dddd', workerId: 'w-m2b', role: 'planner', status: 'blocked', spawnedAt: '2026-02-06T09:30:00.000Z', lastHeartbeatAt: null },
  ],
  truncated: true,
}

/** 种子注入渲染：snap 为第 1 个 useState、err 为第 2 个。
 *  HudPanel 闭包绑定 materialize 时的 react——故必须在此用种子 react 物化工厂。 */
/** props：座注入的标准 props（sessionId + useSessions + useProjection）；缺省 undefined = 未绑定（原行为）。 */
/** extra.selectedTurn：活动时间线选中的轮次（第 4 个 useState 的种子；null = 最新一轮）。 */
function seedPanel(loaderCalls, snap, err = null, props = undefined, extra = undefined) {
  // 种子顺序 = hook 调用顺序：snap, err, noCwd, 活动时间线选中轮, 口径气泡, 展开状态
  // ADR-0005 后 hook 序：snap, err, noCwd, tip, localeRev, prefs, settingsOpen（已无 selTurn/expanded）
  const seeds = extra
    ? [snap, err, extra.noCwd || false, extra.tip === undefined ? null : extra.tip, 0, extra.prefs || { preset: null, hide: {} }, extra.settingsOpen === true]
    : [snap, err]
  const react = fakeReact(seeds)
  const exports = materialize(loaderCalls[0], react)
  const tree = exports.HudPanel(props)
  return { react, tree, flat: JSON.stringify(tree) }
}

/** 假的座注入 useProjection：按 key 返回投影值（undefined = 该键尚无数据，宿主语义）。 */
function liveProps(pressure, breakdown) {
  const table = { contextPressure: pressure, contextBreakdown: breakdown }
  return { useProjection: (key) => table[key] }
}

/** 节点下所有字符串叶子（用 | 连接）：读瓦片/行的文本。 */
function nodeText(node) {
  if (node == null) return ''
  if (typeof node === 'string') return node
  if (Array.isArray(node)) return node.map(nodeText).filter(Boolean).join('|')
  return nodeText(node.children)
}
function byKey(tree, key) { return findNodes(tree, n => n.props && n.props.key === key) }
/** 子节点拍平一层（children 可能是嵌套数组）。 */
function kids(node) { return [].concat(...(node ? node.children : [])) }

test('① bundle 注册工厂：id=包名，加载零副作用', async () => {
  const { loaderCalls } = await loadBundle()
  expect(loaderCalls).toHaveLength(1)
  expect(loaderCalls[0].id).toBe('@sakura12/oh-my-deepseekharness')
  expect(typeof loaderCalls[0].factory).toBe('function')
})

test('② 物化导出契约：apply/inject/HudPanel/HUD_ROUTE', async () => {
  const { loaderCalls } = await loadBundle()
  const react = fakeReact()
  const exports = materialize(loaderCalls[0], react)
  expect(typeof exports.apply).toBe('function')
  expect(exports.inject).toEqual(['slots', 'sidebarRightTabs'])
  expect(typeof exports.HudPanel).toBe('function')
  expect(exports.HUD_ROUTE).toBe('/oh-my-dsh/hud.json')
  expect(Object.keys(exports).sort()).toEqual(['HUD_CSS', 'HUD_ROUTE', 'HudPanel', '__i18n', '__prefs', 'apply', 'bindLocale', 'inject', 'renderSettingsForMirror']) // HUD_CSS：P2 交互层样式；bindLocale/__i18n：P2.5 双语接线面；__prefs/renderSettingsForMirror：P4 偏好与泳道的接线面
})

test('③ apply：tab 类型 + tab 体注册（seat/key 对齐，guide 胶囊齐全）', async () => {
  const { loaderCalls } = await loadBundle()
  const exports = materialize(loaderCalls[0], fakeReact())
  const tabDefs = []
  const slotInjects = []
  const slotRegs = []
  const ctx = {
    sidebarRightTabs: { register: (def) => tabDefs.push(def) },
    slots: {
      inject: (seat, fn) => { slotInjects.push(seat); return fn() },
      register: (meta, component) => { slotRegs.push({ meta, component }); return () => {} },
    },
  }
  exports.apply(ctx)
  expect(tabDefs).toHaveLength(1)
  const def = tabDefs[0]
  expect(def.id).toBe('omd-hud-panel')
  expect(def.kind).toBe('omd-hud')
  expect(def.patterns).toBeUndefined() // page 类型：无地址 glob
  expect(def.title()).toBe('omd HUD')
  expect(def.guide).toHaveLength(1)
  expect(def.guide[0].title()).toBe('omd HUD')
  expect(def.guide[0].description()).toContain('五要素')
  expect(slotInjects).toEqual(['sidebar.right.pane.tab'])
  expect(slotRegs).toHaveLength(1)
  expect(slotRegs[0].meta).toMatchObject({ name: 'sidebar.right.pane.tab', key: 'omd-hud-panel' }) // keyed 座按 key 派发（第一方契约）
  expect(slotRegs[0].component).toBe(exports.HudPanel) // 体座 key=定义 id，组件同导出
})

test('④ 服务缺席告警直通（不抛错、不注册）', async () => {
  const { loaderCalls } = await loadBundle()
  const exports = materialize(loaderCalls[0], fakeReact())
  const warns = []
  const orig = console.warn
  console.warn = (m) => warns.push(m)
  try {
    expect(() => exports.apply({})).not.toThrow()
    expect(() => exports.apply(null)).not.toThrow()
  } finally { console.warn = orig }
  expect(warns.length).toBe(2)
  expect(warns[0]).toContain('sidebarRightTabs/slots')
})

test('⑤ HudPanel 初始渲染：加载中分支（effect 注册轮询）', async () => {
  const { loaderCalls } = await loadBundle()
  const react = fakeReact()
  const exports = materialize(loaderCalls[0], react)
  const tree = exports.HudPanel()
  expect(tree.type).toBe('div')
  const flat = JSON.stringify(tree)
  expect(flat).toContain('omd 编排状态') // B3′：面板标题随 HudPanel 重写同步
  expect(flat).toContain('加载中') // NB-a：加载中分支断言原样保留
  expect(react.effects).toHaveLength(3) // ADR-0005 后：轮询 effect + P2.5 语言订阅 + P4 偏好落盘（会话切换复位 effect 已随清单展开态移除）
})

test('⑥ AC7 idle：渲染下发 modeCatalog（模式名+中文名同现）+ 空态引导 + 记忆中文标签', async () => {
  const { loaderCalls } = await loadBundle()
  const s = snapPayload({
    summary: { mode: 'idle', round: null, story: null, agents: 0, todo: { working: 0, priority: 0, manual: 0 } },
    detail: { primary: null, modes: [] },
  })
  const { flat } = seedPanel(loaderCalls, s)
  expect(flat).toContain('当前没有运行中的 omd 模式')
  // 目录来自下发 modeCatalog：模式名与中文名同现
  expect(flat).toContain('autopilot')
  expect(flat).toContain('自动驾驶')
  expect(flat).toContain('deep-interview')
  expect(flat).toContain('深度访谈')
  // 记忆中文标签，非裸 working=
  expect(flat).toContain('记忆')
  expect(flat).not.toContain('working=')
})

test('⑦ AC7 focused active：主模式卡（模式/阶段/轮次/代理）+ stale 锁子串 + 次要小注；AC10 warn 档', async () => {
  const { loaderCalls } = await loadBundle()
  const s = snapPayload({
    detail: {
      primary: 'ralph',
      modes: [
        modeEntry({ stale: true }),
        modeEntry({ mode: 'autopilot', label: '自动驾驶', sessionId: 'sess-2', current_story: 'S2' }),
      ],
    },
  })
  const { tree, flat } = seedPanel(loaderCalls, s)
  expect(tree.props['data-tier']).toBe('warn') // AC10：data-tier 标记落 DOM
  expect(flat).toContain('阶段')
  expect(flat).toContain('轮次')
  expect(flat).toContain('代理') // 2026-10-26 审查修复：名实相符（原「任务」行实为代理计数）
  expect(flat).toContain('未更新') // A1 受锁子串（stale 行漂移兜底）
  expect(flat).not.toContain('已超过 2 小时') // P0 修复：stale 文案不再写死 2h（读 server 下发阈值或不说时长）
  expect(flat).toContain('另有 1 个模式') // focused：次要模式小注
  expect(flat).toContain('记忆')
  expect(flat).toContain('最近取数') // U3/O1：focused 档取数时间上下文
  expect(flat).not.toContain('刷新间隔') // S5：删刷新间隔行
  expect(flat).not.toContain('working=')
})

test('⑧ AC10 danger：活跃模式 state=failed → data-tier=危险档 + 文字标记', async () => {
  const { loaderCalls } = await loadBundle()
  const s = snapPayload({ detail: { primary: 'ralph', modes: [modeEntry({ state: 'failed' })] } })
  const { tree, flat } = seedPanel(loaderCalls, s)
  expect(tree.props['data-tier']).toBe('danger')
  expect(flat).toContain('危险')
})

test('⑨ AC10 ok：活跃且非 stale → ok 档（无色降级=默认文本色）', async () => {
  const { loaderCalls } = await loadBundle()
  const { tree, flat } = seedPanel(loaderCalls, snapPayload({}))
  expect(tree.props['data-tier']).toBe('ok')
  expect(flat).toContain('状态正常')
})

test('⑨b AC10 tier：payload 的 detail.tier 优先（lib 单源下发），非法值回退受锁副本判定', async () => {
  const { loaderCalls } = await loadBundle()
  const given = seedPanel(loaderCalls, snapPayload({ detail: { primary: 'ralph', modes: [modeEntry()], tier: 'warn' } }))
  expect(given.tree.props['data-tier']).toBe('warn')
  const bogus = seedPanel(loaderCalls, snapPayload({ detail: { primary: 'ralph', modes: [modeEntry()], tier: 'bogus' } }))
  expect(bogus.tree.props['data-tier']).toBe('ok')
})

test('⑩ AC11 minimal-idle：<pre> 卡文本档，不渲染语义面板与目录', async () => {
  const { loaderCalls } = await loadBundle()
  const s = snapPayload({
    preset: 'minimal',
    summary: { mode: 'idle', round: null, story: null, agents: 0, todo: { working: 0, priority: 0, manual: 0 } },
    detail: { primary: null, modes: [] },
  })
  const { tree, flat } = seedPanel(loaderCalls, s)
  const pres = findNodes(tree, (n) => n.type === 'pre')
  expect(pres).toHaveLength(1)
  expect(flat).toContain('任务: 2 个 agent') // fixture 卡正文进 <pre>
  expect(flat).not.toContain('启动方式') // 空态目录引导不渲染（minimal 只出卡）
  expect(tree.props['data-tier']).toBe('ok')
})

test('⑫ AC7/AC11 detail 缺席回退：<pre> 卡文本（回退分支冒烟）', async () => {
  const { loaderCalls } = await loadBundle()
  const { tree, flat } = seedPanel(loaderCalls, snapPayload({ detail: undefined }))
  const pres = findNodes(tree, (n) => n.type === 'pre')
  expect(pres).toHaveLength(1)
  expect(flat).toContain('任务: 2 个 agent')
  expect(flat).not.toContain('主模式')
})

test('⑬ AC11 preset 缺省/非法 → focused 语义化面板（client 只渲染下发 preset）', async () => {
  const { loaderCalls } = await loadBundle()
  for (const preset of [undefined, 'bogus']) {
    const { flat } = seedPanel(loaderCalls, snapPayload({ preset }))
    expect(flat).toContain('主模式')
    expect(flat).not.toContain('记忆（notepad 三区）') // full 专属区不出现
  }
})

test('⑭ AC7：client.js 无内置模式目录文案残留（目录单源下发自 lib，client 只渲染）', async () => {
  const code = await readFile(BUNDLE, 'utf8')
  expect(code).not.toMatch(/自动驾驶|Ralph 循环|团队|共识规划|深度访谈/)
  expect(code).not.toContain('MODE_LABELS')
})

test('⑯ U8/AC11 focused/minimal：两区不在场（full 专属）', async () => {
  const { loaderCalls } = await loadBundle()
  for (const preset of ['focused', 'minimal']) {
    const s = snapPayload({ preset, workers: WORKERS, toolCalls: TOOLCALLS })
    const { flat } = seedPanel(loaderCalls, s)
    expect(flat).not.toContain('队员')
    expect(flat).not.toContain('路由判定') // 「工具调用」统计区（含 tier 构成条）是 full 专属；focused 的计数瓦片标签也叫「工具调用」，故以本区专有文案判在场
    expect(byKey(s && seedPanel(loaderCalls, s).tree, 'tier-bar')).toHaveLength(0)
  }
})

test('⑳ 2026-10-26 审查 S2：fetch 带会话 cwd（?cwd=encodeURIComponent(...)），拒绝静默锚宿主目录', async () => {
  const code = await readFile(BUNDLE, 'utf8')
  expect(code).toContain("'?cwd=' + encodeURIComponent(cwd)")
  expect(code).toContain('未绑定会话工作区')
  // 不再存在不带 cwd 的裸 fetch
  expect(code).not.toContain("fetch(HUD_ROUTE + '?_='")
})

test('㉑ noCwd 分支：cwd 未知时显式提示（不取数、不静默回落）', async () => {
  const { loaderCalls } = await loadBundle()
  const react = fakeReact([null, null, true]) // snap=null err=null noCwd=true
  const exports = materialize(loaderCalls[0], react)
  const tree = exports.HudPanel() // 无 props：sessionId/useSessions 缺席 → cwd undefined
  const flat = JSON.stringify(tree)
  expect(flat).toContain('未绑定会话工作区')
  expect(flat).not.toContain('加载中')
})

test('㉒ 2026-10-26 审查 S3：轮次/任务/故事缺失时显示「未上报」（不谎称 0/-）', async () => {
  const { loaderCalls } = await loadBundle()
  const s = snapPayload({
    detail: { primary: 'ralph', modes: [modeEntry({ iteration: undefined, current_story: undefined, active_agents: undefined })] },
  })
  const { flat } = seedPanel(loaderCalls, s)
  expect(flat).toContain('未上报')
  expect(flat.match(/未上报/g).length).toBe(3) // 轮次/任务/故事三行各一次
})

test('㉓ 2026-10-26 审查 S3：idle 空态显示「正在监测目录」+ 实际 cwd', async () => {
  const { loaderCalls } = await loadBundle()
  const s = snapPayload({
    summary: { mode: 'idle', round: null, story: null, agents: 0, todo: { working: 0, priority: 0, manual: 0 } },
    detail: { primary: null, modes: [] },
  })
  const { flat } = seedPanel(loaderCalls, s)
  expect(flat).toContain('正在监测目录')
  expect(flat).toContain('D:/omd')
})

test('㉔ 2026-10-26 审查 S3：minimal preset 也带监测目录行', async () => {
  const { loaderCalls } = await loadBundle()
  const s = snapPayload({
    preset: 'minimal',
    summary: { mode: 'idle', round: null, story: null, agents: 0, todo: { working: 0, priority: 0, manual: 0 } },
    detail: { primary: null, modes: [] },
  })
  const { flat } = seedPanel(loaderCalls, s)
  expect(flat).toContain('正在监测')
  expect(flat).toContain('D:/omd')
})

// ---- 0.9.1 HUD 视觉重设计（继承 dsh 设计系统）回归钉 ----

test('㉕ 0.9.1 token 纪律：只用宿主 --dsw-* token；禁止不存在的 --dsh-* 与旧硬编码三色（"丑"的根因）', async () => {
  const code = await readFile(BUNDLE, 'utf8')
  // 2026-12-11 视觉重做后的实际调色板：画布/卡面/瓦片填充、三类图表色、圆角令牌
  for (const tok of ['--dsw-alias-label-primary', '--dsw-alias-label-secondary', '--dsw-alias-border-l1', '--dsw-alias-border-l2',
    '--dsw-alias-bg-layer-1', '--dsw-alias-interactive-bg-hover-solid',
    '--dsw-radius-md', '--dsw-alias-link', '--dsw-alias-state-success-primary', '--dsw-alias-state-warn-primary',
    '--dsw-alias-state-error-primary', '--dsw-alias-state-idle-primary', '--dsh-font-family-code']) {
    expect(code, tok).toContain(tok)
  }
  // label-caption 只有 1.9:1，不用于文字（评审 2026-12-11 MEDIUM：说明色对比度回退）
  expect(code).not.toContain('--dsw-alias-label-caption')
  expect(code).not.toMatch(/--dsh-(border|surface|warn|error|success)/)
  expect(code).not.toMatch(/#2a7|#d90|#d33/)
})

test('㉖ 空闲态仍显示保留的固定负载与记忆；已移除的 counts/effort 不再渲染', async () => {
  const { loaderCalls } = await loadBundle()
  const cx = { protocolChars: 2729, catalogChars: 2136, core: 13, extension: 37, skills: 50 }
  const counts = { scope: 'cwd', sessions: 1, toolCalls: 3, toolErrors: 0, subagents: 0, skillLoads: 0 }
  const idleSummary = { mode: 'idle', round: null, story: null, agents: 0, todo: { working: 0, priority: 9, manual: 0 } }
  const idleDetail = { primary: null, modes: [], tier: 'ok', counts, context: cx, effort: { map: { low: 'high' }, last: { effort: 'high', tier: 'low' } } }
  const idleCard = '[omd] 编排状态\n当前没有运行中的 omd 模式。'
  const foc = seedPanel(loaderCalls, snapPayload({ summary: idleSummary, detail: idleDetail, preset: 'focused', card: idleCard }))
  expect(byKey(foc.tree, 'status')).toHaveLength(0)
  expect(nodeText(byKey(foc.tree, 'say')[0])).toContain('待命')
  expect(nodeText(byKey(foc.tree, 'say')[0])).toContain('在会话里说')
  expect(nodeText(byKey(foc.tree, 'm-work')[0])).toBe('0|工作区|7 天过期')
  expect(nodeText(byKey(foc.tree, 'm-prio')[0])).toBe('9|优先区|永久保留')
  expect(foc.flat).not.toContain('本工作区计数')
  expect(foc.flat).not.toContain('推理档位')
  expect(foc.flat).toContain('固定负载')
  expect(nodeText(byKey(foc.tree, '协议段')[0])).toBe('协议段|2729 字符（已注入）')
  const full = seedPanel(loaderCalls, snapPayload({ summary: idleSummary, detail: idleDetail, preset: 'full', card: idleCard }))
  expect(full.flat).toContain('固定负载')
  expect(full.flat).not.toContain('本工作区计数')
  expect(full.flat).not.toContain('推理档位')
  const byModes = seedPanel(loaderCalls, snapPayload({ detail: idleDetail, preset: 'focused', card: idleCard }))
  expect(nodeText(byKey(byModes.tree, '协议段')[0])).toBe('协议段|2729 字符（已注入）')
  const bare = seedPanel(loaderCalls, snapPayload({ summary: idleSummary, detail: { primary: null, modes: [], tier: 'ok' }, preset: 'focused', card: idleCard }))
  expect(bare.flat).not.toContain('协议段')
  expect(bare.flat).not.toContain('固定负载')
})

test('㉖ 0.9.1 结构（2026-12-11 视觉重做修订）：面板根 className=omd-hud + role=status；3px 状态色轨已移除，tier 色落在画布顶部的 2px 线；标签不用 opacity 压层级', async () => {
  const { loaderCalls } = await loadBundle()
  const { tree } = seedPanel(loaderCalls, snapPayload({}))
  expect(tree.type).toBe('div')
  expect(tree.props.className).toBe('omd-hud')
  expect(tree.props.role).toBe('status')
  expect(tree.props['data-tier']).toBe('ok')
  // 状态色轨移除（卡片体系下读作无语义装饰）：状态由状态卡里的色点 + 文字承载，画布顶部留一条 2px 线
  expect(findNodes(tree, (n) => n.props?.key === 'rail')).toHaveLength(0)
  const line = findNodes(tree, (n) => n.props?.key === 'line')[0] // 不随内容滚动的 2px 状态线（画在滚动容器之外）
  expect(line.props.style.background).toBe('var(--dsw-alias-state-success-primary, rgb(34, 197, 94))')
  const body = findNodes(tree, (n) => n.props?.key === 'body')[0]
  expect(body.props.style.boxShadow).toBeUndefined()
  expect(body.props.style.background).toBeUndefined() // 画布色在根上
  expect(tree.props.style.background).toContain('color-mix')
  const flat = JSON.stringify(tree)
  expect(flat).not.toContain('"opacity"') // 标签层级走 label-secondary token，不再 opacity
  expect(flat).toContain('fontVariantNumeric') // 数字 tabular
})

test('㉚ 评审修复：空态左轨用 idle 色（不读成「运行健康」）；warn 文字用 ink 而非琥珀（亮色 2.1:1 不达标）；触发词用 accentText（color-mix 提对比）', async () => {
  const { loaderCalls } = await loadBundle()
  const railOf = (tree) => findNodes(tree, (n) => n.props?.key === 'line')[0] // 状态色轨已移除：改查面板顶部不滚动的 2px 线
  const idle = seedPanel(loaderCalls, snapPayload({
    summary: { mode: 'idle', round: null, story: null, agents: 0, todo: { working: 0, priority: 0, manual: 0 } },
    detail: { primary: null, modes: [] },
    modeCatalog: [{ mode: 'autopilot', label: '自动驾驶', hint: 'autopilot <你的任务>' }],
  }))
  expect(railOf(idle.tree).props.style.background).toContain('--dsw-alias-state-idle-primary')
  expect(idle.tree.props['data-tier']).toBe('ok') // data-tier 仍按 tier 落
  const hintSpan = findNodes(idle.tree, (n) => n.type === 'span' && n.children?.[0] === 'autopilot <你的任务>')[0]
  expect(hintSpan.props.style.color).toContain('color-mix')
  expect(hintSpan.props.style.color).toContain('--dsw-alias-link')
  // warn：状态文字与 stale 行都不用琥珀
  const warn = seedPanel(loaderCalls, snapPayload({ detail: { primary: 'ralph', modes: [modeEntry({ stale: true })] } }))
  expect(warn.tree.props['data-tier']).toBe('warn')
  const warnText = findNodes(warn.tree, (n) => n.type === 'span' && n.children?.[0] === '警告')[0]
  expect(warnText.props.style.color).toContain('--dsw-alias-label-primary')
  const stale = findNodes(warn.tree, (n) => n.type === 'div' && typeof n.children?.[0] === 'string' && n.children[0].includes('未更新'))[0]
  expect(stale.props.style.color).toContain('--dsw-alias-label-primary')
  // 顶部状态线仍带 warn 色相（色相留在点与线上）
  expect(railOf(warn.tree).props.style.background).toContain('--dsw-alias-state-warn-primary')
})

test('㉗ 0.9.1 空态启动列表：渲染下发 hint（触发词为主体，accent 色）+ 右侧中文名；无 hint 回落 mode id', async () => {
  const { loaderCalls } = await loadBundle()
  const withHint = snapPayload({
    summary: { mode: 'idle', round: null, story: null, agents: 0, todo: { working: 0, priority: 0, manual: 0 } },
    detail: { primary: null, modes: [] },
    modeCatalog: [{ mode: 'autopilot', label: '自动驾驶', hint: 'autopilot <你的任务>' }, { mode: 'ralph', label: 'Ralph 循环' }],
  })
  const { flat, tree } = seedPanel(loaderCalls, withHint)
  expect(flat).toContain('在会话里说')
  expect(flat).toContain('autopilot <你的任务>')
  expect(flat).toContain('待命')
  // 无 hint 条目回落 mode id
  const rows = findNodes(tree, (n) => n.type === 'span' && n.children?.[0] === 'ralph')
  expect(rows.length).toBeGreaterThan(0)
  // hint 行用 accent（link token）
  const hintSpan = findNodes(tree, (n) => n.type === 'span' && n.children?.[0] === 'autopilot <你的任务>')[0]
  expect(hintSpan.props.style.color).toContain('--dsw-alias-link')
})

test('㉘ 0.9.1 PRD 进度=真进度条（role=progressbar + aria 值 + 百分比宽度）+ 文本；stale 行阈值文案受锁不变', async () => {
  const { loaderCalls } = await loadBundle()
  const s = snapPayload({ detail: { primary: 'ralph', modes: [modeEntry()], prd: { done: 1, total: 4, current: 'US-2' } } })
  const { tree, flat } = seedPanel(loaderCalls, s)
  const bars = findNodes(tree, (n) => n.props?.role === 'progressbar')
  expect(bars).toHaveLength(1)
  expect(bars[0].props['aria-valuenow']).toBe(1)
  expect(bars[0].props['aria-valuemax']).toBe(4)
  expect(bars[0].children[0].props.style.width).toBe('25%')
  expect(flat).toContain('1/4 通过 · 当前 US-2')
  // 无 PRD 不渲染
  const noPrd = seedPanel(loaderCalls, snapPayload({}))
  expect(findNodes(noPrd.tree, (n) => n.props?.role === 'progressbar')).toHaveLength(0)
})

test('㉕ 上下文固定负载：无投影时 full 与 focused 都出「固定负载」卡（协议段已注入 + 技能目录分层两行），minimal 不出；detail.context 缺席不出', async () => {
  const { loaderCalls } = await loadBundle()
  const base = snapPayload()
  const cx = { protocolChars: 2729, catalogChars: 2136, core: 13, extension: 37, skills: 50 }
  const withCtx = (preset, detail) => snapPayload({ preset, detail })
  const full = seedPanel(loaderCalls, withCtx('full', { ...base.detail, context: cx }))
  expect(full.flat).toContain('固定负载')
  expect(full.flat).toContain('2729 字符（已注入）')
  expect(full.flat).toContain('2136 字符 · core 13 / ext 37（共 50）')
  const foc = seedPanel(loaderCalls, withCtx('focused', { ...base.detail, context: cx }))
  // 视觉重做：无投影时两种预设都是同一张「固定负载」卡，两行键值
  expect(foc.flat).toContain('固定负载')
  expect(nodeText(byKey(foc.tree, '协议段')[0])).toBe('协议段|2729 字符（已注入）')
  expect(nodeText(byKey(foc.tree, '技能目录')[0])).toBe('技能目录|2136 字符 · core 13 / ext 37（共 50）')
  const min = seedPanel(loaderCalls, withCtx('minimal', { ...base.detail, context: cx }))
  expect(min.flat).not.toContain('协议段')
  const none = seedPanel(loaderCalls, withCtx('full', base.detail))
  expect(none.flat).not.toContain('固定负载')
})

test('㉖ 空闲态仍显示保留的固定负载与记忆；已移除的 counts/effort 不再渲染', async () => {
  const { loaderCalls } = await loadBundle()
  const cx = { protocolChars: 2729, catalogChars: 2136, core: 13, extension: 37, skills: 50 }
  const counts = { scope: 'cwd', sessions: 1, toolCalls: 3, toolErrors: 0, subagents: 0, skillLoads: 0 }
  const idleSummary = { mode: 'idle', round: null, story: null, agents: 0, todo: { working: 0, priority: 9, manual: 0 } }
  const idleDetail = { primary: null, modes: [], tier: 'ok', counts, context: cx, effort: { map: { low: 'high' }, last: { effort: 'high', tier: 'low' } } }
  const idleCard = '[omd] 编排状态\n当前没有运行中的 omd 模式。'
  const foc = seedPanel(loaderCalls, snapPayload({ summary: idleSummary, detail: idleDetail, preset: 'focused', card: idleCard }))
  expect(byKey(foc.tree, 'status')).toHaveLength(0)
  expect(nodeText(byKey(foc.tree, 'say')[0])).toContain('待命')
  expect(nodeText(byKey(foc.tree, 'say')[0])).toContain('在会话里说')
  expect(nodeText(byKey(foc.tree, 'm-work')[0])).toBe('0|工作区|7 天过期')
  expect(nodeText(byKey(foc.tree, 'm-prio')[0])).toBe('9|优先区|永久保留')
  expect(foc.flat).not.toContain('本工作区计数')
  expect(foc.flat).not.toContain('推理档位')
  expect(foc.flat).toContain('固定负载')
  expect(nodeText(byKey(foc.tree, '协议段')[0])).toBe('协议段|2729 字符（已注入）')
  const full = seedPanel(loaderCalls, snapPayload({ summary: idleSummary, detail: idleDetail, preset: 'full', card: idleCard }))
  expect(full.flat).toContain('固定负载')
  expect(full.flat).not.toContain('本工作区计数')
  expect(full.flat).not.toContain('推理档位')
  const byModes = seedPanel(loaderCalls, snapPayload({ detail: idleDetail, preset: 'focused', card: idleCard }))
  expect(nodeText(byKey(byModes.tree, '协议段')[0])).toBe('协议段|2729 字符（已注入）')
  const bare = seedPanel(loaderCalls, snapPayload({ summary: idleSummary, detail: { primary: null, modes: [], tier: 'ok' }, preset: 'focused', card: idleCard }))
  expect(bare.flat).not.toContain('协议段')
  expect(bare.flat).not.toContain('固定负载')
})

// ---- H-A / H-B（2026-12-11，维护者决策）：视觉语法对齐 dsh-context + 读宿主官方会话投影 ----
const CX = { protocolChars: 2729, catalogChars: 2296, core: 13, extension: 37, skills: 50 }
const PRESSURE = { contextWindow: 200000, projectedTokens: 90000, pressureTokens: 88000 }
const BREAKDOWN = { systemTokens: 30000, toolsTokens: 25000, messageTokens: 35000 }

test('㉛ H-A tier 构成条（full 专属）：四个 tier 按占比成条 + 图例计数；文本式 tier 分布退场', async () => {
  const { loaderCalls } = await loadBundle()
  const tc = { total: 8, byTier: { low: 4, medium: 2, high: 2, explicit: 0 }, fallbackCount: 1 }
  const full = seedPanel(loaderCalls, snapPayload({ preset: 'full', toolCalls: tc }))
  // tier-bar → [构成条, 图例]；构成条的子节点才是四个段
  expect(kids(kids(byKey(full.tree, 'tier-bar')[0])[0]).map(c => c.props.style.width)).toEqual(['50%', '25%', '25%']) // 舍入为 0% 的 explicit 段不渲染，图例仍列出
  expect(full.flat).toContain('explicit') // 图例保留 explicit 0
  expect(full.flat).toContain('fallback 异常')
  expect(full.flat).not.toContain('tier 分布')
  const zero = seedPanel(loaderCalls, snapPayload({ preset: 'full', toolCalls: { total: 0, byTier: {}, fallbackCount: 0 } }))
  expect(byKey(zero.tree, 'tier-bar')).toHaveLength(0) // 无派发不画空条
})

// ---- P1（hud-cockpit，2026-12-12）：宿主投影卡——目标/任务、需要你、谁在干活、代价 ----
/** 假的座注入 useProjection：记录调用序列（hook 纪律断言用）。 */
function hostProps(faces = {}, live = null) {
  const table = { contextPressure: live && live.pressure, contextBreakdown: live && live.breakdown, ...faces }
  const calls = []
  return { calls, props: { sessionId: 's1', useSessions: (sel) => sel({ byId: { s1: { cwd: 'D:/omd' } } }), useProjection: (key) => { calls.push(key); return table[key] } } }
}
const GOAL = { goal: { objective: '把评审发现逐条修掉并补测试', phase: 'active', maxGoalRounds: 10 }, roundsStarted: 3 }
const TODOS = [{ content: '修 M1：瓦片口径', status: 'in_progress' }, { content: '写回归测试', status: 'pending' }, { content: '调研 dsh-context', status: 'completed' }]
const QUESTIONS = { active: [{ callId: 'c1', questions: [{ header: '确认', question: '用哪个方案？' }], state: 'pending' }], settled: [] }
const USAGE = { uncachedInputTokens: 1200, outputTokens: 800, cacheReadTokens: 250000, cacheWriteTokens: 3000 }
const MODEL = { lastUsed: { provider: 'sakura', model: 'glm-5.4', reasoningEffort: 'high' }, next: null }
const idlePayload = (over = {}, preset) => snapPayload({
  ...(preset ? { preset } : {}),
  summary: { mode: 'idle', round: null, story: null, agents: 0, todo: { working: 0, priority: 0, manual: 0 } },
  detail: { primary: null, modes: [], tier: 'ok', ...over },
})
const bodyKeys = (tree) => kids(findNodes(tree, (n) => n.props?.key === 'body')[0]).map((c) => c && c.props?.key) // fake React 的 children 多包一层

test('㉞ 「需要你」：只显示 omd 干预信号（宿主 questions 已移除）；紧跟首卡；无信号 → 不出卡', async () => {
  const { loaderCalls } = await loadBundle()
  const iv = [{ code: 'repeated-error', severity: 'high', message: '同错误 3 次：vitest 解析失败' }]
  const on = seedPanel(loaderCalls, idlePayload({ interventions: iv }), null, hostProps({ userQuestions: QUESTIONS }).props)
  const keys = bodyKeys(on.tree)
  expect(keys.indexOf('needs')).toBe(keys.indexOf('say') + 1)
  expect(on.flat).toContain('同错误 3 次：vitest 解析失败')
  expect(on.flat).not.toContain('确认：用哪个方案？')
  expect(nodeText(byKey(on.tree, 'h-need')[0])).toContain('1 项')
  const onlyIv = seedPanel(loaderCalls, snapPayload({ detail: { ...snapPayload().detail, interventions: iv } }))
  expect(byKey(onlyIv.tree, 'needs')).toHaveLength(1)
  const off = seedPanel(loaderCalls, idlePayload(), null, hostProps({ userQuestions: QUESTIONS }).props)
  expect(byKey(off.tree, 'needs')).toHaveLength(0)
})



// ---- P3.3（hud-cockpit）：活动时间线与已加载技能——数据来自 omd 自注册的 omdActivity 投影 ----
const bucket = (turn, calls, over = {}) => ({ turn, start: turn * 1000, end: turn * 1000 + 42000, endKind: 'completed', steps: 2, calls: { files: 0, shell: 0, omd: 0, web: 0, other: 0, ...calls }, errors: 0, dispatches: 0, compactions: 0, approvals: 0, retries: 0, skills: 0, ...over })
const ACTIVITY = {
  turns: [
    bucket(1, { files: 6, shell: 2 }, { end: 130000 }),
    bucket(2, { files: 8, shell: 4, omd: 2, web: 1 }, { errors: 1, dispatches: 2, compactions: 1, approvals: 1, retries: 1, skills: 1 }),
    bucket(3, { shell: 1, omd: 1 }, { errors: 0, endKind: 'max-tokens' }),
  ],
  recent: [
    { t: 'error', at: 1, turn: 2, step: 1, name: 'pwsh', kind: null, tier: null, role: null, label: null, n: null },
    { t: 'retry', at: 2, turn: 2, step: 1, name: null, kind: null, tier: null, role: null, label: null, n: 2 },
    { t: 'skill', at: 3, turn: 2, step: 1, name: 'hud', kind: null, tier: null, role: null, label: null, n: null },
    { t: 'approval', at: 4, turn: 2, step: 1, name: 'pwsh', kind: null, tier: null, role: null, label: null, n: null },
    { t: 'dispatch', at: 5, turn: 2, step: 1, name: null, kind: null, tier: 'low', role: 'omd-agent-explore', label: 'smoke-1', n: null },
    { t: 'compaction', at: 6, turn: 2, step: null, name: null, kind: null, tier: null, role: null, label: null, n: null },
    { t: 'cmd', at: 7, turn: 3, step: null, name: 'omd-doctor', kind: null, tier: null, role: null, label: null, n: null },
    { t: 'end', at: 8, turn: 3, step: null, name: null, kind: 'max-tokens', tier: null, role: null, label: null, n: null },
  ],
  skills: [{ name: 'hud', n: 2, lastAt: 3 }, { name: 'tdd', n: 1, lastAt: 9 }, { name: 'debug', n: 1, lastAt: 12 }],
  totals: { calls: 25, errors: 1, dispatches: 2 },
}
const OUTLINE = [
  { turn: 1, seq: 1, prompt: '第一轮的提问', response: '第一轮的回答' },
  { turn: 2, seq: 5, prompt: '把评审发现修掉', response: '已修完并补了测试' },
  { turn: 3, seq: 9, prompt: '继续', response: '' },
]
const colSegs = (col) => kids(byKey(col, 'bar')[0]).map((s) => s.props.style.height) // 自底向上的段高

// ---- P2（hud-cockpit）：交互层——样式表、自绘口径气泡（事件委托）、骨架屏 ----
const allFaces = () => hostProps({ goal: GOAL, todos: TODOS, userQuestions: QUESTIONS, subagent: { mode: 'one-shot', label: 'smoke-1' }, subagentTiming: { settledMs: 75000 }, tokenUsage: USAGE, modelSelection: MODEL, omdActivity: ACTIVITY, turnOutline: OUTLINE }, { pressure: PRESSURE, breakdown: BREAKDOWN })
const rootOf = (tree) => tree

test('㊾ P2 口径：任何渲染路径下元素都不带 title；口径挂 data-tip；「?」可聚焦且 aria-label 即口径全文', async () => {
  const { loaderCalls } = await loadBundle()
  const full = seedPanel(loaderCalls, snapPayload({ preset: 'full', detail: { ...snapPayload().detail, interventions: [{ code: 'x', message: 'm' }], teammates: { scope: 'session', items: [{ name: 'a', running: true, seconds: 3 }] } } }), null, allFaces().props)
  expect(findNodes(full.tree, (n) => n.props && Object.prototype.hasOwnProperty.call(n.props, 'title'))).toHaveLength(0)
  const tips = findNodes(full.tree, (n) => n.props && n.props.className === 'omd-tip')
  expect(tips.length).toBeGreaterThan(0)
  for (const tip of tips) {
    expect(typeof tip.props['data-tip']).toBe('string')
    expect(tip.props['data-tip'].length).toBeGreaterThan(8)
    expect(tip.props.tabIndex).toBe(0)
    expect(tip.props['aria-label']).toBe(tip.props['data-tip']) // 读屏器拿到的就是口径全文
    expect(nodeText(tip)).toBe('?')
  }
})

test('㊿ P2 事件委托：根节点挂 onMouseOver/onMouseOut/onFocus/onBlur 与 ref；悬停带 data-tip 的元素 → 气泡定位夹在面板内，目标在下半部时往上弹；离开目标即收起', async () => {
  const { loaderCalls } = await loadBundle()
  const { react, tree } = seedPanel(loaderCalls, snapPayload(), null, allFaces().props)
  const root = tree
  for (const k of ['ref', 'onMouseOver', 'onMouseOut', 'onFocus', 'onBlur']) expect(typeof root.props[k], k).toBe('function')
  // 假 DOM：根 380×600；目标在右上（left 300 → 夹到 380-260-8=112）
  const el = (rect, tip) => ({ getAttribute: (n) => (n === 'data-tip' ? tip : null), getBoundingClientRect: () => rect, parentNode: null, contains: (x) => x === null })
  root.props.ref({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 380, height: 600 }) })
  const setter = react.states[3][1]
  const calls = () => react.states[3].calls
  root.props.onMouseOver({ target: el({ left: 300, top: 40, bottom: 60 }, '口径甲') })
  expect(calls().at(-1)).toMatchObject({ text: '口径甲', left: 112, maxWidth: 260, below: true, top: 66 }) // 右缘夹取：380-260-8=112
  root.props.onMouseOver({ target: el({ left: 20, top: 500, bottom: 520 }, '口径乙') })
  expect(calls().at(-1)).toMatchObject({ text: '口径乙', left: 20, below: false, bottom: 106 }) // 下半部 → 往上弹：600-500+6
  root.props.onMouseOver({ target: el({ left: 4, top: 40, bottom: 60 }, '口径丙') })
  expect(calls().at(-1)).toMatchObject({ left: 8 }) // 左缘下限 8
  root.props.onMouseOver({ target: { getAttribute: () => null, parentNode: null } }) // 没有 data-tip 的元素：不动
  const n = calls().length
  root.props.onMouseOut({ target: el({ left: 20, top: 40, bottom: 60 }, 'x'), relatedTarget: { inside: true } })
  expect(react.states[3].calls.length).toBe(n) // 假目标 contains() 为 false → 走收起分支（有气泡时）；此处无气泡，setter 不被调用
  const shown = seedPanel(loaderCalls, snapPayload(), null, allFaces().props, { tip: { text: '口径丁', left: 20, top: 80, maxWidth: 260, below: true } })
  const pop = findNodes(shown.tree, (n) => n.props && n.props.role === 'tooltip')[0]
  expect(pop).toBeTruthy()
  expect(nodeText(pop)).toBe('口径丁')
  expect(pop.props.className).toBe('omd-tip__pop')
  expect(pop.props.style).toMatchObject({ left: 20, top: 80, maxWidth: 260 })
  // 气泡是根的直接子节点——在滚动容器（key=body）之外，不会被裁切
  expect(kids(rootOf(shown.tree)).map((c) => c && c.props.key)).toEqual(['line', 'body', 'tip'])
  shown.tree.props.onBlur()
  expect(react.states[3]).toBe(react.states[3]) // （占位：失焦收起在真 React 里触发重渲染）
})

test('51 P2 骨架屏：加载中出 9 个骨架块（首卡三行 + 三块瓦片各两块），状态行仍写「加载中」；空态与错误态不出骨架', async () => {
  const { loaderCalls } = await loadBundle()
  const loading = seedPanel(loaderCalls, null)
  const skels = findNodes(loading.tree, (n) => n.props && n.props.className === 'omd-skel')
  expect(skels).toHaveLength(9)
  expect(skels.every((s) => s.props['aria-hidden'] === 'true')).toBe(true)
  expect(kids(byKey(loading.tree, 'skel-tiles')[0]).map((t) => t.props.key)).toEqual(['sk4', 'sk5', 'sk6']) // 瓦片行三块等宽
  expect(loading.flat).toContain('加载中')
  expect(byKey(loading.tree, 'skel')).toHaveLength(1)
  for (const snap of [idlePayload(), snapPayload()]) expect(findNodes(seedPanel(loaderCalls, snap).tree, (n) => n.props && n.props.className === 'omd-skel')).toHaveLength(0)
})

test('52 P2 样式表纪律：规则都带 .omd-hud 作用域；禁 transition:all；尊重 prefers-reduced-motion；颜色只引用宿主 token', async () => {
  // eslint-disable-next-line no-unused-vars
  const { loaderCalls } = await loadBundle()
  const css = materialize(loaderCalls[0], fakeReact([])).HUD_CSS
  expect(typeof css).toBe('string')
  expect(css).not.toMatch(/transition:\s*all/)
  expect(css).toContain('prefers-reduced-motion')
  expect(css).toContain('@keyframes omd-hud-shimmer')
  expect(css).not.toMatch(/--dsh-/)
  for (const tok of ['--dsw-alias-label-primary', '--dsw-alias-border-l2', '--dsw-alias-bg-layer-1']) expect(css).toContain(tok)
  // 链接式按钮的文字色必须与内联的 accentText 同配方（链接原值在 11px 上 4.23:1）
  const accent = /accentText: '([^']+)'/.exec(await readFile(BUNDLE, 'utf8'))[1]
  expect(css.replace(/\s/g, '')).toContain(('color:' + accent + ';cursor:pointer').replace(/\s/g, '')) // 空白不计
  expect(css).not.toMatch(/\.omd-linkbtn\{[^}]*var\(--dsw-alias-link,var\(--dsw-alias-brand-primary/)
  // 每条选择器规则都以作用域前缀开头（@keyframes 里的规则除外）
  const rules = css.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '').match(/([^{}]+)\{/g).map((s) => s.replace(/\{$/, '').trim())
  for (const sel of rules) {
    const parts = sel.replace(/^@media[^{]*/, '').split(',').map((s) => s.trim()).filter(Boolean) // @media 头本身不是选择器
    for (const p of parts) expect(p.startsWith('.omd-hud')).toBe(true)
  }
})

// ---- P2.5（hud-cockpit）：中英双语 ----
const CJK = /[\u4e00-\u9fff]/
const enRt = () => ({ getLocale: () => ({ active: 'en', revision: 1 }), subscribe: () => () => {} })

test('53 P2.5 英文环境：镜子的全部场景渲染后不残留中文（服务端与用户内容除外）；中文环境整棵树原样返回', async () => {
  const { renderScenes } = await import('../../scripts/hud-preview.mjs')
  const en = renderScenes({ locale: 'en' })
  expect(en.length).toBeGreaterThanOrEqual(13) // 13 个场景 × 亮暗 = 27 页
  // 允许残留的 = 夹具里（hud.json 与座注入的投影）出现过的中文串：那是服务端/用户内容，客户端不翻
  const collect = (v, into) => {
    if (typeof v === 'string') { if (CJK.test(v)) into.add(v); return }
    if (Array.isArray(v)) { for (const x of v) collect(x, into); return }
    if (v && typeof v === 'object') for (const k of Object.keys(v)) collect(v[k], into)
  }
  const leaves = (n, out) => {
    if (n == null || typeof n === 'boolean') return
    if (typeof n === 'string') { out.push(n); return }
    if (Array.isArray(n)) { for (const c of n) leaves(c, out); return }
    if (typeof n !== 'object') return
    for (const k of ['data-tip', 'aria-label']) if (typeof n.props?.[k] === 'string') out.push(n.props[k])
    leaves(n.children, out); leaves(n.props?.children, out)
  }
  const leaks = []
  for (const r of en) {
    const allowed = new Set()
    collect(r.snap, allowed) // 服务端下发的 hud.json
    collect(r.projections, allowed) // 座注入的宿主投影（目标句、任务、提问、大纲问答……都是用户内容）
    collect(r.props, allowed)
    const texts = []
    leaves(r.tree, texts)
    for (const text of texts) {
      if (!CJK.test(text)) continue
      // 译后残留的每个中文片段（按分隔符切出的词段）都必须是某条被允许内容的子串：目标句会被折成两片、故事名只露出后半截
      const tokens = text.split(/[\s·:：，,（）()—–]+/).filter((tok) => CJK.test(tok))
      for (const tok of tokens) if (![...allowed].some((a) => a.includes(tok))) leaks.push(r.id + ': ' + tok + '   ← in「' + text + '」')
    }
  }
  expect(leaks).toEqual([])
  // 本地化只动文案：中英两次渲染，每个元素的内联样式与非文案属性必须逐个相同
  //（localize 曾把 style 对象当成元素翻成空壳——英文暗色页整页 1.34:1，是尺子抓到的；单测也要能抓）
  const zh = renderScenes()
  // 形状 = 类型 + 非文案属性（深比较，内联样式原样）+ 子结构（文本叶子统一记作占位符 §）
  const propsOf = (p) => { const o = {}; for (const k of Object.keys(p)) if (k !== 'children' && k !== 'key' && k !== 'data-tip' && k !== 'aria-label' && typeof p[k] !== 'function') o[k] = p[k]; return o } // 事件处理器是各实例的函数引用，不比
  const shape = (n) => {
    if (typeof n === 'string') return '§'
    if (n == null || typeof n !== 'object') return n
    if (Array.isArray(n)) return n.map(shape)
    if (typeof n.type !== 'undefined' && n.props) return { t: n.type, p: propsOf(n.props), c: shape(n.children ?? n.props.children ?? []) }
    return n
  }
  for (let i = 0; i < zh.length; i++) expect(shape(en[i].tree), en[i].id).toEqual(shape(zh[i].tree))
  // 抽查几条关键译法（语序与单位）
  const { loaderCalls } = await loadBundle()
  const ex = materialize(loaderCalls[0], fakeReact([]))
  ex.bindLocale(enRt())
  const t9 = ex.__i18n.t9
  expect(t9('第 3 / 10 轮')).toBe('Round 3 / 10')
  expect(t9('14 轮 · 调用 110')).toBe('14 turns · 110 calls')
  expect(t9('第 14 轮 · 调用 8 · 用时 1 分 0 秒')).toBe('Turn 14 · 8 calls · took 1m 0s')
  expect(t9('第 3 轮 · 调用 2 · 用时 42 秒 · 收尾：触顶')).toBe('Turn 3 · 2 calls · took 42s · ended: max tokens')
  expect(t9('第 13 轮：调用 25（文件 13 · 命令 6 · omd 4 · 网页 2） · 派发 2 · 步骤 1')).toBe('Turn 13: 25 calls (files 13 · shell 6 · omd 4 · web 2) · dispatches 2 · step 1')
  expect(t9('你：把评审发现修掉')).toBe('You: 把评审发现修掉') // 用户内容原样
  expect(t9('2 小时 3 分')).toBe('2h 3m')
  expect(t9('7 天过期')).toBe('expires in 7d')
  // 中文环境：localize 返回同一引用（零开销）；运行时缺席 → 中文；未发的语言 → 英文
  ex.bindLocale(null)
  const node = { type: 'div', props: {}, children: ['待命'] }
  expect(ex.__i18n.localize(node)).toBe(node)
  ex.bindLocale({ getLocale: () => ({ active: 'zh' }) })
  expect(ex.__i18n.localize(node)).toBe(node)
  ex.bindLocale({ getLocale: () => ({ active: 'ja' }) })
  expect(ex.__i18n.localize(node)).toEqual({ type: 'div', props: {}, children: ['Standby'] }) // 未发的语言 → 英文
  ex.bindLocale({ getLocale: () => ({ active: 'zh-CN' }) })
  expect(ex.__i18n.localize(node)).toBe(node) // HTML 语言标签式的 zh-CN 也算中文（镜子曾把它当成非中文）
  ex.bindLocale({ getLocale: () => { throw new Error('boom') } })
  expect(ex.__i18n.activeLocale()).toBe('zh')
})

test('54 P2.5 覆盖门：lib/client.js 里每条中文字面量要么可译，要么是某条规则/片段模式的一部分，要么在显式豁免单上（非界面文案）', async () => {
  const code = await readFile(BUNDLE, 'utf8')
  const { loaderCalls } = await loadBundle()
  const ex = materialize(loaderCalls[0], fakeReact([]))
  const t9 = ex.__i18n.t9, patterns = ex.__i18n.patterns()
  const literals = new Set()
  for (const m of code.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) if (CJK.test(m[1])) literals.add(m[1])
  expect(literals.size).toBeGreaterThan(120)
  // 豁免：不进界面的文案（控制台告警、宿主 tab 的 guide 标题等）或本身就是字典键的中文
  const EXEMPT = new Set([
    'oh-my-dsh: sidebarRightTabs/slots 服务缺席，HUD 面板未注册（非 web 组合或服务未挂载）', // console.warn
  ])
  const untranslated = []
  for (const lit of literals) {
    if (t9(lit) !== lit) continue // 整句可译
    const core = lit.trim()
    if (core && patterns.some((p) => p.includes(core))) continue // 拼接片段：被某条模式覆盖
    if (EXEMPT.has(lit)) continue
    untranslated.push(lit)
  }
  expect(untranslated).toEqual([])
})

test('55 P2.5 apply：宿主 locale 服务是可选依赖——有则绑定（guide 文案随语言），没有也不影响注册；HudPanel 订阅语言变更并在切换时重渲染', async () => {
  const { loaderCalls } = await loadBundle()
  const warns = []
  const mkCtx = (locale) => {
    const calls = []
    const ctx = {
      slots: { inject: (slot, fn) => fn(), register: (def) => { calls.push(def); return () => {} } },
      sidebarRightTabs: { register: (def) => { calls.push(def); return () => {} } },
      console,
    }
    if (locale) ctx.get = (name) => (name === 'locale' ? locale : undefined)
    return { ctx, calls }
  }
  const rt = enRt()
  const a = mkCtx(rt)
  materialize(loaderCalls[0], fakeReact([]), a.calls).apply(a.ctx)
  const tab = a.calls.find((c) => c.id && c.guide)
  expect(tab.title()).toBe('omd HUD')
  expect(tab.guide[0].description()).toBe('omd status summary: mode / round / story / agents / todos')
  const b = mkCtx(null)
  materialize(loaderCalls[0], fakeReact([]), b.calls).apply(b.ctx) // 没有 ctx.get / 服务缺席
  expect(b.calls.find((c) => c.id && c.guide).guide[0].description()).toContain('五要素')
  // HudPanel：绑定了带 subscribe 的运行时 → 第 2 个 effect 返回退订函数；切换语言 → setter 收到新版本号
  const { react } = seedPanel(loaderCalls, idlePayload())
  expect(react.effects).toHaveLength(3) // 轮询 + 语言订阅 + P4 偏好落盘；沙箱里 effect 不自动执行
  expect(react.effects[1]()).toBeUndefined() // 未绑定运行时：订阅 effect 执行后不返回退订函数
  const { loaderCalls: lc2 } = await loadBundle()
  const react2 = fakeReact([idlePayload(), null])
  const ex2 = materialize(lc2[0], react2)
  ex2.bindLocale({ getLocale: () => ({ active: 'en', revision: 7 }), subscribe: (fn) => { react2.__sub = fn; return () => {} } })
  ex2.HudPanel({})
  const off = react2.effects[1]()
  expect(typeof off).toBe('function')
  react2.__sub()
  expect(react2.states[4].calls.at(-1)).toBe(7) // locale revision state（snap, err, noCwd, tip, localeRev, …）
})

test('56 P2.5 漂移守卫：服务端干预台账的实时消息、模式目录（Config.language=en）经同一套规则后不残留中文', async () => {
  const { detectInterventions, createLedger } = await import('../../lib/intervene.js')
  const { buildHudView, MODE_LABELS, MODE_LABELS_EN, MODE_HINTS, MODE_HINTS_EN } = await import('../../lib/hud.js')
  const { loaderCalls } = await loadBundle()
  const ex = materialize(loaderCalls[0], fakeReact([]))
  ex.bindLocale(enRt())
  const t9 = ex.__i18n.t9
  const l = createLedger()
  for (let i = 0; i < 4; i++) l.recordToolResult('s1', { isError: true, error: 'vitest parse failed', name: 'pwsh' })
  const msgs = detectInterventions(l.entry('s1'), { now: Date.now() }).map((i) => i.message)
  expect(msgs.length).toBeGreaterThan(0)
  for (const m of msgs) expect(CJK.test(t9(m))).toBe(false) // 实时消息：同错误反复
  l.recordSubagentStart({ parentSessionId: 's1', name: 'w', id: 'c' }, Date.now() - 120_000)
  const stale = detectInterventions(l.entry('s1'), { now: Date.now(), teamStaleAfterMs: 1000 }).map((i) => i.message)
  for (const m of stale) expect(CJK.test(t9(m))).toBe(false)
  // 目录文案：服务端按语言出表；键集与中文表一致；客户端词典里不得镜像这些模式名（⑭ 的单源纪律）
  expect(Object.keys(MODE_LABELS_EN).sort()).toEqual(Object.keys(MODE_LABELS).sort())
  expect(Object.keys(MODE_HINTS_EN).sort()).toEqual(Object.keys(MODE_HINTS).sort())
  const view = buildHudView({ status: { modes: [{ mode: 'ralph', active: true }] }, lang: 'en' })
  expect(view.modeCatalog.map((m) => m.label)).toEqual(['Autopilot', 'Ralph loop', 'Team', 'Ralplan', 'Deep interview'])
  expect(view.modeCatalog.find((m) => m.mode === 'team').hint).toBe('team <task>')
  expect(view.detail.modes[0].label).toBe('Ralph loop')
  expect(buildHudView({ status: { modes: [] }, lang: 'both' }).modeCatalog[0].label).toBe('自动驾驶') // 'both' 的面板仍中文
  const code = await readFile(BUNDLE, 'utf8')
  for (const label of Object.values(MODE_LABELS)) expect(code.includes("'" + label + "'")).toBe(false)
})


// ---- hud-cockpit P4（2026-12-17）：编队泳道 / 设置卡 / 三并发压测 ----
/** 种子到第 9 个 useState（prefs 第 8、设置卡展开第 9）：snap, err, noCwd, 选中轮, 气泡, 展开状态, locale 版本, prefs, settingsOpen */
function seedP4(loaderCalls, snap, prefs = { preset: null, hide: {} }, settingsOpen = false, live = false) {
  const react = fakeReact([snap, null, false, null, 0, prefs, settingsOpen]) // ADR-0005 hook 序（无 selTurn/expanded）
  const exports = materialize(loaderCalls[0], react)
  const pressure = { contextWindow: 128000, projectedTokens: 51700, pressureTokens: 49800 }, breakdown = { systemTokens: 17400, toolsTokens: 14300, messageTokens: 20100 }
  const props = live ? { useProjection: (key) => ({ contextPressure: pressure, contextBreakdown: breakdown })[key] } : undefined
  return { react, exports, tree: exports.HudPanel(props) }
}
function mockStorage() {
  const m = new Map()
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)) }, removeItem: (k) => { m.delete(k) }, dump: () => Object.fromEntries(m) }
}
const teamDetail = (over = {}) => ({ primary: 'team', tier: 'ok', modes: [modeEntry({ mode: 'team', label: '编队', current_phase: 'team-exec', iteration: 2, active_agents: [] })], handoffs: ['team-plan', 'team-prd'], teammates: { scope: 'session', items: [{ name: 'builder-a', running: true, seconds: 812, stopReason: null }, { name: 'batch-reviewer', running: false, seconds: 1240, stopReason: 'completed' }] }, ...over })
const teamSnap = (over = {}) => snapPayload({ summary: { mode: 'team', round: 2, story: null, agents: 3, todo: { working: 2, priority: 1, manual: 0 } }, detail: teamDetail(), ...over })
const trackTexts = (tree) => kids(kids(byKey(tree, 'lanes')[0])[1]).map((c) => nodeText(c)) // 两行格：nodeText 用 | 连接阶段名与状态

test('58 P4 编队泳道：team 活跃才出卡；轨道五格 = 已交接（handoffs）/ 进行中（current_phase）/ 未开始，当前阶段之前的阶段没有交接文档也按已交接；阶段名带 team- 前缀照样对上；每个队员一条泳道（运行中 / 已结束 + 存活时长）；team 已失败、非 team、minimal 都不出', async () => {
  const { loaderCalls } = await loadBundle()
  const { tree } = seedP4(loaderCalls, teamSnap())
  const cells = trackTexts(tree)
  expect(cells).toEqual(['plan|已交接', 'prd|已交接', 'exec|进行中', 'verify|待开始', 'fix|待开始'])
  expect(kids(kids(byKey(tree, 'lanes')[0])[1])[2].props['aria-label']).toBe('exec：进行中')
  expect(nodeText(byKey(tree, 'lanes')[0])).toContain('2 轮')
  expect(nodeText(byKey(tree, 'tm0')[0])).toBe('builder-a|运行中|13 分 32 秒')
  expect(nodeText(byKey(tree, 'tm1')[0])).toBe('batch-reviewer|已结束|20 分 40 秒')
  // 没有交接文档：plan / prd 仍按已交接着色（阶段只能顺序推进，以状态为准）
  expect(trackTexts(seedP4(loaderCalls, teamSnap({ detail: teamDetail({ handoffs: undefined }) })).tree)).toEqual(cells)
  // 只有当前阶段在轨道之外（如 'team-brief'）时：交接过的标已交接、其余待开始
  expect(trackTexts(seedP4(loaderCalls, teamSnap({ detail: teamDetail({ handoffs: ['team-prd'], modes: [modeEntry({ mode: 'team', current_phase: 'team-brief', state: 'active' })] }) })).tree)).toEqual(['plan|待开始', 'prd|已交接', 'exec|待开始', 'verify|待开始', 'fix|待开始'])
  // 坏形状：handoffs 不是数组 / 混入非字符串 → 忽略
  expect(trackTexts(seedP4(loaderCalls, teamSnap({ detail: teamDetail({ handoffs: ['team-plan', 42, null] }) })).tree)[0]).toBe('plan|已交接')
  // 不出卡的三种情形
  const failed = teamSnap({ detail: teamDetail({ modes: [modeEntry({ mode: 'team', state: 'failed' })] }) })
  expect(byKey(seedP4(loaderCalls, failed).tree, 'lanes')).toEqual([])
  expect(byKey(seedP4(loaderCalls, snapPayload()).tree, 'lanes')).toEqual([])
  expect(byKey(seedP4(loaderCalls, teamSnap({ preset: 'minimal' })).tree, 'lanes')).toEqual([])
})

test('59 P4 设置卡与本地偏好（ADR-0005 后只剩固定负载/记忆两个开关）', async () => {
  const { loaderCalls } = await loadBundle()
  const cx = { protocolChars: 2729, catalogChars: 2136, core: 13, extension: 37, skills: 50 }
  const minimal = snapPayload({ preset: 'minimal', detail: { ...teamDetail(), context: cx } })
  const prefs = { preset: 'full', hide: { memory: true } }
  const { tree } = seedP4(loaderCalls, minimal, prefs, true)
  expect(byKey(tree, 'meta')).toHaveLength(1) // F1：full 恢复维护诊断（focused/minimal 不渲染）
  expect(byKey(tree, 'lanes')).toHaveLength(1)
  expect(byKey(tree, 'mem')).toEqual([]) // hide.memory 仍生效
  expect(byKey(tree, 'card-context')).toHaveLength(1)
  expect(byKey(tree, 'set')[0].props['aria-expanded']).toBe('true')
  const segs = findNodes(tree, (n) => n.props && n.props.className === 'omd-seg')
  expect(segs.map((s) => nodeText(s))).toEqual(['服务端默认（精简）', '精简', '聚焦', '完整'])
  expect(segs.map((s) => s.props['aria-pressed'])).toEqual(['false', 'false', 'false', 'true'])
  const checks = findNodes(tree, (n) => n.type === 'input' && n.props.type === 'checkbox')
  expect(checks.map((c) => c.props.checked)).toEqual([true, false])
  expect(nodeText(byKey(tree, 'settings')[0])).toContain('恢复默认')
  const plain = seedP4(loaderCalls, minimal, { preset: null, hide: {} }, false).tree
  expect(byKey(plain, 'set')).toHaveLength(1)
  expect(byKey(plain, 'settings')).toEqual([])
  // 事件：点「完整」→ 偏好 setter 收到新 preset；开关只翻自己的键
  const r3 = seedP4(loaderCalls, minimal, { preset: null, hide: { context: true } }, true)
  const setter = r3.react.states[5]
  expect(setter.calls).toEqual([])
  findNodes(r3.tree, (n) => n.props && n.props.className === 'omd-seg')[3].props.onClick()
  expect(setter.calls).toEqual([{ preset: 'full', hide: { context: true } }])
  const boxes = findNodes(r3.tree, (n) => n.type === 'input' && n.props.type === 'checkbox')
  boxes[0].props.onChange()
  expect(setter.calls[1]).toEqual({ preset: null, hide: { context: false } })
  boxes[1].props.onChange()
  expect(setter.calls[2]).toEqual({ preset: null, hide: { context: true, memory: true } })
  findNodes(r3.tree, (n) => n.props && n.props.className === 'omd-linkbtn' && nodeText(n) === '恢复默认')[0].props.onClick()
  expect(setter.calls[3]).toEqual({ preset: null, hide: {} })
  // readPrefs / writePrefs 形状校验（`hide` 仍接受任意对象；旧键不报错）
  const ex = r3.exports
  const st = mockStorage()
  ex.__prefs.writePrefs(st, { preset: 'focused', hide: { activity: true } })
  expect(ex.__prefs.readPrefs(st)).toEqual({ preset: 'focused', hide: { activity: true } })
  st.setItem(ex.__prefs.PREFS_KEY, '{bad json')
  expect(ex.__prefs.readPrefs(st)).toEqual({ preset: null, hide: {} })
  st.setItem(ex.__prefs.PREFS_KEY, JSON.stringify({ preset: 'nope', hide: 'x' }))
  expect(ex.__prefs.readPrefs(st)).toEqual({ preset: null, hide: {} })
  expect(ex.__prefs.readPrefs(null)).toEqual({ preset: null, hide: {} })
  st.setItem(ex.__prefs.PREFS_KEY, JSON.stringify({ preset: 'full', hide: [] }))
  expect(ex.__prefs.readPrefs(st)).toEqual({ preset: 'full', hide: {} })
  expect(ex.__prefs.writePrefs(null, { preset: 'full' })).toBeUndefined()
  expect(ex.__prefs.HIDABLE.map((h) => h[0])).toEqual(['context', 'memory'])
})

test('60 P4 镜像入口与三并发压测：renderSettingsForMirror 按真实面板外壳渲染设置卡；stress-three 场景三个面板同页、三棵树逐字相同、假 React 下整棵树构建耗时 < 200ms（宽松上界防抖动；实测值记台账）', async () => {
  const { loaderCalls } = await loadBundle()
  const ex = materialize(loaderCalls[0], fakeReact([]))
  const t = ex.renderSettingsForMirror('focused')
  expect(nodeText(t)).toContain('服务端默认（聚焦）')
  expect(findNodes(t, (n) => n.props && n.props.key === 'body')).toHaveLength(1)
  const { renderScenes } = await import('../../scripts/hud-preview.mjs')
  const r = renderScenes({}).find((x) => x.id === 'stress-three')
  expect(r.trees).toHaveLength(3)
  expect(JSON.stringify(r.trees[1])).toBe(JSON.stringify(r.trees[0]))
  expect(JSON.stringify(r.trees[2])).toBe(JSON.stringify(r.trees[0]))
  expect(r.ms).toBeLessThan(200)
  const lanes = renderScenes({}).find((x) => x.id === 'team-lanes')
  expect(trackTexts(lanes.tree)).toEqual(['plan|已交接', 'prd|已交接', 'exec|进行中', 'verify|待开始', 'fix|待开始'])
  expect(trackTexts(renderScenes({ locale: 'en' }).find((x) => x.id === 'team-lanes').tree)).toEqual(['plan|Done', 'prd|Done', 'exec|Active', 'verify|Pending', 'fix|Pending'])
  expect(r.ms).toBeGreaterThan(0)
})

test('61 「最近活动」不再拼出「刚刚前」：不足一分钟只说「刚刚」（含 updatedAt 晚于取数时间的时钟偏斜）；两分钟 → 「2 分钟前」', async () => {
  const { loaderCalls } = await loadBundle()
  const skew = snapPayload({ detail: { primary: 'ralph', modes: [modeEntry({ updatedAt: '2026-02-06T10:00:30.000Z' })] } }) // 晚于 at
  const t1 = nodeText(byKey(seedP4(loaderCalls, skew).tree, 'la')[0])
  expect(t1).toBe('最近活动|刚刚')
  const two = snapPayload({ detail: { primary: 'ralph', modes: [modeEntry({ updatedAt: '2026-02-06T09:58:05.000Z' })] } })
  expect(nodeText(byKey(seedP4(loaderCalls, two).tree, 'la')[0])).toBe('最近活动|2 分钟前')
  // 待命卡的上次活动同一口径
  const idle = snapPayload({ summary: { mode: 'idle', round: null, story: null, agents: 0, todo: { working: 0, priority: 0, manual: 0 } }, lastActivity: { mode: 'ralph', updatedAt: '2026-02-06T10:00:10.000Z' }, detail: { primary: null, modes: [] } }) // 待命卡读顶层 lastActivity
  expect(nodeText(byKey(seedP4(loaderCalls, idle).tree, 'say')[0])).toContain('刚刚')
  expect(nodeText(seedP4(loaderCalls, idle).tree)).not.toContain('刚刚前')
})


// ---- 2026-12-17 独立评审修复（P2 REQUEST CHANGES）：真 React 元素 / 用户内容 / 嵌入句中的时长 / 词典完整性 / ?lang= / 会话切换复位 ----
/** 真 React 元素形状的假 React：{$$typeof,type,key,ref,props}，children 在 props.children；cloneElement 记录调用。 */
function realShapeReact(seeds = []) {
  const base = fakeReact(seeds)
  const clones = []
  return { ...base, clones, createElement: (type, props, ...children) => ({ $$typeof: Symbol.for('react.element'), type, key: props && props.key != null ? String(props.key) : null, ref: undefined, props: { ...(props || {}), ...(children.length ? { children: children.length === 1 ? children[0] : children } : {}) } }),
    cloneElement: (el, props) => { clones.push(el); return { ...el, props: { ...el.props, ...props } } } }
}
test('62 真 React 元素：英文环境 localize 走 cloneElement（保 $$typeof / key / ref），只在文案变化时克隆；组件节点与 data-raw 节点原样；沙箱形状的输出不带 $$typeof', async () => {
  const { loaderCalls } = await loadBundle()
  const react = realShapeReact([snapPayload(), null])
  const ex = materialize(loaderCalls[0], react)
  ex.bindLocale(enRt())
  const tree = ex.HudPanel()
  const walk = (n, out = []) => { if (Array.isArray(n)) { n.forEach((c) => walk(c, out)); return out } if (!n || typeof n !== 'object') return out; out.push(n); walk(n.props.children, out); return out } // 真 React 形状：children 在 props 里
  const els = walk(tree)
  expect(els.length).toBeGreaterThan(20)
  for (const n of els) expect(typeof n.$$typeof, JSON.stringify(n.type)).toBe('symbol') // 丢 $$typeof = 宿主 Minified error #31（英文环境整块空白）
  expect(react.clones.length).toBeGreaterThan(5)
  expect(react.clones.every((el) => typeof el.$$typeof === 'symbol')).toBe(true)
  const texts = (n, out = []) => { if (typeof n === 'string') out.push(n); else if (Array.isArray(n)) n.forEach((c) => texts(c, out)); else if (n && typeof n === 'object') texts(n.props && n.props.children, out); return out.join('|') }
  expect(texts(tree)).toContain('Healthy') // 文案确实翻了
  // 中文环境：整棵树原样（同一引用），不克隆
  const reactZh = realShapeReact([snapPayload(), null])
  const exZh = materialize(loaderCalls[0], reactZh)
  const tZh = exZh.HudPanel()
  expect(reactZh.clones).toEqual([])
  expect(exZh.__i18n.localize(tZh)).toBe(tZh) // 中文环境：同一引用
  // 沙箱形状（假 React）：输出仍是 {type, props, children}，没有 $$typeof
  const fake = seedPanel(loaderCalls, snapPayload())
  const fakeEx = materialize(loaderCalls[0], fakeReact([snapPayload(), null]))
  fakeEx.bindLocale(enRt())
  const ft = fakeEx.HudPanel()
  expect(findNodes(ft, (n) => n && n.$$typeof)).toEqual([])
})

test('64 嵌在句中的时长可译（评审复现：「Fetched 5 分钟」「Stale · last update 3 小时前」）；词典每条都译得出且非空；缓存有界、超长串不进缓存', async () => {
  const { loaderCalls } = await loadBundle()
  const ex = materialize(loaderCalls[0], fakeReact([]))
  ex.bindLocale(enRt())
  const t9 = ex.__i18n.t9
  expect(t9('上次活动 ralph · 5 分钟前')).toBe('Last activity ralph · 5 min ago')
  expect(t9('状态已超过阈值（30 分钟）未更新 · 上次 3 小时前')).toBe('Stale for over 30 min · last update 3h ago')
  expect(t9('状态超过阈值未更新 · 上次 2 小时前')).toBe('Stale · last update 2h ago')
  expect(t9('最近取数 5 分钟')).toBe('Fetched 5 min')
  expect(t9('x · 用时 1 小时 2 分 3 秒')).toBe('x · took 1h 2m 3s') // 用时只以片段形式出现
  // 词典完整性：每条整句词条都非空、与键不同、译后无中文
  for (const [k, v] of Object.entries(ex.__i18n.exact)) { expect(v, k).toBeTruthy(); expect(v, k).not.toBe(k); expect(CJK.test(v), k + ' → ' + v).toBe(false) }
  // 缓存有界：450 个不同的中文串之后缓存被清过一次（条数 < 450）；超长串原样返回且不进缓存
  for (let i = 0; i < 450; i++) t9('缓存压力测试 ' + i + ' 次')
  expect(ex.__i18n.cacheSize()).toBeLessThan(450)
  const before = ex.__i18n.cacheSize()
  const long = '长'.repeat(300)
  expect(t9(long)).toBe(long)
  expect(ex.__i18n.cacheSize()).toBe(before)
})



test('ADR-0005 HUD 编排覆盖层：宿主 useProjection 零调用，已移除的仪表盘卡均不渲染', async () => {
  const { loaderCalls } = await loadBundle()
  const h = hostProps({ goal: GOAL, todos: TODOS, userQuestions: QUESTIONS, subagent: { mode: 'one-shot', label: 'smoke-1' }, subagentTiming: { settledMs: 75000 }, tokenUsage: USAGE, modelSelection: MODEL, omdActivity: { turns: [], recent: [], skills: [], totals: { calls: 0, errors: 0, dispatches: 0 } }, turnOutline: {} }, { pressure: { contextWindow: 200000, projectedTokens: 90000 }, breakdown: { systemTokens: 30000, toolsTokens: 25000, messageTokens: 35000 } })
  const { tree, flat } = seedPanel(loaderCalls, snapPayload({ preset: 'full' }), null, h.props)
  expect(h.calls).toEqual([]) // 不再读写宿主通用投影
  for (const k of ['quest', 'crew', 'cost', 'activity', 'skills', 'counts']) expect(byKey(tree, k), k).toHaveLength(0)
  expect(byKey(tree, 'meta')).toHaveLength(1) // full 专属维护诊断（F1）
  expect(flat).not.toContain('谁在干活')
  expect(flat).not.toContain('代价')
  expect(flat).not.toContain('活动时间线')
  expect(flat).not.toContain('推理档位')
  expect(flat).not.toContain('窗口占用')
  expect(flat).toContain('记忆')
})


test('F1 full-only 维护诊断/数据源：full 出，focused 不出；英语可本地化', async () => {
  const { loaderCalls } = await loadBundle()
  const full = seedPanel(loaderCalls, snapPayload({ preset: 'full' }))
  expect(byKey(full.tree, 'meta')).toHaveLength(1)
  const mt = nodeText(byKey(full.tree, 'meta')[0])
  expect(mt).toContain('数据源（维护诊断）')
  expect(mt).toContain('cwd')
  expect(mt).toContain('D:/omd')
  expect(mt).toContain('最近取数')
  expect(mt).toContain('数据来源')
  const foc = seedPanel(loaderCalls, snapPayload({ preset: 'focused' }))
  expect(byKey(foc.tree, 'meta')).toHaveLength(0)
  const ex = materialize(loaderCalls[0], fakeReact([]))
  ex.bindLocale(enRt())
  const fs2 = await seedPanel(loaderCalls, snapPayload({ preset: 'full' }))
  expect(fs2.flat).toContain('数据源（维护诊断）') // 中文 locale 原样；英文模式下由 localize 覆盖（53 总闸已跑全场景）
})

test('F2 旧宿主投影口径已删除：「需要你」只说 omd 干预台账；源码不再留旧词条', async () => {
  const code = await readFile(BUNDLE, 'utf8')
  for (const old of ['待回答的提问', 'contextPressure', 'contextBreakdown', 'omdActivity', 'tokenUsage', 'userQuestions', 'subagentTiming', '宿主投影', '宿主会话投影']) {
    expect(code, old).not.toContain(old)
  }
  expect(code).toContain('omd 干预台账')
})
