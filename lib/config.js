// lib/config.js
import z from '@deepseek-ai/schemastery'

export const Config = z.object({
  language: z.union([z.const('zh'), z.const('en'), z.const('both')]).default('zh')
    .description('资产语言：zh 中文 / en 英文 / both 中文正文+英文术语'),
  tiers: z.object({
    low: z.string().default('inherit'),
    medium: z.string().default('inherit'),
    high: z.string().default('inherit'),
  }).description('档位→模型映射；值为模型标识或 "inherit"（继承主会话路由，默认）。'
    + '成本敏感部署可显式覆写为具体模型 id；'
    + '不可用 id 由 omd_delegate 派发前校验显式报错，不静默继承。'
    + '（0.4.4→0.4.5 默认值行为变更见 README 迁移说明）'),
  roleOverrides: z.dict(z.string()).default({})
    .description('角色级覆盖，如 { "omd-agent-code-reviewer": "provider/model" }'),
  tierEffort: z.dict(z.string()).default({})
    .description('档位→推理档位映射（上游 OMC「five-level effort for model-routing」的 omd 承载）：值为宿主 reasoningEffort id，'
    + '以 provider 的模型档位表为准（如 off/high/max 或 low/medium/high/xhigh，因部署而异）；省略的档位继承主会话推理档位。'
    + 'omd_delegate 按最终档位经 agentOptions.reasoningEffort 下发给子代理（与模型路由独立）；显式 model 派发不套用；'
    + '非法 id 由宿主在子代理首请求前显式拒绝（UNSUPPORTED_REASONING_EFFORT），不静默。'),
  tools: z.object({
    trace: z.boolean().default(false),
    events: z.boolean().default(false),
    // S4（2026-12-17）：以下两族默认关——全量语料（3,198 会话 / 424,253 次工具调用）实测
    // omd_notepad_prune 零调用、诊断族 5 个工具合计 12 次（0.0028%），却占常驻 schema 预算。
    notepadPrune: z.boolean().default(false),
    diagnostics: z.boolean().default(false),
  }).description('低使用工具族开关（默认关，省每请求 schema 预算）：trace=omd_trace_begin/event/summary/list（证据追踪）；'
    + 'events=omd_events_read（派发审计读面）；notepadPrune=omd_notepad_prune（手动清理过期 Working Memory）；'
    + 'diagnostics=omd_context_audit/omd_lookout/omd_interventions/omd_defend_report/omd_defend_scan（自愈与安全门读面）。'
    + '注意：diagnostics=false 只撤工具面——defend 的三条安全缝与 interventions 的事件订阅照常注册，'
    + '安全门与 HUD 干预信号不受影响（registerDefend/registerInterventions 的 registerTools 开关只撤 ctx.tools.register）。'
    + '状态面定义清单不变（28），关闭时只是不注册；/omd-doctor 的 stateTools 行会列出被关的工具与对应开关。'),
  routing: z.object({
    defaultTier: z.union([z.const('low'), z.const('medium'), z.const('high')]).default('medium'),
  }).description('c3 自适应路由：表外任务 fallback 落会话默认档（run-state.json 记 fallback:true）'),
  stateDir: z.string().default('.omd').description('项目状态目录名'),
  autopilot: z.object({
    maxIterations: z.natural().min(1).default(10),
    maxQaCycles: z.natural().min(1).default(5),
    maxValidationRounds: z.natural().min(1).default(3),
  }).description('autopilot 界限：maxIterations=goal 轮次上限（create_goal 的 max_goal_rounds）；'
    + 'maxQaCycles=QA 循环上限；maxValidationRounds=复验轮次上限'),
  // 终审修复 #3：deep-interview skill 引用的配置键（源 OMC 读 .claude/settings.json 的
  // omc.deepInterview.*）——模型运行时无法读插件 Config，由 protocol.js 渲染进协议段。
  deepInterview: z.object({
    ambiguityThreshold: z.number().default(0.2),
    maxRounds: z.natural().min(1).default(20),
    softWarningRounds: z.natural().min(1).default(10),
  }).description('deep-interview 门禁：ambiguityThreshold=歧义度阈值；'
    + 'softWarningRounds=软提醒轮数；maxRounds=硬上限轮数'),
  team: z.object({
    staleAfterMs: z.natural().min(1).default(300_000),
  }).description('team 模式 stale 判定：staleAfterMs=队员无心跳 stale 阈值（state_get_status 投影消费）'),
  hudRoute: z.boolean().default(true)
    .description('HUD 数据路由 /oh-my-dsh/hud.json 开关（安全阀：false=不注册该 loopback 只读路由；'
    + '该路由无鉴权、?cwd= 可读任意已存在目录的 .omd 摘要——多用户/非可信本机环境建议关闭；'
    + 'omd_hud_render 不受影响）'),
  hudPreset: z.union([z.const('minimal'), z.const('focused'), z.const('full')]).default('focused')
    .description('HUD 面板预设：minimal=纯卡文本 / focused=主模式卡+告警（默认）/ full=追加记忆三区/队员/工具调用/数据面'),
  codeIntel: z.object({
    // S4（2026-12-17）：默认由 true 改为 false——全量语料 3,198 会话实测 omd_ast_grep_search /
    // omd_ast_grep_replace 零调用（两族合计 819 字符常驻 schema）。**证据强度低**：该工具族为 0.9.0
    // 新增，观测窗口仅约 1 周；需要时在 cordis.patch.yml 设 codeIntel.astGrep=true 即恢复。
    astGrep: z.boolean().default(false),
    lsp: z.boolean().default(true),
  }).description('代码智能工具：astGrep=omd_ast_grep_* 开关（默认 false，见上；@ast-grep/napi 缺席时工具显式报错）；'
    + 'lsp=omd_lsp_query 开关（0.9.0 起走宿主 ctx.lsp 能力缝——语言服务器本体在宿主 dsh-lsp-stdio 行 config 配置，omd 不再自管服务器进程；'
    + 'dsh 0.2.2-rc.5 未随宿主分发 dsh-lsp，缝缺席时该工具不注册、probe 记 codeIntel.detail）'),
  defend: z.object({
    mode: z.union([z.const('off'), z.const('monitor'), z.const('enforce')]).default('monitor'),
    tiers: z.dict(z.string()).default({}),
  }).description('安全门（0.9.0，三缝 agent/pre-step + tools/pre-execute + tools/post-execute）：'
    + 'mode=off 不扫 / monitor（默认）全部记录到 omd_defend_report 但绝不改决策 / enforce 下 block 级→deny/block、ask 级→ask；'
    + 'tiers 按 code 或前缀覆盖规则分级（如 { "inject.": "block", "path.env": "allow" }），默认 inject./secret.=ask、path.=block、destructive.=block'),
})

// schemastery 无 zod 式 .parse()：schema 本身是可调用函数（Config(data) 即解析）。
// 此处附加 parse 别名以统一调用面（后续任务请用 Config.parse(data)，语义 = 直接调用）。
Config.parse = (data) => Config(data)

/** 角色→模型解析：roleOverrides > tiers；'inherit' → undefined。 */
export function resolveModel(config, role) {
  const v = config.roleOverrides[role.name] ?? config.tiers[role.tier]
  return v === 'inherit' ? undefined : v
}
