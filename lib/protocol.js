// lib/protocol.js
/** 静态协议段渲染（纯函数、同步、有界输出）。规格 §3/§4.4。
 * 三期瘦身（2026-11-17）：c3 路由细节/委派细节已下沉 omd_delegate 工具描述，
 * leaf-guard 已机械强制（lib/leaf-guard.js）——协议只保留激活命脉（路由表+守卫）、
 * 互斥约束与状态契约最小面。 */
import { KEYWORD_REGISTRY, RETIRED_KEYWORDS, RETIRED_NOTE } from './keywords.js'

/** 常驻目录全文描述的 core 技能（与 assets/skills 下各技能 frontmatter 的 `tier: core` 一一对应；测试守门）。 */
export const CORE_SKILLS = Object.freeze([
  'autopilot', 'ralph', 'team', 'ralplan', 'deep-interview', 'cancel', 'plan', 'execute', 'review', 'verify', 'tdd', 'map', 'omd-doctor',
])

export function renderProtocol({ config }) {
  const routeRows = KEYWORD_REGISTRY.map((e, i) =>
    `| ${i + 1} | ${e.target} | ${e.triggers.join('、')} | ${e.intent} |`).join('\n')

  return `# oh-my-dsh 编排协议（omd）

## 关键词路由表（命中即加载对应 skill 并立即开始；命中后第一步必须 omd_state_write 激活状态）
| 优先级 | 模式 | 触发词 | 意图要求 |
|---|---|---|---|
${routeRows}

### 触发守卫（防误触发，必须遵守）
- 仅当触发词是明确的执行指令时才激活；行首/句首形态与「用 X」形态的解释性提及（"什么是/怎么用/如何使用/how to use"）**不激活**
- cancelomd / stopomd / code review / tdd 等专属触发词**没有解释性提及保护**——「什么是 cancelomd」会激活 cancel，模型层须自行判定
- 代码块/URL/行内代码内的触发词不激活；**引号内的触发词不保证免疫**，模型层须自行判定；粘贴的模式回显块（如 \`[RALPH LOOP - ITERATION N]\`）**不激活**（防自激）
- team 无关键词触发，只能显式调用（"用 team 做…"）；队员会话内整个关键词路由失效
- 退役词 ${RETIRED_KEYWORDS.join('/')}：不触发，告知用户——${RETIRED_NOTE}
- 多关键词命中时：hook 只预写第一个命中的关键词；其余命中按优先级由模型层处理

### 关键词 hook（原生拦截点）
- 命中时插件经宿主 agent/pre-step 确定性检测（零 LLM），预写模式状态并注入 \`[MAGIC KEYWORD: <mode>]\`；收到激活块即按块内 sessionId/mode/updatedAt 续写，首个 state_write 携 expectUpdatedAt=<注入块 updatedAt>
- 未命中零成本直通（无状态写、无注入）；代码块/行内代码/URL 内触发词由 hook 确定性免疫，其余守卫由模型执行

## 模式硬约束
- autopilot/ralph 只能在主会话直接启动，禁止委派队员启动；模式互斥（MVP）：任一模式 active 时不得启动另一模式；启动前必读 state（omd_state_list_active）
- ralph 分工：omd ralph（\`ralph:\` 触发）= PRD + 证据契约 + 独立 verifier 签字的前台循环；宿主原生 \`ralph\` 工具 = 无 PRD 的轻量 fresh-agent 循环（只有有界报告、不独立验证）——用户显式要 Ralph 式迭代且不需证据台账时才用原生；要可审计的"完成"用 omd ralph
- ralph 前台阻塞主会话；运行期间不要在此会话安排其他工作
- leaf-guard 已机械强制：插件在子代理作用域经 tools.restrict 隐藏 omd_delegate（唯一的编排控制面工具）——你若在主会话，请勿把编排工具转交队员语境

## 委派
- 角色名与摘要查 native catalog，档位上限取角色卡 tier；omd_delegate 的 tier/model 经 spawn 硬路由（c3 评估/钳制/审计规则见其工具描述）；跨会话项目记忆用 omd_memory_*（新会话先 list 再决定读取项）

## 技能分层（目录 token 预算）
- core（目录带全文描述）：${CORE_SKILLS.join('/')}；其余为扩展技能，目录只列压缩摘要——按触发词/场景命中后经 skill 工具加载全文；不确定用哪个先用 map

## deep-interview 配置（Config 键 deepInterview.*）
- 歧义度阈值 ${config.deepInterview.ambiguityThreshold}；软提醒 ${config.deepInterview.softWarningRounds} 轮；硬上限 ${config.deepInterview.maxRounds} 轮

## 状态契约（cwd/sessionId 自动派生；仅多仓/worktree 锚才显式传 cwd）
- 仅需持状态的模式（autopilot/ralph/team/ralplan/deep-interview）写模式状态；review 等**不持状态模式不写**
- 模式启动：omd_state_write({ mode, state: { active: true, started_at, current_phase, prompt_echo } })；阶段转换即更新 current_phase，每轮结束更新 iteration；读取 omd_state_read({ mode })；跨会话活跃清单 omd_state_list_active()；聚合 omd_state_get_status()；完成/取消 omd_state_clear({ mode })（plans/prd/handoffs/checkpoints 保留供恢复）
- 记忆：omd_notepad_write_priority（永久）/ omd_notepad_write_working（7 天）
- update_goal 前必须先 get_goal 读取当前 goal_id 与 revision（二者是 update_goal 的必填参数）；create_goal 必须设 max_goal_rounds（默认 ${config.autopilot.maxIterations}）
- autopilot 界限：QA 循环 ≤${config.autopilot.maxQaCycles}；同错误 3 次提前停；re-validation ≤${config.autopilot.maxValidationRounds} 轮
`
}
