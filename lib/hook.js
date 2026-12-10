// lib/hook.js
// M3 c2-impl（T4②-B 裁决）：原生 cordis 插件消费宿主拦截点 agent/pre-step（canonical seam，
// dsh-hooks-claude-code 同款消费面——S2 F2 勘明「自研逻辑应写为原生拦截点插件，桥仅 CC 兼容
// 回退」）。UserPromptSubmit ≙ pre-step 携带新认领的用户输入：dsh-agent-loop 的 inbox.claim
// 消耗语义保证每条用户输入恰到达一次（后续 step 认领为空 ⇒ messages.length===0 直通）。
//
// 链路（S2 marker 链路工程化 + B1 语义收窄）：prompt → 确定性关键词检测（lib/keywords.js
// 注册表单一来源，零 LLM）→ 显式条目命中 → 模式状态预写 + 注入激活指引块；review 条目命中 →
// 只注入行内指引块（不写状态）；natural 条目与裸词/解释性提及/回显块 → 零成本直通（语义守卫
// 归模型层协议——B1 修复：确定性面不再对 natural/裸词预写状态架空模型层守卫）。
import { resolve } from 'node:path'
import { homedir } from 'node:os'
import { stateKey, assertSafeKeyId } from './state-domain.js'
import { KEYWORD_REGISTRY, ANCHORED_MATCH_RE } from './keywords.js'
import { renderLookoutBrief } from './lookout.js' // 0.9.0：激活块附带飞行前扫描摘要（纯渲染，扫描由 opts.lookout 注入）
import { HOOK_SOURCE, isOmdSource } from './sources.js'

// 注入消息的 source kind（producer-owned，v4 准入；单一来源 lib/sources.js）。此处 re-export 保持
// 既有导入面；值自 0.9.1 的 'oh-my-dsh:keyword-hook' 统一为宿主第三方约定 'plugin:oh-my-dsh:keyword-hook'
// （旧形态仍由 isOmdSource 识别，历史存档重扫惰性不变）。
export { HOOK_SOURCE }
// state.mjs 同款 prompt_echo 上限（写路径契约一致）
const ECHO_MAX = 1200

// 防误触发（关键词路由表守卫的确定性子集），按序剥离：
// ①模式回显/注入块字面（粘贴旧回显不自激——B1 场景）②fenced code ③行内代码 ④URL ⑤未配对反引号残留。
// 引号内/解释性提及等语义级守卫由模型层协议执行；explicit 条目另经锚定形态收窄（见 detectKeyword）。
const ECHO_BLOCK_RE = /\[(?:RALPH LOOP|MAGIC KEYWORD)[^\]]*\]/gi
const FENCE_RE = /```[\s\S]*?(?:```|$)/g
const INLINE_CODE_RE = /`[^`\n]*`/g
const URL_RE = /\b(?:https?|ftp):\/\/\S+/gi
const STRAY_BACKTICK_RE = /`+/g

/** 剥离不激活形态；检测输入的统一预处理（失效方向=过度剥离致漏检，绝不致误激活）。 */
export function stripNonActivating(text) {
  return String(text ?? '')
    .replace(ECHO_BLOCK_RE, ' ')
    .replace(FENCE_RE, ' ')
    .replace(INLINE_CODE_RE, ' ')
    .replace(URL_RE, ' ')
    .replace(STRAY_BACKTICK_RE, ' ')
}

/**
 * 确定性关键词检测（零 LLM）：按注册表数组序（优先级）。
 * - hook.match='token'：专属触发词子串（cancelomd/stopomd/code review 等——非裸词）。
 * - hook.match='anchored'：explicit 条目走 ANCHORED_MATCH_RE 行锚定/「用 X」形态（裸词不激活），
 *   且锚点前 8 字符内含疑问词即视为解释性提及 → 直通（B1 复审：'如何使用 ralph？' 不武装）。
 * - hook.match='messageStart'（2026-10-26 第二轮 S3，natural 武装）：触发词必须位于
 *   首行行首（剥离后），且首行含疑问词/疑问收尾 → 直通。'autopilot 怎么用？' 不武装，
 *   'autopilot 帮我做…' / '帮我做一个…' 武装——句首即强调用信号，疑问守卫防解释性提及。
 * - 无 hook 字段的条目（natural）：跳过——语义守卫归模型层协议（B1 修复核心）。
 * @returns {target, trigger, intent, hook} 命中项；未命中 null。
 */
