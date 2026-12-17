// lib/protocol.js
/** 静态协议段渲染（纯函数、同步、有界输出）。规格 §3/§4.4。
 * 三期瘦身（2026-11-17）：c3 路由细节/委派细节已下沉 omd_delegate 工具描述，
 * leaf-guard 已机械强制（lib/leaf-guard.js）——协议只保留激活命脉（路由表+守卫）、
 * 互斥约束与状态契约最小面。 */
// RETIRED_NOTE（完整继任映射）仍由 keywords.js 导出并由 tests/docs/compat-retirement.test.js 与
// tests/lib/protocol.test.js 守门；协议段只渲染短映射 + 文档指针（DSH tool-design.md「Say each fact once」）。
import { KEYWORD_REGISTRY, RETIRED_KEYWORDS } from './keywords.js'

/** 常驻目录全文描述的 core 技能（与 assets/skills 下各技能 frontmatter 的 `tier: core` 一一对应；测试守门）。 */
export const CORE_SKILLS = Object.freeze([
  'autopilot', 'ralph', 'team', 'ralplan', 'deep-interview', 'cancel', 'plan', 'execute', 'review', 'verify', 'tdd', 'map', 'omd-doctor',
])

export function renderProtocol({ config }) {
  const routeRows = KEYWORD_REGISTRY.map((e, i) =>
    `| ${i + 1} | ${e.target} | ${e.triggers.join('、')} | ${e.intent} |`).join('\n')

  return `# oh-my-dsh 编排协议（omd）

## 关键词路由表（命中即加载对应 skill 并立即开始）
| 优先级 | 模式 | 触发词 | 意图要求 |
|---|---|---|---|
${routeRows}

### 触发守卫（防误触发，必须遵守）
- 仅当触发词是明确的执行指令时才激活；行首/句首形态与「用 X」形态的解释性提及（"什么是/怎么用/如何使用/how to use"）**不激活**
- cancelomd / stopomd / code review / tdd 等专属触发词**没有解释性提及保护**——「什么是 cancelomd」会激活 cancel，模型层须自行判定
- 代码块/URL/行内代码内的触发词不激活；**引号内的触发词不保证免疫**，模型层须自行判定；粘贴的模式回显块（如 \`[RALPH LOOP - ITERATION N]\`）**不激活**（防自激）
- team 无关键词触发，只能显式调用（"用 team 做…"）；队员会话内整个关键词路由失效
- 退役词 ${RETIRED_KEYWORDS.join('/')}：不触发，告知用户继任者（ultrawork/ulw/uw → autopilot；ccg → autopilot 或 team）；完整映射见 docs/compat-retirement.md
- 多关键词命中时：hook 只预写第一个命中的关键词；其余命中按优先级由模型层处理

## 模式硬约束
- autopilot/ralph 只能在主会话直接启动，禁止委派队员启动；模式互斥（MVP）：任一模式 active 时不得启动另一模式；启动前先查活跃模式
- ralph 分工：omd ralph（\`ralph:\` 触发）= PRD + 证据契约 + 独立 verifier 签字的前台循环；宿主原生 \`ralph\` 工具 = 无 PRD 的轻量 fresh-agent 循环（只有有界报告、不独立验证）——用户显式要 Ralph 式迭代且不需证据台账时才用原生；要可审计的"完成"用 omd ralph
- ralph 前台阻塞主会话；运行期间不要在此会话安排其他工作
- leaf-guard 已机械强制：插件在子代理作用域经 tools.restrict 隐藏 omd_delegate（唯一的编排控制面工具）——你若在主会话，请勿把编排工具转交队员语境

## 委派
- 角色名与摘要查 native catalog，档位上限取角色卡 tier；omd_delegate 的 tier/model 经 spawn 硬路由（规则见其工具描述）；跨会话项目记忆用 omd_memory_*（新会话先 list 再决定读取项）

## 外部检索通道（DSH）
- web_search / web_fetch = 宿主 dsh-tool-web（恒在）；read_page / x_search = modsearch bundle（可能缺席）
- PTC 形态：在 run_code 程序体内把多次查询合并为一次 tools.web_search({ queries: [...] }) 调用，而非开多个 run_code 程序；取页用 tools.web_fetch({ url }) / tools.read_page({ url, query })，社媒用 tools.x_search({ query })
- 一次 web_search 默认上限 10 个 query（部署可调）且结果合并——批量而非多轮；批量中任一查询失败会中止其余并抛掉已得结果，批量失败时降级为逐个
- 检索即成本：每次检索是一次上游模型轮，并发检索度 <= 2
- 单轮预算：检索轮数 <= 3；取页次数 <= 5；取页正文总量 <= 60,000 字符；单次调用须早于宿主 30,000ms 工具超时返回，超时即降级而非重试；超限即停并向用户报告
- 工具列表里没有 read_page 时用 web_fetch 取原文
- 引用宿主实际返回的 URL

## run_code 纪律
- 只写 erasable TypeScript（禁 enum / namespace / 参数属性 / import = require）
- 顶层 await 合法；顶层 return 不合法——结果取最后一个顶层表达式语句
- 子工具调用必须 await
- 单次程序先单工具、确认后再并发

## deep-interview 配置（Config 键 deepInterview.*）
- 歧义度阈值 ${config.deepInterview.ambiguityThreshold}；软提醒 ${config.deepInterview.softWarningRounds} 轮；硬上限 ${config.deepInterview.maxRounds} 轮

## 状态契约（cwd/sessionId 自动派生；仅多仓/worktree 锚才显式传 cwd）
- 仅需持状态的模式（autopilot/ralph/team/ralplan/deep-interview）写模式状态；review 等**不持状态模式不写**
- 模式启动：omd_state_write({ mode, state: { active: true, started_at, current_phase, prompt_echo } })；阶段转换即更新 current_phase，每轮结束更新 iteration；读取/列举/聚合/清除分别用 omd_state_read / omd_state_list_active / omd_state_get_status / omd_state_clear（plans/prd/handoffs/checkpoints 保留供恢复）
- 记忆：omd_notepad_write_priority（永久）/ omd_notepad_write_working（7 天）
- update_goal 前必须先 get_goal 读取当前 goal_id 与 revision（update_goal 必填）；create_goal 必须设 max_goal_rounds（默认 ${config.autopilot.maxIterations}）
- autopilot 界限：QA 循环 ≤${config.autopilot.maxQaCycles}；同错误 3 次提前停；re-validation ≤${config.autopilot.maxValidationRounds} 轮
`
}
