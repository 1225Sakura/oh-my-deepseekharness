// lib/sources.js
// omd 写入会话流的每一条消息的 source kind 单一来源（session format v4 producer-owned 约定）。
//
// 宿主准入（dsh-session-format-v3-to-v4/lib/index.js source()）：source 必须是对象、kind 非空字符串、
// 且 ≠ 字面量 "plugin"（v3 退役包装形态 {kind:'plugin', plugin} 在 dispose/持久化与恢复两处都会抛
// SessionFormatError）。宿主对第三方生产者的命名约定是 `plugin:<name>`（better-sidebar
// `plugin:dsh-better-sidebar`、file-mount `plugin:file-mount`；宿主 producerKind() 把未知 v3 插件
// 升格成 `plugin:<plugin>`）。omd 统一采用 `plugin:oh-my-dsh:<surface>`：家族前缀 + 生产面后缀，
// kind 本身在存档里即可自描述来源，不需要旁路元数据。
//
// 为什么命令追问不能用 kind:'user'：宿主把 source.kind==='user' 当作「宿主鉴证的人类输入」
// （dsh-tool-goal hasDirectHumanInput——create_goal / update_goal(edit|pause|resume) 都要求本轮
// 存在这样的 user/message）。插件以 'user' 注入等于伪造人类授权；宿主注释原话：「non-human
// producers must supply their own source rather than inheriting this authority」。
//
// 历史存档兼容：≤0.9.1 的 keyword-hook 以 'oh-my-dsh:keyword-hook' 写入过存档。isOmdSource 同时识别
// 旧形态——恢复/重扫时仍判为 omd 自产消息（惰性直通），不改写任何已落盘行。

export const OMD_SOURCE_PREFIX = 'plugin:oh-my-dsh:'
/** 关键词路由命中后注入的激活指引块 / 行内指引块（lib/hook.js）。 */
export const HOOK_SOURCE = `${OMD_SOURCE_PREFIX}keyword-hook`
/** ≤0.9.1 旧形态（只读识别，绝不再写出）。 */
export const LEGACY_HOOK_SOURCE = 'oh-my-dsh:keyword-hook'
/** 斜杠命令追问（/omd-doctor 异常介入、/omd-cancel 取消协议，lib/commands.js）。 */
export const COMMAND_SOURCE = `${OMD_SOURCE_PREFIX}command-followup`
/** 全部 omd 生产者 kind（含旧形态）——扫描面排除与测试断言的闭集。 */
export const OMD_SOURCE_KINDS = Object.freeze([HOOK_SOURCE, COMMAND_SOURCE, LEGACY_HOOK_SOURCE])

/** 是否为 omd 自产消息的 source kind（含历史存档里的旧形态）。 */
export function isOmdSource(kind) {
  return typeof kind === 'string'
    && (kind.startsWith(OMD_SOURCE_PREFIX) || kind === LEGACY_HOOK_SOURCE)
}

/** 构造 omd 生产者 source（对象形态——裸字符串 source 能过写期行准入却会在恢复期被拒，见 tests/compat）。 */
export function omdSource(kind) {
  if (!isOmdSource(kind)) throw new Error(`sources: '${kind}' 不是 omd 生产者 kind`)
  return { kind }
}