export function detectKeyword(text) {
  const s = stripNonActivating(text)
  for (const entry of KEYWORD_REGISTRY) {
    const policy = entry.hook
    if (!policy) continue
    if (policy.match === 'anchored') {
      const pats = ANCHORED_MATCH_RE[entry.target] ?? []
      for (let pi = 0; pi < pats.length; pi++) {
        const m = pats[pi].exec(s)
        if (!m) continue
        // 刻板审查修复（报告二：跨行误杀，verifier 实测复现）：
        // ①行首 `x:` 锚定形态本身即强显式信号——不套疑问词守卫（其 m.index=行首，
        //   回望窗口会读到上一行行尾，把「这个怎么配置？\nralph: 跑任务」误杀）；
        // ②「用 X」形态保留守卫，但窗口不跨行（lineStart 收口）——上一行的疑问词
        //   不再误伤本行的显式调用。
        if (pi > 0) {
          // 「用 X」形态：m.index 覆盖的是边界字符（可能是换行本身），
          // 真实锚点=匹配串内「用」的位置；守卫窗口从锚点回望且不收跨行（lineStart 收口）
          const matchStart = m.index + m[0].indexOf('用')
          const lineStart = s.lastIndexOf('\n', matchStart - 1) + 1
          const lead = s.slice(Math.max(lineStart, matchStart - 8), matchStart + 1)
          if (/如何|怎么|怎样|什么|是否|能否|为何|咋/.test(lead)) continue
        }
        return { target: entry.target, trigger: entry.triggers[0], intent: entry.intent, hook: policy }
      }
      continue
    }
    if (policy.match === 'messageStart') {
      // 首行行首锚定 + 疑问守卫（S3）：剥离预处理已在入口完成（引号/代码块/URL 已剥）
      const firstLine = s.replace(/^\s+/, '').split('\n')[0] ?? ''
      const lower = firstLine.toLowerCase()
      for (const trigger of entry.triggers) {
        if (!lower.startsWith(trigger.toLowerCase())) continue
        if (/如何|怎么|怎样|什么|是否|能否|为何|咋|吗|呢|\?|？/.test(firstLine)) continue
        return { target: entry.target, trigger, intent: entry.intent, hook: policy }
      }
      continue
    }
    for (const trigger of entry.triggers)
      if (s.includes(trigger))
        return { target: entry.target, trigger, intent: entry.intent, hook: policy }
  }
  return null
}

/**
 * 命中后的模式状态初值（explicit 条目预写契约：active/started_at/current_phase/prompt_echo
 * + keyword_route 审计元数据；_meta 由 writeModeState 统一附加）。
 * provisional 语义（IC-20 修复，.omd/plans/ralplan-mode-state-lifecycle.md）：预写态是
 * 「未确认」状态——模型须以 expectUpdatedAt 续写接管（激活契约）方可绑定所有权；在模型
 * 接管前，任何会话的 state_write 可取代之（state.mjs 绑定谓词按 keyword_route.source
 * ==='keyword-hook' 合取签名识别，supersededBy/supersededAt 留痕）。leaf/subagent 会话
 * 对注入块正确拒绝激活后，残留预写态不再阻塞其他会话。
 */
export function buildArmedState({ entry, promptText, now = new Date() }) {
  return {
    active: true,
    started_at: now.toISOString(),
    current_phase: 'keyword-detected',
    prompt_echo: String(promptText ?? '').slice(0, ECHO_MAX),
    keyword_route: { target: entry.target, trigger: entry.trigger, intent: entry.intent, source: 'keyword-hook' },
  }
}

