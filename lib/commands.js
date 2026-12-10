// lib/commands.js
// H1：@deepseek-ai/dsh-llm 懒加载——顶层静态 import 在包缺席时会让插件在 import 阶段就崩，
// probe/降级机制没机会跑。经 registerCommands 的参数注入（测试）或动态 import（实装）。
import { KEYWORD_REGISTRY } from './keywords.js'
import { COMMAND_SOURCE } from './sources.js'
import { mkdir, writeFile, rm, readdir, readFile, stat } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const DOCTOR_PROMPT =
  '请立即加载 omd-doctor skill 并完整执行诊断流程，把检查结果以表格形式报告给我。'
// 追问轮不是人类轮次：宿主 dsh-tool-goal 的 requireDirectHuman 要求本轮存在 source.kind==='user' 的
// user/message 才放行 goal 的 create/pause/resume/edit。omd 的追问以 producer-owned kind 注入
// （lib/sources.js COMMAND_SOURCE，不再伪造人类授权），因此 goal 暂停改由命令层直接执行
// （pauseGoalDirectly），追问只负责模型才能做的部分（team 关闭通知 / state_clear / 汇报）。
const CANCEL_PROMPT =
  '请立即执行 omd 取消协议：1) state_list_active 查当前活跃模式；2) goal 驱动的模式（autopilot/ralph）：当前会话的 goal 已由 /omd-cancel 在命令层直接暂停（结果见命令回显）；本轮不是人类轮次，宿主会拒绝 goal 的 pause/resume/edit/create 类操作——不要调用任何 goal 写工具，若 get_goal 仍显示 active 则告知用户手动执行 /goal pause；3) 若是 team 则按关闭协议通知全部队员 shutdown 并等待确认；4) state_clear 清理状态；5) 保留 plans/prd/handoffs/checkpoints 供恢复；6) 向我报告取消了什么。'

/**
 * /omd-cancel 的 goal 暂停（命令层直接执行——宿主 /goal pause 同款权威路径 goals.pause(agent, ref)）。
 * 软探测：goals 不在 omd inject 清单（非核心服务，精简组合可能缺席）——ctx.get 运行时取面 +
 * try/catch；缺席或任何失败只影响本项（回显说明），不阻断取消协议其余步骤。
 * @returns 人类可读的一行结果（进命令回显）
 */
export function pauseGoalDirectly(ctx, agent) {
  let goals
  try { goals = typeof ctx?.get === 'function' ? ctx.get('goals') : undefined } catch { goals = undefined }
  if (!goals || typeof goals.get !== 'function' || typeof goals.pause !== 'function' || !agent)
    return 'goal：宿主 goals 服务不可用——未暂停（如有活跃 goal 请手动 /goal pause）'
  let current
  try { current = goals.get(agent) } catch (e) { return `goal：读取失败——${e?.message ?? e}` }
  if (!current) return 'goal：当前会话无 goal'
  if (current.phase !== 'active') return `goal：${current.phase}（无需暂停）`
  try {
    const paused = goals.pause(agent, { id: current.id, revision: current.revision })
    return `goal：已暂停（${paused?.id ?? current.id}）`
  } catch (e) { return `goal：暂停失败——${e?.message ?? e}` }
}

/** 帮助文本骨架：技能区之外的所有固定节（模式关键词/斜杠命令/可见性）。技能区由调用方注入。 */
function helpShell(skillLines) {
  const rows = KEYWORD_REGISTRY.map(e =>
    `  ${e.target}：${e.triggers.join(' / ')}${e.intent === 'explicit' ? '（须显式调用，如 "${e.target}: <任务>"）' : ''}`)
  return [
    'oh-my-dsh 速查',
    '',
    '模式关键词（在会话输入中触发）：',
    ...rows,
    '  team：无触发词（仅限显式调用，如「用 team 做…」）', // 注册表外条目：team 故意无关键词武装
    '',
    '斜杠命令：',
    '  /omd — 本帮助',
    '  /omd-doctor — 验装诊断（注册计数/Config/工具内冒烟/.omd 可写性）',
    '  /omd-cancel — 取消当前活跃的 omd 模式',
    '',
    ...skillLines,
    '',
    '可见性：',
    '  · 右侧栏 guide 页「omd HUD」胶囊 → 编排状态面板（模式/轮次/告警/工具调用）',
    '  · 记忆工具：omd_memory_list 先枚举已有 key，再 omd_memory_get 读取',
  ].join('\n')
}

/** 回落帮助的技能总数（枚举失败时用）——tests/lib/commands.test.js 钉其 == assets/skills 实际目录数；关键词之外的个数由注册表推导，不再手写。 */
export const FALLBACK_SKILL_TOTAL = 50

/**
 * /omd 帮助文本（2026-10-26 审查 S8：人性化入口——确定性直接返回，零 LLM 往返）。
 * 关键词表单源 = lib/keywords.js KEYWORD_REGISTRY（与系统提示词路由表同源），
 * 新增/退役关键词只需改注册表，帮助文本自动跟随。
 * 本函数为同步回落面（枚举失败时由 renderOmdHelpRoster 回落到此）。
 */
