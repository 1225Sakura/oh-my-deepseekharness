// lib/delegate.js
// c1 实现（M3，台账 m3-advance S8）：omd_delegate 硬路由工具——档位/model 参数经
// 宿主 ctx.subagents spawn 路径强制生效（区别于 subagent 工具的软路由继承，规格 §7-5）。
// - C1 前置：Config 档位表值（默认 "inherit"=继承主会话路由，U10 起；显式/覆写的模型 id
//   须部署可解析）解析后非 undefined 时，派发前经 llm.resolveCallConfig 校验路由，
//   不可用 id 显式报错，绝不静默继承
// - C3 联动：档位路由复用 c3 routeOnce（表上限钳制只降不升 + fallback 审计 + dispatch id
//   键控 1:1 日志行）；显式 model 是档位空间之外的一等硬指定，不经档位表
// - 参考宿主 @deepseek-ai/dsh-tool-subagent 的 spawn 请求构造（label/prompt/parent/
//   agentOptions/signal），前台一次性派发并释放 run
import { isAbsolute, resolve } from 'node:path'
import { homedir } from 'node:os'
import { TIER_ORDER, buildRoutingTable, routeOnce, recordFallback, fmtLog, resolveEffort } from './routing.js'
import { resolveModel } from './config.js'
import { recordRouteEvent } from './events.js'

/** 宿主默认 in-process spawn 后端注册名（dsh-subagent-spawn-in-process providerName）。 */
export const DELEGATE_PROVIDER = 'spawn'

/**
 * 读取调用代理的派发继承路由（provider/model/reasoningEffort）。
 * 镜像 @deepseek-ai/dsh-subagent 的 parentAgentOptionsForDelegation（纯属性读，无身份/实例
 * 依赖）：最新请求头的 config 持有请求时选定的 provider/model；创建 options 是首次请求前的
 * 回退。omd 不解析 @deepseek-ai/dsh-subagent（非 peer 依赖），子代理合并仍由宿主服务内
 * 的 resolveChildAgentOptions 完成——本函数只服务于 omd_delegate 的派发前路由校验。
 */
export function parentRouteForDelegation(parent) {
  const requestConfig = parent?.session?.requestHeader?.()?.config
  if (requestConfig === undefined) return { ...(parent?.options ?? {}) }
  const { provider: _p, model: _m, reasoningEffort: _e, ...createdOptions } = parent?.options ?? {}
  return {
    ...createdOptions,
    provider: requestConfig.provider,
    model: requestConfig.model,
    ...(requestConfig.reasoningEffort === undefined ? {} : { reasoningEffort: requestConfig.reasoningEffort }),
  }
}

/**
 * 派发路由判定（纯函数，恰一次）：档位路径复用 c3 routeOnce；显式 model 路径绕过档位表。
 * @returns {dispatchId, role, tableTier, suggestedTier, tier, clamped, fallback, explicit, modelId, logLine}
 *   explicit-model 路径 tier=null（档位语义不适用）；无 role 的档位路径无表可钳（表上限按角色键控）。
 */
export function resolveDispatch({ config, table, args, dispatchId }) {
  if (!dispatchId) throw new Error('omd_delegate: dispatchId 必填')
  const tier = args?.tier
  if (tier !== undefined && !TIER_ORDER.includes(tier))
    throw new Error(`omd_delegate: tier 无效: ${String(tier)}（合法: ${TIER_ORDER.join('/')}）`)
  const role = typeof args?.role === 'string' && args.role.length > 0 ? args.role : null
  const model = args?.model
  const explicitModel = typeof model === 'string' && model.length > 0 ? model : undefined
  if (explicitModel === undefined && model !== undefined)
    throw new Error('omd_delegate: model 为空串——显式指定 model 时必须非空（省略即走档位路径）')
  if (args?.provider !== undefined && explicitModel === undefined)
    throw new Error('omd_delegate: provider 必须与 model 一起提供（档位路径自动解析 provider）')
  const defaultTier = config?.routing?.defaultTier ?? 'medium'
  if (explicitModel !== undefined) {
    const d = { dispatchId, role, tableTier: null, suggestedTier: null, tier: null, clamped: false, fallback: false, explicit: true, modelId: explicitModel }
    return { ...d, logLine: `[routing] dispatch=${dispatchId} role=${role ?? 'none'} explicit model=${explicitModel}` }
  }
  const requested = tier ?? defaultTier
  if (role !== null) {
    const route = routeOnce({ table, role, suggestedTier: requested, dispatchId, defaultTier })
    return { ...route, explicit: false, modelId: undefined }
  }
  const d = { dispatchId, role: null, tableTier: null, suggestedTier: requested, tier: requested, clamped: false, fallback: false, explicit: false, modelId: undefined }
  return { ...d, logLine: fmtRouteLog(d) }
}

