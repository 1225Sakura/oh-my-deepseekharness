/** 能力探测：四态结果 + 超时 + 有界输出 + 模块级缓存（规格 §2 probe 健壮性契约）。 */

let cache = null
export function _resetCache() { cache = null }  // 测试用 + apply 入口重置（cordis 重放后防陈旧缓存）

const MAX_DETAIL = 4096  // 有界输出 4KB

function truncate(s) {
  s = String(s)
  return s.length > MAX_DETAIL ? s.slice(0, MAX_DETAIL) + '…[truncated]' : s
}

import { tryGet } from './tryget.js' // 单源（原三份拷贝之一，刻板审查修复）

async function probeOne(fn, timeoutMs) {
  let timer
  try {
    const op = fn()
    // 阻断热修（主动深审轮 R1）：超时后输掉的竞速 promise 稍后 reject 时不得成为
    // unhandled rejection——node>=22.19 默认 throw 会让宿主进程退出。超时即判 timeout，
    // 输者的失败信息对四态判定无增益，no-op catch 吸收。
    op.catch(() => {})
    await Promise.race([
      op,
      new Promise((_, rej) => { timer = setTimeout(() => rej(new TimeoutError()), timeoutMs) }),
    ])
    return { status: 'ok' }
  } catch (e) {
    if (e instanceof TimeoutError) return { status: 'timeout' }
    return { status: 'failure', detail: truncate(e?.message ?? e) }
  } finally { clearTimeout(timer) }
}
class TimeoutError extends Error {}

/**
 * @param ctx cordis 上下文
 * @param opts.timeoutMs 单项探测超时，默认 3000
 * @returns 探测报告：{ core, storage }（可选服务缺席归 unavailable）
 *
 * 注意：状态面工具（原 mcp__omd-state__* 58 个，2026-11-16 起进程内直注册为 omd_state_* 等
 * 裸名工具，见 lib/state-tools.js）的注册真实信号是 index.js 追加的 `probeReport.stateTools`
 * ——注册即证明，进程内无「挂载成功但 server 未起」的假绿灯形态，冒烟探针机制随 stdio
 * 子进程一并删除。
 * 2026-10-26 审查：M3 hooks 桥残件探测行已移除——dsh 宿主根本没有 ctx.hooks 服务，
 * 该行构造性恒 unavailable（M3 二期前置规划残留），纯噪音；关键词 hook 走原生
 * agent/pre-step 拦截点（lib/hook.js），其真实信号是 probeReport.keywordHook。
 */
export async function probeCapabilities(ctx, opts = {}) {
  if (cache) return cache
  const timeoutMs = opts.timeoutMs ?? 3000
  const report = {}

  // inject 保证的核心服务：存在即 ok（不做深度实测）
  report.core = (ctx.tools && ctx.skills && ctx.systemPrompt && ctx.commands)
    ? { status: 'ok' }
    : { status: 'failure', detail: '核心 inject 服务缺失，插件无法工作' }

  // storage 在 inject 中声明（dsh-base 保证 dsh-storage 三件套存在——patch 实证）；
  // 防御非 base profile：缺失仍归 unavailable 走降级，不抛错。
  // 真实 domain API 形态校验（§7-7 核验：ctx.storage.domain.open(spec) → Promise<Domain>）。
  // 只检查形态、不做深度 open，避免副作用（详见规格 §7-7 副作用分析）。
  const storage = tryGet(ctx, 'storage')
  report.storage = storage === undefined
    ? { status: 'unavailable' }
    : await probeOne(async () => {
        const domain = await storage.domain
        if (typeof domain?.open !== 'function')
          throw new Error('ctx.storage.domain.open 缺失：宿主 storage 不是 domain API 形态')
      }, timeoutMs)

  // S6（2026-12-17）：DSH web 通道能力面。
  // 口径：宿主 dsh-tools 的 ctx.tools.getAll()（**不是 schemas()——dsh 0.3.0-rc.3 的 ToolsService
  // 没有 schemas 方法，只有 get(name, scope?) / getAll(scope?)**；无 scope 读注册面，不含 per-agent readiness）。
  // **E2 修订（2026-12-21）**：本行现在**仅供 /omd-doctor 参考**——它是插件加载期的一次性快照，且 PTC root 下
  // getAll() 只返回 run_code 程序入口（dsh-tools/src/index.ts:380），会把可用的 web 工具误报为缺席。
  // 运行时公告改走 lib/runtime.js collectWebLaneStates（按 agent scope 现采，PTC 下不可判定则不公告）。
  const WEB_TOOLS = Object.freeze(['web_search', 'web_fetch', 'read_page', 'x_search'])
  const WEB_SOURCE = Object.freeze({ web_search: 'host', web_fetch: 'host', read_page: 'modsearch', x_search: 'modsearch' })
  let registeredNames = []
  try {
    const all = ctx.tools?.getAll?.()
    if (Array.isArray(all)) registeredNames = all.map(t => t?.name).filter(n => typeof n === 'string')
  } catch { registeredNames = [] } // 宿主形状不符 → 视为全缺席（fail-safe：公告缺席优于谎报可用）
  const webAvailable = WEB_TOOLS.filter(n => registeredNames.includes(n))
  const webMissing = WEB_TOOLS.filter(n => !registeredNames.includes(n))
  const webStatus = webMissing.length === 0 ? 'ok' : webAvailable.length === 0 ? 'unavailable' : 'partial'
  let webDetail
  if (webMissing.length > 0) {
    const hostMissing = webMissing.filter(n => WEB_SOURCE[n] === 'host')
    const modMissing = webMissing.filter(n => WEB_SOURCE[n] === 'modsearch')
    const parts = []
    if (hostMissing.length) parts.push(`${hostMissing.join('/')} 未注册（宿主 dsh-tool-web 缺席）`)
    if (modMissing.length) parts.push(`${modMissing.join('/')} 未注册（modsearch bundle 未启用）`)
    webDetail = parts.join('；')
    if (webStatus === 'unavailable') webDetail += '——外部检索通道工具全部缺席，本会话不可用外部检索'
  }
  report.webLane = { status: webStatus, available: webAvailable, missing: webMissing, ...(webDetail ? { detail: webDetail } : {}) }

  cache = report
  return report
}
