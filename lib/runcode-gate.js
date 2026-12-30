// lib/runcode-gate.js
// S10（2026-12-17 引入，2026-12-30 Phase 3 / STRUCT-002 从 lib/defend.js 拆出）：
// run_code 的 erasable-TypeScript 确定性质量门。它只做 strip-only 预检，不执行、不联网、不改参数；
// 独立于三缝安全扫描（lib/defend.js），仍由 registerDefend 组合装配以保持现行行为不变：
// - guard 必须同步（DSH practices.md），故用命名空间静态导入 + 运行时 feature-detect，**不能**用动态 import；
// - 默认 tier=block；仅在 defend.mode=enforce 且有效 tier=block 时由 ctx.tools.guard() 拒绝；
// - monitor 模式只在 defend 的 pre-execute 台账里记录检测，不改变决策。
import * as nodeModule from 'node:module'

export const RUNCODE_ERASABLE_CODE = 'runcode.erasable'
export const RUNCODE_TOOL_NAMES = Object.freeze(['run_code'])
export const RUNCODE_DEFAULT_TIER = 'block'
export const RUNCODE_DEFAULT_TIERS = Object.freeze({ [RUNCODE_ERASABLE_CODE]: RUNCODE_DEFAULT_TIER })

/** feature-detect：`stripTypeScriptTypes` 缺席（Node < v22.13.0 / < v23.2.0）时预检整体跳过。
 * 稳定性：Added in v23.2.0 / v22.13.0；本机 Node 24.24.0 运行仍会发 ExperimentalWarning——API 可用性以运行时 feature-detect 为准。 */
export function erasableSyntaxAvailable() {
  return typeof nodeModule.stripTypeScriptTypes === 'function'
}

/**
 * 纯解析预检：对 run_code 的 code 参数做 strip-only 解析——**不执行、不联网、不改参数**。
 * @returns { status: 'ok' } 语法可擦除；
 *          { status: 'skipped', reason } API 缺席；
 *          { status: 'blocked', code, msg, kind } 命中 ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX。
 * **fail-open**：解析器抛出**非** ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX 的错误（例如代码本身有语法错）时返回 ok——
 * 那是宿主解析器的职责，本预检只拦「宿主 strip-only 模式拒绝的 TS 语法形态」。
 */
export function checkErasableSyntax(code) {
  if (typeof code !== 'string' || code.length === 0) return { status: 'ok' }
  if (!erasableSyntaxAvailable()) return { status: 'skipped', reason: 'node:module.stripTypeScriptTypes 缺席（Node < v22.13.0 / v23.2.0）' }
  try {
    nodeModule.stripTypeScriptTypes(code, { mode: 'strip' })
    return { status: 'ok' }
  } catch (e) {
    if (e?.code !== 'ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX') return { status: 'ok' } // fail-open：非本规则职责
    const detail = String(e?.message ?? e).replace(/\s+/g, ' ').trim()
    return {
      status: 'blocked',
      code: RUNCODE_ERASABLE_CODE,
      kind: detail,
      msg: `run_code 只接受 erasable TypeScript，检测到不支持的语法：${detail}。改写为普通类型标注 / interface / satisfies / as（禁 enum / namespace / 参数属性 / import = require）`,
    }
  }
}

/** S10 自己的 tier 解析（默认 block；精确 code 优先于 `runcode.` 前缀，其余沿用 defend.tiers 的 allow/ask/block 词表）。
 * 与 defend.tierFor(code, overrides) 对该 code 的结果一致；独立使用本模块时无需依赖 defend。 */
export function runcodeTier(overrides = {}) {
  const has = (k) => overrides != null && Object.prototype.hasOwnProperty.call(overrides, k)
  if (has(RUNCODE_ERASABLE_CODE)) return overrides[RUNCODE_ERASABLE_CODE]
  if (has('runcode.')) return overrides['runcode.']
  return RUNCODE_DEFAULT_TIER
}

/** 生成 defend 台账里的 S10 检测项（pre-execute / 只记录）。非 run_code、合法或未命中语法拒绝形态 → null。 */
export function runcodeDetection(exec, overrides = {}) {
  if (!RUNCODE_TOOL_NAMES.includes(exec?.name)) return null
  const r = checkErasableSyntax(exec?.arguments?.code)
  if (r.status !== 'blocked') return null
  return {
    seam: 'pre-execute', code: r.code, tier: runcodeTier(overrides), message: r.msg,
    evidence: String(r.kind ?? '').slice(0, 12) + '…', tool: exec?.name,
  }
}

/** 同步 guard 的纯决策：enforce 且 S10 有效 tier=block 才返回拒绝理由；其它一律 undefined（abstain）。 */
export function runcodeGateDenial(exec, { enforce = true, tiers = {} } = {}) {
  if (!enforce) return undefined
  if (!RUNCODE_TOOL_NAMES.includes(exec?.name)) return undefined
  const r = checkErasableSyntax(exec?.arguments?.code)
  if (r.status !== 'blocked') return undefined
  if (runcodeTier(tiers) !== 'block') return undefined
  return r.msg
}

/**
 * 经 ctx.tools.guard() 注册 S10（不是新增 pre-execute 监听器；ToolGuard 返回 string | object | undefined，无 allow 路径）。
 * 原样保留 defend 的装配语义：ctx.tools.guard 缺席（旧宿主）→ registered=false、不抛错；
 * monitor/off 下仍注册但 enforce=false 时 abstain；enforce+block 才拒绝。
 * @returns {{registered:boolean, available:boolean, dispose:()=>void}}
 */
export function registerRuncodeGate(ctx, { enforce = true, tiers = {}, logger } = {}) {
  const log = logger ?? ctx?.logger
  const handle = { registered: false, available: erasableSyntaxAvailable(), dispose() {} }
  if (typeof ctx?.tools?.guard !== 'function') return handle
  try {
    const dispose = ctx.tools.guard((exec) => runcodeGateDenial(exec, { enforce, tiers }))
    handle.registered = dispose !== null
    if (typeof dispose === 'function') handle.dispose = dispose
  } catch (e) {
    log?.warn?.(`[omd_defend] run_code 预检 guard 注册失败（放行）：${e?.message ?? e}`)
  }
  return handle
}