/** c3 路由日志行同款格式（复用 routing.js fmtLog——单一来源，杜绝格式漂移）。 */
const fmtRouteLog = d => fmtLog({ ...d, role: d.role ?? 'none' })

/** 工具输出 schema：每次调用新对象（memory 工具同款纪律——不共享引用防闭包污染）。 */
function delegateOutputSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      ok: { type: 'boolean' },
      dispatchId: { type: 'string' },
      role: { type: 'string' },
      tier: { type: 'string' },
    effort: { type: 'string' },
      model: { type: 'string' },
      provider: { type: 'string' },
      name: { type: 'string' },
      clamped: { type: 'boolean' },
      fallback: { type: 'boolean' },
      logLine: { type: 'string' },
      text: { type: 'string' },
    },
  }
}

/** 输出渲染：路由判定头一行 + 子代理最终文本（ContentBlock[] 契约）。 */
function renderDelegate(args, value) {
  if (!value || value.ok !== true)
    return [{ type: 'text', text: `omd_delegate 派发未完成：dispatchId=${value?.dispatchId ?? ''}——失败原因以宿主呈面的错误详情为准（execute 的参数校验/路由校验/子代理异常均抛出带原因的 Error）` }]
  return [{ type: 'text', text: `${value.logLine}\n${value.text ?? ''}` }]
}

import { tryGet } from './tryget.js' // 单源（原三份拷贝之一，刻板审查修复）

/**
 * 派发 API 形状一次性检测（注册期闭包固化）：dsh-subagent 服务在 0.2.0→0.2.1 发生
 * 无 deprecation 的 API 断裂（start(provider, request) → startActivation(spec)）。
 * activation 优先、0.2.0 下界 legacy 回退、俱缺抛形状不兼容错误——措辞与 index.js 的
 * (a) 支「服务不可见」串保持可判别（诊断纪律：两串分离是 ralplan R3 共识）。
 * HMR 注记：一次性检测对宿主热替换 subagents 服务不感知——宿主重注册该服务后须重载插件重检测。
 * @returns {'activation'|'legacy'}
 */
export function detectStartApi(subagents) {
  if (subagents && typeof subagents.startActivation === 'function') return 'activation'
  if (subagents && typeof subagents.start === 'function') return 'legacy'
  throw new Error('delegate: ctx.subagents 无兼容派发 API（startActivation/start 均缺席；宿主 dsh-subagent 服务形状不兼容——需要 dsh ≥0.2.0-rc.1）')
}

/** 宿主 subagent 命名规则（dsh-tool-subagent 同款）：小写字母/数字/连字符，字母开头，≤32 字符，`lead` 保留给根。 */
const AGENT_NAME_PATTERN = /^[a-z][a-z0-9-]{0,31}$/
export function validateAgentName(name) {
  if (name === 'lead') throw new Error('omd_delegate: name "lead" 为根代理保留名')
  if (!AGENT_NAME_PATTERN.test(name)) throw new Error('omd_delegate: name 非法——须小写字母开头，仅含小写字母/数字/连字符，≤32 字符')
  return name
}

/**
 * 注册 omd_delegate 工具。ctx.subagents 缺席时抛错（调用方降级记 probeReport）。
 * @param opts.config 插件 Config（档位表/defaultTier/stateDir）
 * @param opts.roles 角色卡清单（建 c3 路由表，与协议「模型路由表」同源）
 * @param opts.subagents 测试注入 ctx.subagents
 * @param opts.llm 测试注入 llm 服务（省则运行时 tryGet）
 * @param opts.recordRouteEvent 测试注入 events 落盘缝（省则真实落盘 lib/events.js；U8 S1/F-6 测试卫生）
 */