/**
 * 模式状态预写（二期②：走 storageDomain 域表——stateKey 键 + table.put；域写链天然
 * 原子落盘，_meta 契约与 state_write 逐字段一致（所有权归该会话，模型后续 state_write
 * 可续写）。预写无 CAS（provisional 语义由 keyword_route 合取签名识别，见 buildArmedState）。
 * @returns 写入键（诊断日志用）
 */
export async function writeModeState({ stateTable, sessionId, mode, state, now = new Date(), cwd }) {
  assertSafeKeyId('sessionId', sessionId)
  assertSafeKeyId('mode', mode) // G6 域安全：键拼装前置白名单（文案同旧 SAFE_ID）
  if (!stateTable || typeof stateTable.put !== 'function')
    throw new Error('writeModeState: stateTable 缺席——storageDomain 域未接入')
  const key = stateKey(cwd, mode, sessionId)
  await stateTable.put(key, {
    ...state,
    _meta: { mode, sessionId, updatedAt: now.toISOString(), updatedBy: sessionId },
  })
  return key
}

/** 经 state_read 自身实现（makeStateTools().read）读回——验收链「state_read 读回一致」的读路径。 */
export async function readBackViaStateRead({ stateTable, cwd, sessionId, mode }) {
  const { makeStateTools } = await import('./state/tools/state.mjs')
  return await makeStateTools({ table: stateTable }).read({ cwd, sessionId, mode })
}

/** 注入激活指引块（explicit 条目预写形态；[MAGIC KEYWORD] 约定同宿主 hook 惯例）。 */
export function renderActivationNotice({ entry, sessionId, updatedAt, lookoutBrief }) {
  const lines = [
    `✅ 已为你激活 omd「${entry.target}」模式（关键词路由命中）。`,
    `[MAGIC KEYWORD: ${entry.target}] omd 关键词路由命中：触发词 '${entry.trigger}'（intent=${entry.intent}）。`,
    `模式状态已由 keyword-hook 预写并激活（sessionId=${sessionId}，mode=${entry.target}，updatedAt=${updatedAt}）。`,
    `按路由表加载 ${entry.target} 对应 skill 并立即开始；首个 state_write 建议携 expectUpdatedAt=${updatedAt} 续写同一状态。`,
  ]
  // 0.9.0：飞行前危险扫描摘要随激活块注入（纯建议，≤6 行；lookout 抛错时由调用方置 null 不注入）
  if (typeof lookoutBrief === 'string' && lookoutBrief) lines.push('', lookoutBrief)
  return lines.join('\n')
}

/** 需要飞行前扫描的关键词模式（team 显式调用无 hook，由 skill 指引模型自调 omd_lookout）。 */
export const LOOKOUT_TARGETS = new Set(['autopilot', 'ralph'])

/**
 * 行内指引第二句按目标分流（2026-12-10 评估轮）：旧文案对 review / tdd 共用一句，点名了 omd 并不存在的
 * receiving-code-review / requesting-code-review（上游技能，全仓零命中）——tdd 命中时注入的竟是评审建议。
 * 只写 omd 已发售技能名；没有专属提示的目标只给第一句。
 */
const GUIDE_TIPS = new Map([ // Map 而非普通对象：按 target 查表不会命中原型键（constructor/toString）
  ['review', '评审发现先取证再下结论；交付前跑相关测试并附命令证据。'],
  ['tdd', '先约定接缝与期望值来源，再写第一个会红的测试。'],
])

/** 注入行内指引块（review 条目 note 纪律：指引而非完整 skill，绝不写模式状态）。 */
export function renderGuideNotice({ entry }) {
  const tip = GUIDE_TIPS.get(entry.target)
  return [
    `[关键词指引: ${entry.target}] 触发词命中（intent=${entry.intent}）——本条目为行内指引面，未激活任何模式状态。`,
    `如需完整流程：按路由表调用 ${entry.target} 对应 skill。${tip ? ' ' + tip : ''}`,
  ].join('\n')
}

