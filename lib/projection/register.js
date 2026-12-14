// lib/projection/register.js
// 把 omdActivity 投影接到会话投影注册表（hud-cockpit P3.2）。可选缝：注册表缺席的组合（非会话宿主）里
// omd 照常加载——所以不进 inject，运行时经 tryGet 取；取不到就是 unavailable，调用方记 skipped、不公告。
//
// 契约（@deepseek-ai/dsh-session-projection lib/types/index.d.ts:194-204）：register 返回可等待的句柄，
// 「发布消费者之前必须 await 注册」；本单元的消费者是按 key 读投影的面板，键在注册 resolve 后才可见。
// 句柄随 ctx.effect 托管：cordis 配置重放/卸载时 dispose（释放一个引用）。
import { tryGet } from '../tryget.js'
import { activityProjectionDefinition, ACTIVITY_KEY } from './definition.js'

/**
 * @param ctx cordis 上下文（或测试假对象）
 * @param opts.registry 测试注入注册表；缺省 tryGet(ctx, 'sessionProjections')
 * @returns {{ status: 'ok'|'unavailable'|'failure', detail?: string }}
 */
/** 等待注册落定的上限：注册表若永不落定（宿主内部不该发生），调用方不能无限等——按失败处理并如实说明。 */
export const SETTLE_TIMEOUT_MS = 5000;

export function registerActivityProjection(ctx, opts = {}) {
  const registry = opts.registry ?? tryGet(ctx, 'sessionProjections')
  if (!registry || typeof registry.register !== 'function')
    return { status: 'unavailable', detail: '宿主未挂载会话投影注册表（ctx.sessionProjections 缺席）' }
  let settled = null // resolve 后的句柄；dispose 幂等
  const pending = Promise.resolve()
    .then(() => registry.register(activityProjectionDefinition()))
    .then((handle) => { settled = handle; return handle })
  // 立刻挂一个空的拒绝处理器：调用方若忘了 await settle()，这个拒绝也不至于变成未处理拒绝
  // （宿主 fail-loud 对未处理拒绝是「致命加载失败 → 退出进程」）。真正的结果经 settle() 交给调用方记行。
  pending.catch(() => {})
  if (typeof ctx?.effect === 'function') {
    ctx.effect(() => () => {
      // 未 settle 就被卸载：等它 resolve 再放，避免注册表里留下悬空单元
      pending.then((h) => h && typeof h.dispose === 'function' && h.dispose()).catch(() => {})
    }, 'oh-my-dsh: ' + ACTIVITY_KEY + ' projection')
  }
  // 注册是异步的：这里同步拿不到失败。调用方要等就 await settle(timeoutMs)——超时按失败处理（如实说明「未落定」）。
  const settle = (timeoutMs) => {
    const outcome = pending.then(() => ({ status: 'ok' }), (e) => ({ status: 'failure', detail: String(e?.message ?? e) }));
    if (!timeoutMs || !isFinite(timeoutMs) || timeoutMs <= 0) return outcome;
    return Promise.race([
      outcome,
      new Promise((resolve) => { const t = setTimeout(() => resolve({ status: 'failure', detail: 'omdActivity 注册在 ' + timeoutMs + 'ms 内未落定' }), timeoutMs); if (t.unref) t.unref(); }),
    ]);
  };
  return { status: 'ok', settle }
}