export function renderOmdHelp() {
  return helpShell([
    `技能（${FALLBACK_SKILL_TOTAL} 个技能中关键词之外的 ~${FALLBACK_SKILL_TOTAL - KEYWORD_REGISTRY.length} 个能力面，说出技能名即可调用）：`,
    '  质量：review / verify / analyze / ai-slop-cleaner（deslop）/ deepinit',
    '  研究：research / best-practice-research / ask / ask-navigator / external-context',
    '  工程：execute / plan / debug / release / performance-goal / project-session-manager',
    '  记忆与元：wiki / remember / hud / trace / skill / skillify / drydock / harbor / launch / loft 等',
    '  ——完整名册见会话技能目录（或仓库 assets/skills/ 下的 SKILL.md）',
  ])
}

/** assets/skills 默认锚（与 lib/index.js 资产挂载同款相对推导；测试可注入覆盖）。 */
function defaultAssetsSkillsDir() {
  return join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'skills')
}

/** description 取首句并截断 ≤40 字符（frontmatter 单行 description 值）。 */
function firstSentence(value, max = 40) {
  let s = String(value ?? '').trim().replace(/^["']|["']$/g, '')
  const m = s.match(/^.*?[。．.!?！？](?:\s|$)/)
  if (m) s = m[0].trim().replace(/[。．.!?！？]+$/, '')
  return s.length > max ? s.slice(0, max) + '…' : s
}

/**
 * 逐技能名册行（P1-W3-3：/omd 帮助面从分组目录升级为全名册）。
 * 每行 =「名：一句话说明（触发方式）」；触发方式 = KEYWORD_REGISTRY 命中标「关键词 x」，否则「说出技能名调用」。
 * 单技能 SKILL.md 读失败不炸整表——该行说明降级为「—」。
 * @param deps.assetsSkillsDir/readdir/readFile 测试注入；默认真实 assets/skills
 */
export async function buildSkillRosterLines(deps = {}) {
  const dir = deps.assetsSkillsDir ?? defaultAssetsSkillsDir()
  const rd = deps.readdir ?? readdir
  const rf = deps.readFile ?? readFile
  const entries = (await rd(dir, { withFileTypes: true }))
    .filter(e => e.isDirectory())
    .map(e => e.name)
    .sort()
  const triggerByTarget = new Map(KEYWORD_REGISTRY.map(e => [e.target, e.triggers[0]]))
  const lines = []
  for (const name of entries) {
    let desc = ''
    // 2026-10-29 补全（team eco-completion，缝合双流）：zh 优先 + 折叠/字面块标量（>- /> / |）
    // ——此前只读 SKILL.md 单行 description，9 个折叠标量技能提不出（名册 35/44 的根因）。
    for (const f of ['SKILL.zh.md', 'SKILL.md']) {
      try {
        const raw = await rf(join(dir, name, f), 'utf8')
        const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)
        const fl = fm?.[1]?.split(/\r?\n/) ?? []
        const di = fl.findIndex(l => /^description:/.test(l))
        if (di < 0) continue
        const inline = fl[di].slice('description:'.length).trim()
        if (inline && !['|', '>', '>-'].includes(inline)) { desc = inline; break }
        const buf = []
        for (let j = di + 1; j < fl.length; j++) {
          if (/^[A-Za-z_-]+:/.test(fl[j]) || fl[j].trim() === '---') break
          buf.push(fl[j].replace(/^\s*>?-?\s*/, '').trim())
        }
        desc = buf.filter(Boolean).join(' ')
        if (desc) break
      } catch { /* 尝试下一个语言变体 */ }
    }
    const trigger = triggerByTarget.get(name)
    lines.push(`  ${name}：${desc ? firstSentence(desc) : '—'}（${trigger ? '关键词 ' + trigger : '说出技能名调用'}）`)
  }
  return lines
}

/**
 * /omd 帮助（名册版）：运行时枚举 assets/skills 生成逐技能全名册；
 * 枚举任何异常回落同步 renderOmdHelp() 分组文案，绝不崩（零 LLM 往返不变）。
 * @param deps 透传 buildSkillRosterLines 注入面
 */
export async function renderOmdHelpRoster(deps = {}) {
  try {
    const roster = await buildSkillRosterLines(deps)
    if (!roster.length) return renderOmdHelp()
    return helpShell([
      '技能（逐技能全名册——说出技能名即可调用；标「关键词」的可自动触发）：',
      ...roster,
    ])
  } catch {
    return renderOmdHelp()
  }
}

/**
 * /omd-doctor 确定性诊断（2026-10-26 第二轮 S2：告别 prompt 空壳）。
 * handler 可以是 async（dsh-commands 对 handler 返回值 Promise.resolve+await）；
 * invocation.agent.session.header.cwd 提供会话锚（keyword hook 同款先例）。
 * 直出真实诊断文本；仅当存在 failure 项或 .omd 不可写时才 followup 请助手介入。
 */
async function runDoctor(invocation, probeReport) {
  const lines = ['# omd doctor（确定性诊断）', '']
  const cwd = invocation?.agent?.session?.header?.cwd
  lines.push(`会话工作区：${typeof cwd === 'string' && cwd ? cwd : '未知（会话锚缺失——以下 .omd 检查跳过）'}`)
  lines.push('', '## 能力矩阵（probe + 注册结果）')
  const entries = Object.entries(probeReport ?? {})
  if (!entries.length) lines.push('- （无 probeReport——插件版本过旧）')
  let failures = 0
  for (const [k, v] of entries) {
    if (v && (v.status === 'failure')) failures++
    lines.push(`- ${k}: ${v?.status ?? '?'}${v?.detail ? ' — ' + String(v.detail).slice(0, 160) : ''}`)
  }
  let omdWritable = null
  if (typeof cwd === 'string' && cwd) {
    lines.push('', '## .omd 状态面')
    const probeFile = join(cwd, '.omd', 'state', '.doctor-probe')
    try {
      await mkdir(join(cwd, '.omd', 'state'), { recursive: true })
      await writeFile(probeFile, 'ok', 'utf8')
      await rm(probeFile)
      lines.push('- 可写性：ok（写删探针文件通过）')
      omdWritable = true
    } catch (e) {
      lines.push(`- 可写性：失败——${e?.code ?? e?.message ?? e}`)
      omdWritable = false
      failures++
    }
    try {
      const sessions = await readdir(join(cwd, '.omd', 'state', 'sessions')).catch(() => [])
      lines.push(`- 状态会话目录：${sessions.length} 个`)
    } catch { /* 已计数 */ }
    const np = await stat(join(cwd, '.omd', 'notepad.md')).catch(() => null)
    lines.push(`- notepad：${np ? '存在（' + np.size + 'B）' : '不存在'}`)
  }
  lines.push('', failures === 0 && omdWritable !== false
    ? '结论：全部正常。'
    : `结论：发现 ${failures} 处异常，已请助手介入。`)
  return { lines, failures, omdWritable }
}

/**
 * @param ctx cordis 上下文
 * @param createUserMessage 测试注入；默认动态 import('@deepseek-ai/dsh-llm')
 * @param deps.probeReport 能力矩阵数据源（index.js setup 传入）
 * @param deps.helpDeps 透传 renderOmdHelpRoster 注入面（测试）
 */
export async function registerCommands(ctx, createUserMessage, deps = {}) {
  const cm = createUserMessage ?? (await import('@deepseek-ai/dsh-llm')).createUserMessage
  // 追问 source = omd 专属 producer kind（绝非 'user'）：① 不伪造宿主的人类授权（dsh-tool-goal
  // requireDirectHuman 以 kind==='user' 判人类轮次）；② keyword-hook 扫描面按人类白名单排除它，
  // 追问文案里的触发词不再有自激预写的可能。v4 准入：对象形态、非空、≠ 'plugin'。
  const followupText = (text) => cm({ content: [{ type: 'text', text }], source: { kind: COMMAND_SOURCE } })

  // 无参命令按宿主惯例省略 input（dsh-commands 校验：hint 若给必须非空，空串直接 TypeError）
  ctx.commands.register({
    name: 'omd-doctor',
    description: 'oh-my-dsh 验装诊断（probe 矩阵/.omd 可写性——确定性直出；异常时助手介入）',
    async handler(invocation) {
      const { lines, failures, omdWritable } = await runDoctor(invocation, deps.probeReport)
      // 仅异常时 followup 请助手修复（正常零 LLM 往返——人性化审查「prompt 空壳」修复）
      if (failures > 0 || omdWritable === false)
        invocation.agent.followup(followupText(DOCTOR_PROMPT))
      return { kind: 'success', text: lines.join('\n') }
    },
  })
  // S8：/omd 帮助——handler 直接返回确定性文本（非 prompt 空壳；零 LLM 往返即答）
  // P1-W3-3：技能区升级为运行时枚举的逐技能全名册（失败回落分组文案）
  ctx.commands.register({
    name: 'omd',
    description: 'oh-my-dsh 速查：模式关键词 / 斜杠命令 / 技能全名册 / HUD 与记忆入口',
    async handler() {
      return { kind: 'success', text: await renderOmdHelpRoster(deps.helpDeps) }
    },
  })
  ctx.commands.register({
    name: 'omd-cancel',
    description: '取消当前活跃的 omd 模式（autopilot/ralph/team）',
    handler(invocation) {
      // goal 暂停在命令层直接执行：invocation 本身就是人类的直接动作（宿主认可的权威来源）
      const goalLine = pauseGoalDirectly(ctx, invocation?.agent)
      // cancel 技能写了 `/omd-cancel --force`：命令行附加参数原样透传进追问（此前 handler 丢弃 rawInput，技能与行为不一致）
      const extra = typeof invocation?.rawInput === 'string' ? invocation.rawInput.trim().slice(0, 500) : ''
      invocation.agent.followup(followupText(extra
        ? `${CANCEL_PROMPT}\n用户在命令行附加了参数：「${extra}」——按 cancel 技能对该参数的语义执行。`
        : CANCEL_PROMPT))
      return { kind: 'success', text: `omd 取消协议已触发——具体取消了什么将由助手报告。\n${goalLine}` }
    },
  })
}