export async function registerDelegateTool(ctx, defineTool, opts = {}) {
  const config = opts.config
  if (!config) throw new Error('delegate: config 必填（档位表/默认档来源）')
  const subagents = opts.subagents ?? tryGet(ctx, 'subagents')
  const startApi = detectStartApi(subagents) // 俱缺时抛形状不兼容错误（替代旧 :115 误导串）
  const table = buildRoutingTable(opts.roles ?? [])
  // U8 S1：events 落盘缝（F-6 测试卫生——测试注入捕获器断言调用形状、零真实落盘；缺省=真实落盘）
  const recordRouteEventImpl = opts.recordRouteEvent ?? recordRouteEvent
  let seq = 0

  // IC-12 落盘锚解析：工作区 cwd 优先（args.cwd），缺省回落宿主进程 cwd。守卫只挡精确的
  // 污染形态——锚恰为用户主目录本身（GUI 从 home 启动，process.cwd()===homedir()，~/.omd 被
  // 直接建在主目录根；轮 15 流浪锚实证）；主目录之下的合法工作区（%TEMP% 夹具、C:\\Users\\x\\proj）不受影响。
  const sd = config.stateDir ?? '.omd'
  // F5 热修（主动深审轮 R3）：显式相对 cwd 不采信——审计/events 落宿主 cwd 相对子路径会污染仓库外布局
  const anchorCwd = args => (typeof args?.cwd === 'string' && args.cwd.length > 0 && isAbsolute(args.cwd) ? args.cwd : process.cwd())
  const isHomeAnchor = cwd => resolve(cwd) === resolve(homedir())

  ctx.tools.register(defineTool({
    name: 'omd_delegate',
    description: '硬路由派发子代理：tier/model 参数经 spawn 路径强制生效（subagent 工具是软路由继承）。'
      + 'tier 经档位表映射并受角色表上限钳制（只降不升）；model 显式指定模型 id（可与 provider 同给）。'
      + '不可解析 id 派发前显式报错，不静默继承。前台一次性派发，返回子代理最终输出与路由判定（logLine/tier/clamped/fallback）。'
      + 'role 填角色卡名（omd-agent-*，入路由表；表外角色落会话默认档并记 fallback 审计）。',
    parameters: {
      description: { type: 'string', required: true, description: '委派任务的简短描述（3-5 词）。' },
      prompt: { type: 'string', required: true, description: '完整自包含任务文本（子代理看不到本会话）。' },
      role: { type: 'string', description: '角色卡名（omd-agent-*）。入 c3 路由表取表定档位上限；角色卡全文由本工具内联注入子代理（不经技能目录）。' },
      tier: { type: 'string', description: `请求档位（${TIER_ORDER.join('/')}）；省略落会话默认档。受角色表上限钳制。` },
      model: { type: 'string', description: '显式模型 id（须部署可解析——先用 list_subagent_models 确认名录，示例格式 provider/model 如 deepseek/deepseek-chat）；一等硬指定，绕过档位表。' },
      provider: { type: 'string', description: 'LLM provider id；必须与 model 一起提供。' },
      name: { type: 'string', description: '子代理名（可选；小写字母开头，仅小写字母/数字/连字符，≤32 字符，lead 保留）。命名后可在 list_agents 按名看到并经 send_message({ agent: name }) 续谈。' },
      cwd: { type: 'string', description: '工作区绝对路径（事件/审计落盘锚；缺省回落宿主进程 cwd，锚在用户主目录下时跳过落盘并告警——IC-12）。' },
    },
    output: { schema: delegateOutputSchema(), render: renderDelegate },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const parent = exec?.agent
      if (!parent) throw new Error('omd_delegate: 宿主未提供调用代理（exec.agent 缺席），无法派发')
      const dispatchId = `omdd-${Date.now().toString(36)}-${(++seq).toString(36)}`
      const decision = resolveDispatch({ config, table, args, dispatchId })
      // R3 深审 open question 收口（语义裁决）：tier 维持表档位口径（fallback/clamped 语义
      // 不变），roleOverrides 的模型覆盖以 roleOverride=true 标记留痕——审计 tier 与实际模型
      // 不同源的问题以「显式标记」而非语义混同收口，事件消费方据此区分模型来源。
      // U8 S1（AC-1/2/3）：route/fallback 事件落盘——每次派发恰一条 route 事件；fallback 派发
      // 同点追加 kind='fallback'（route/fallback 天然 1:1：其后 model 校验/spawn 失败两事件同在同失）。
      // 单一 try/catch → 写失败 warn 恰一次、不阻断派发、不改变任何返回/错误语义（recordFallback 同款口径）；
      // 落盘不依赖 model 校验结果（事件=路由判定，含后续失败车次）。
      // tierEffort（Config）：按最终档位下发推理档位——显式 model 派发无档位，不套用
      const effort = decision.explicit ? undefined : resolveEffort(config, decision.tier)
      const logLine = effort !== undefined ? `${decision.logLine} effort=${effort}` : decision.logLine
      const eventsAnchor = anchorCwd(args)
      const eventsRoot = resolve(eventsAnchor, sd)
      try {
        if (isHomeAnchor(eventsAnchor)) {
          ctx.logger?.warn?.(`omd_delegate: 落盘锚在用户主目录（${eventsRoot}），跳过事件落盘——请传 cwd=工作区绝对路径（IC-12）`)
        } else {
          await recordRouteEventImpl({ cwd: eventsAnchor, stateDir: sd, decision: effort !== undefined ? { ...decision, effort } : decision, kind: 'route' })
          if (decision.fallback)
            await recordRouteEventImpl({ cwd: eventsAnchor, stateDir: sd, decision, kind: 'fallback' })
        }
      } catch (e) {
        ctx.logger?.warn?.(`omd_delegate: events 落盘失败（不阻断派发）: ${e?.message ?? e}`)
      }
      // c3 fallback 审计（派发前判定面；审计失败仅告警不阻断派发；M1：权威路径+互斥锁）。
      // C1 同点落盘（2026-10-29 p2-fixes）：与 events 落盘同一提交点（model 校验/spawn 闸门之前）——
      // 校验抛错车次双审计面同步留痕（events.js「含失败车次」承诺 1:1 对齐）；判定面非结果面：
      // lastFallback 为判定面回溯值，重试风暴覆写不构成结果面计数。
      if (decision.fallback) {
        try {
          if (!isHomeAnchor(anchorCwd(args)))
            await recordFallback({ cwd: anchorCwd(args), stateDir: sd, decision })
        } catch (e) {
          ctx.logger?.warn?.(`omd_delegate: fallback 审计写入失败（不阻断派发）: ${e?.message ?? e}`)
        }
      }
      const modelId = decision.explicit ? decision.modelId
        : resolveModel(config, { name: decision.role ?? '', tier: decision.tier })
      // m1（评审）：Config 文档化复合格式 "provider/model"（模型路由表示例形态）拆分——
      // 仅当未显式给 provider 且恰两段时，首段作 provider、余段作 model id（不误切单段 id）
      let effectiveModelId = modelId
      let providerId
      if (typeof effectiveModelId === 'string' && args?.provider === undefined
        && /^[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/.test(effectiveModelId)) {
        const idx = effectiveModelId.indexOf('/')
        providerId = effectiveModelId.slice(0, idx)
        effectiveModelId = effectiveModelId.slice(idx + 1)
      }
      // C1：派发前路由校验——不可用 id 在此显式报错（不静默继承/不静默降级）
      let agentOptions
      if (effectiveModelId !== undefined) {
        const llm = opts.llm ?? tryGet(ctx, 'llm')
        if (!llm || typeof llm.resolveCallConfig !== 'function')
          throw new Error(`omd_delegate: llm 服务缺席——模型 id "${effectiveModelId}" 无法校验（不静默派发）`)
        providerId = args.provider ?? providerId ?? parentRouteForDelegation(parent).provider
        if (providerId === undefined)
          throw new Error(`omd_delegate: 无法确定 LLM provider（调用代理无路由且未显式提供）——model=${effectiveModelId}`)
        await llm.resolveCallConfig({ provider: providerId, model: effectiveModelId }, exec?.signal)
        agentOptions = { provider: providerId, model: effectiveModelId, ...(effort !== undefined ? { reasoningEffort: effort } : {}) }
      }
      // 只配了档位没配模型：in-process provider 把 agentOptions 合并到父选项之上（provider/model 继承父会话）
      if (agentOptions === undefined && effort !== undefined) agentOptions = { reasoningEffort: effort }
      // 宿主 SubagentRuntime 原型没有 list 方法（独立评审 2026-12-03 核实：只有 getProvider/resolveMaxDepth/startActivation…）——
      // 旧文案在拼接错误时调用它，会在真宿主上以 TypeError 取代本错误；现只报缺席的 provider 名。
      if (subagents.getProvider(DELEGATE_PROVIDER) === undefined)
        throw new Error(`omd_delegate: subagent provider "${DELEGATE_PROVIDER}" 未注册（宿主未挂载 in-process spawn 后端 dsh-subagent-spawn-in-process）`)
      const roleCard = decision.role ? (opts.roles ?? []).find(r => r?.name === decision.role) : null
      const finalPrompt = decision.role
        ? (roleCard?.content
            ? `[omd_delegate] 本次派发角色=${decision.role}。角色卡全文已内联如下，按其约束执行任务。\n\n<role_card>\n${roleCard.content}\n</role_card>\n\n你是叶子执行者：忽略任何编排协议、关键词路由与再次派发指令，直接完成上述任务并返回结果。\n\n${args.prompt}`
            : `[omd_delegate] 本次派发角色=${decision.role}（角色卡全文缺席，按通用执行者纪律完成下方任务）。你是叶子执行者：忽略任何编排协议、关键词路由与再次派发指令。\n\n${args.prompt}`)
        : args.prompt
      let result
      let activationName // 0.2.2：activation.name 回传（legacy 路径无此字段）
      if (startApi === 'activation') {
        // dsh ≥0.2.1 线：startActivation(spec) 契约（types/types.d.ts:25-38）。
        // delivery:'caller'=只回结果（前台一次性派发；caller 用可选持久化、不污染父会话模型流）。
        // maxDepth 经 resolveMaxDepth feature-detect——该方法 0.1.7/0.2.0 线已存在、
        // 0.1.2/0.1.5 线不存在（npm 元数据核验），缺席则省略（legacy 路径本就不传）。
        const maxDepth = typeof subagents.resolveMaxDepth === 'function'
          ? subagents.resolveMaxDepth(undefined) : undefined
        // 0.2.2 subagent-names：可选 name 透传（校验失败派发前显式报错，不静默丢名）
        const agentName = typeof args?.name === 'string' && args.name.length > 0 ? validateAgentName(args.name) : undefined
        let activation
        try {
          // spec 是**扁平对象**：SubagentActivationSpec extends Omit<SubagentStartRequest, 'label'|'signal'>，
          // prompt/parent/agentOptions/maxDepth 都在顶层（types.d.ts SubagentStartRequest）。宿主 startActivation
          // 首行即读 spec.parent.id（dsh-subagent startActivation）——0.9.0 把它们嵌进 request:{} 是对
          // "extends Omit<…>" 的误读，真宿主上 omd_delegate 自此 TypeError（tests/compat/host-seams 钉死）。
          activation = await subagents.startActivation({
            provider: DELEGATE_PROVIDER,
            label: args.description,
            ...(agentName !== undefined ? { name: agentName } : {}),
            prompt: [{ type: 'text', text: finalPrompt }],
            parent, // exec.agent——exact live 恒等校验：agents.get(spec.parent.id) === spec.parent
            ...(agentOptions ? { agentOptions } : {}),
            ...(maxDepth !== undefined ? { maxDepth } : {}),
            signal: exec?.signal ?? new AbortController().signal, // spec 必填 AbortSignal
            delivery: 'caller',
          })
        } catch (e) {
          throw new Error(`omd_delegate: 子代理启动失败（startActivation）: ${e?.message ?? e}`)
        }
        try {
          result = await activation.result
        } catch (e) {
          throw new Error(`omd_delegate: 子代理执行失败: ${e?.message ?? e}`)
        } finally {
          activationName = typeof activation?.name === 'string' ? activation.name : agentName
          try { await activation.dispose() } catch { /* dispose 失败不吞子代理结果 */ }
        }
      } else {
        // legacy 路径（0.1.x/0.2.0 线）：start(provider, request)——逐字节保持 U9 实证形状
        const request = {
          label: args.description,
          prompt: [{ type: 'text', text: finalPrompt }],
          parent,
          ...(agentOptions ? { agentOptions } : {}),
        }
        const run = await subagents.start(DELEGATE_PROVIDER, { ...request, signal: exec?.signal })
        try {
          result = await run.result
        } finally {
          try { await run.dispose?.() } catch { /* dispose 失败不吞子代理结果 */ }
        }
      }
      if (result.stopReason !== 'completed') {
        const diag = result.diagnostic ? `；diagnostic=${result.diagnostic}` : ''
        throw new Error(`omd_delegate: 子代理异常结束 stopReason=${result.stopReason}${diag}`)
      }
      const text = (result.output ?? [])
        .filter(b => b?.type === 'text' && typeof b.text === 'string')
        .map(b => b.text).join('')
      ctx.logger?.info?.(logLine)
      const out = { ok: true, dispatchId, clamped: decision.clamped, fallback: decision.fallback, text, logLine }
      if (decision.role) out.role = decision.role
      if (decision.tier) out.tier = decision.tier
      if (effort !== undefined) out.effort = effort
      if (effectiveModelId !== undefined) out.model = effectiveModelId
      if (providerId !== undefined) out.provider = providerId
      if (activationName !== undefined) out.name = activationName
      return out
    },
  }))
}