/**
 * 人类输入判定（扫描面白名单）：只认 source.kind === 'user' 且非 omd 自产。
 * 宿主把 kind==='user' 视为「宿主鉴证的人类输入」（dsh-tool-goal hasDirectHumanInput），omd 自身
 * 的注入一律以 producer-owned kind 写出（lib/sources.js），因此「排除 omd 自产」对当前白名单是
 * 冗余保险——它钉住的是契约本身：即便日后白名单放宽，omd 的激活块/命令追问也绝不进扫描面
 * （追问文案里若出现触发词，否则会自激预写——0.9.1 前靠「文案恰好不含触发词」侥幸）。
 */
export function isHumanInput(m) {
  const kind = m?.source?.kind
  return kind === 'user' && !isOmdSource(kind)
}

/**
 * 展平消息数组为检测用文本（text 块联结；非文本块忽略）。
 * 来源过滤（B1 复审对齐）：claim 语义下消息无 role 字段视为用户输入；文本块排除
 * 扫描面收紧（v0.4.1，复验实测缺陷修复，严格白名单）：消息级只扫人类输入 seam
 * （isHumanInput）。role='user' 的消息流里还混有 tool 结果（kind=tool）、模型复述
 * （kind=model）、子代理回报 splice（无 source 的内存构造消息，headless 实测在案）与 omd
 * 自产注入（keyword-hook 激活块 / 斜杠命令追问，plugin:oh-my-dsh:*）——一律不扫：否则回报或
 * 追问里的触发词证据（如回归表格引用 cancelomd）会误触发模式预写。
 * 块级 tool 双保险保留；语义守卫主防线=锚定形态+否定前导守卫（不变）。
 */
function flattenText(messages) {
  return messages
    .filter(m => (m?.role === undefined || m.role === 'user') && isHumanInput(m))
    .flatMap(m => Array.isArray(m?.content) ? m.content : [])
    .filter(b => b?.type === 'text' && typeof b.text === 'string' && b.source?.kind !== 'tool')
    .map(b => b.text)
    .join('\n')
}

/**
 * 注册关键词 hook：ctx.on('agent/pre-step') 单监听器。
 * 契约：(1) 每条路径恰调用 next() 一次（写状态失败/会话锚缺失/检测异常均直通不阻断）；
 * (2) 未命中/非武装条目零成本直通；(3) 监听器自身绝不抛错（跟随 goal-round-driver 惯例）；
 * (4) 防盲覆写（B1 修复）：同会话同名模式已 active 时跳过预写与注入（不重置运行中状态）。
 * @param opts.createUserMessage 测试注入；默认动态 import('@deepseek-ai/dsh-llm')
 * @param opts.config omd Config（stateDir）
 */
export async function registerKeywordHook(ctx, opts = {}) {
  const createUserMessage = opts.createUserMessage ?? (await import('@deepseek-ai/dsh-llm')).createUserMessage
  if (typeof ctx.on !== 'function')
    throw new Error('宿主 ctx 缺少事件面（ctx.on）——无法消费 agent/pre-step 拦截点')
  const stateTable = opts.stateTable
  const logger = ctx.logger
  // C3 注册期预检（二期②改造）：域表缺席（storageDomain 未接入/storage 缺席）置 flag 并
  // 一次性显式 warn——命中路径跳过预写（不再 per-hit 刷屏）维持确定性直通；审计面不受影响。
  let stateTableUnavailable = stateTable && typeof stateTable.put === 'function'
    ? null
    : 'storageDomain 域未接入（stateTable 缺席）'
  if (stateTableUnavailable)
    logger?.warn?.(`[keyword-hook] ${stateTableUnavailable}——预写停用，命中将确定性直通（审计面 events/run-state 不受影响）`)

  ctx.on('agent/pre-step', async ({ agent, messages }, next) => {
    let appended = null
    try {
      const text = Array.isArray(messages) && messages.length > 0 ? flattenText(messages) : ''
      const entry = text ? detectKeyword(text) : null
      if (entry) {
        const sessionId = agent?.session?.header?.id
        const headerCwd = agent?.session?.header?.cwd
        const cwd = typeof headerCwd === 'string' && headerCwd.length > 0 ? headerCwd : process.cwd()
        // 刻板审查修复（报告二：锚回落无守卫）：会话锚 cwd 缺失且宿主进程 cwd 恰为
        // 用户主目录时拒绝预写——否则模式状态落 ~/.omd（污染主目录 + 项目侧假丢失），
        // 与 delegate.js 的 IC-12 isHomeAnchor 守卫同款纪律。
        const homeAnchor = !headerCwd && resolve(cwd) === resolve(homedir())
        if (typeof sessionId !== 'string' || sessionId.length === 0 || typeof cwd !== 'string') {
          logger?.warn?.(`[keyword-hook] 命中 '${entry.trigger}' 但会话锚缺失（sessionId/cwd 不可得）——直通`)
        } else if (homeAnchor) {
          logger?.warn?.(`[keyword-hook] 命中 '${entry.trigger}' 但会话锚 cwd 缺失且宿主 cwd 为主目录——拒绝落 ~/.omd，直通（请在工作区会话中重试）`)
        } else if (entry.hook.arm && !stateTableUnavailable) {
          // C3 预检失败形态：跳过预写（注册期已一次性告警），零成本直通
          // 防盲覆写：同会话同名模式已 active → 跳过预写与注入（不重置运行中状态，B1 场景③）
          const existing = await readBackViaStateRead({ stateTable, cwd, sessionId, mode: entry.target }).catch(() => null)
          if (existing?.active === true) {
            logger?.info?.(`[keyword-hook] '${entry.target}' 已活跃于本会话——跳过重置（防盲覆写）`)
          } else {
            const now = new Date()
            const key = await writeModeState({
              cwd, stateTable, sessionId, mode: entry.target,
              state: buildArmedState({ entry, promptText: text, now }), now,
            })
            logger?.info?.(`[keyword-hook] hit trigger='${entry.trigger}' target=${entry.target} session=${sessionId} key=${key}`)
            // 0.9.0：自治模式（autopilot/ralph）命中即跑飞行前扫描并随激活块注入——
            // 纯建议不阻断；lookout 抛错/超时一律置 null 不注入（hook 契约：检测异常直通）。
            let lookoutBrief = null
            if (LOOKOUT_TARGETS.has(entry.target) && typeof opts.lookout === 'function') {
              try { lookoutBrief = renderLookoutBrief(await opts.lookout({ brief: text, cwd })) } catch { lookoutBrief = null }
            }
            appended = renderActivationNotice({ entry, sessionId, updatedAt: now.toISOString(), lookoutBrief })
          }
        } else if (entry.hook.injectGuide) {
          // review 条目：只注入行内指引块（不写模式状态——注册表 note 纪律）
          appended = renderGuideNotice({ entry })
        }
      }
      // 未命中/锚缺失/非武装/写失败都落到这里：appended 保持 null（C3 零成本直通）
    } catch (error) {
      logger?.warn?.(`[keyword-hook] 处理失败（keyword 预写未执行，直通不阻断）: ${error?.message ?? error}`)
      appended = null
    }
    // 恰一次 next()（host 错误自然传播，与其他原生插件一致）
    const downstream = await next()
    if (appended && downstream && downstream.kind === 'enter') {
      const context = createUserMessage({ content: [{ type: 'text', text: appended }], source: { kind: HOOK_SOURCE } })
      return { ...downstream, messages: [...downstream.messages, context] }
    }
    return downstream
  })
  return true
}
