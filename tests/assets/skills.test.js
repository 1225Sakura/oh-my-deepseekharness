// tests/assets/skills.test.js
import { test, expect } from 'vitest'
import { readdir, readFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILLS = join(dirname(fileURLToPath(import.meta.url)), '../../assets/skills')
// 50 skill 全量名册 = M1 11 + M2 S1 7 + S2 7 + S3 6 + S4 6 + v0.4 OMX 移植 4 + tdd 1 + map 1 + P2 批次 5 + 2026-12-10 评估轮 2（v0.4.1 清理：omc-doctor / configure-notifications 经批准移除，不计）
const EXPECTED = [
  // M1：3 模式 + 7 辅助 + omd-doctor（原创）
  'autopilot', 'ralph', 'team', 'deep-interview', 'ralplan', 'plan', 'execute', 'verify', 'review', 'cancel', 'omd-doctor',
  // M2 S1 分析研究类
  'debug', 'research', 'autoresearch', 'external-context', 'trace', 'ask', 'ask-navigator',
  // M2 S2 质量与记忆类
  'ai-slop-cleaner', 'minimal-code-discipline', 'agent-doc-discipline', 'self-improve', 'skillify', 'skill', 'remember',
  // M2 S3 基础设施类
  'deepinit', 'drydock', 'harbor', 'loft', 'launch', 'hud',
  // M2 S4 元与发布类（omc-setup 已改名 omd-setup；omc-doctor 于 v0.4.1 经批准移除）
  'omd-setup', 'project-session-manager', 'release', 'ultragoal', 'visual-verdict', 'wiki',
  // v0.4 OMX 独有 skill 移植（ultraqa/worker 已记 🚫 决定：OMC 退役 / 并入 team）
  'analyze', 'best-practice-research', 'design', 'performance-goal',
  // 上游 OMC v5.6.0 tdd 移植（P1-W2-#8：预同意接缝表 + test-first 纪律）
  'tdd',
  'map',
  // P2 批次（W2-#1/#2/#4/#7/#9：单代理模式 port，含影子实例重复劳动对账）
  'architecture-survey', 'diagram', 'minimal-prose-discipline', 'session-flow', 'refit',
  // 2026-12-10 评估轮（D2-A/D3-A）：上游 OMC v5.8.10 新增技能里缺口最大的两个（影响面映射、CI 分诊）
  'blast-radius', 'fix-ci',
]

test('50 个 skill 目录 × 双语文件齐全', async () => {
  const dirs = await readdir(SKILLS)
  for (const s of EXPECTED) {
    expect(dirs).toContain(s)
    const files = await readdir(join(SKILLS, s))
    expect(files).toContain('SKILL.md')
    expect(files).toContain('SKILL.zh.md')
  }
  // 名册外不得有多余 skill 目录（防漂移）
  for (const d of dirs) expect(EXPECTED).toContain(d)
})

test('每个 frontmatter 有 name 和 description', async () => {
  for (const s of EXPECTED) {
    const text = await readFile(join(SKILLS, s, 'SKILL.zh.md'), 'utf8')
    expect(text).toMatch(/^---\r?\n[\s\S]*?name: .+?\r?\n[\s\S]*?description: .+?\r?\n[\s\S]*?---/)
  }
})

test('关键协议内容断言（规格 §3）', async () => {
  const read = (s) => readFile(join(SKILLS, s, 'SKILL.zh.md'), 'utf8')
  const autopilot = await read('autopilot')
  expect(autopilot).toContain('5')            // QA ≤5 循环
  expect(autopilot).toContain('max_goal_rounds')
  expect(autopilot).toContain('verifier')
  expect(autopilot).toContain('code-reviewer')
  const ralph = await read('ralph')
  expect(ralph).toContain('prd.json')
  expect(ralph).toMatch(/evidence|证据/)
  expect(ralph).toContain('verifier')
  expect(ralph).toContain('architectVerified')
  const team = await read('team')
  expect(team).toContain('team-plan')
  expect(team).toContain('team-fix')
  expect(team).toContain('显式调用')
  expect(team).toContain('team-fix')
  const cancel = await read('cancel')
  expect(cancel).toContain('state_clear')
  const review = await readFile(join(SKILLS, 'review', 'SKILL.md'), 'utf8')
  expect(review).toContain('name: review')
  const tddZh = await read('tdd')
  expect(tddZh).toMatch(/接缝/)
  expect(tddZh).toMatch(/红绿|red\/green/)
  expect(tddZh).toContain('一个测试')
  const tddEn = await readFile(join(SKILLS, 'tdd', 'SKILL.md'), 'utf8')
  expect(tddEn).toContain('name: tdd')
  expect(tddEn).toContain('seam')
})

test('omd-doctor 原创 skill 含诊断清单要点（规格 §6.3）', async () => {
  const doc = await readFile(join(SKILLS, 'omd-doctor', 'SKILL.zh.md'), 'utf8')
  expect(doc).toContain('state_get_status')
  expect(doc).toMatch(/gitignore/i)
  expect(doc).toMatch(/端到端/)
})

test('hud skill 双语同步：detail/modeCatalog/preset/tier 说明 + 新卡样例标记 + 旧 6 行契约字样清除（AC8 双向 grep）', async () => {
  const zh = await readFile(join(SKILLS, 'hud', 'SKILL.zh.md'), 'utf8')
  const en = await readFile(join(SKILLS, 'hud', 'SKILL.md'), 'utf8')
  // 正向（两文件一致）：current_phase/stale 说明 + modeCatalog/preset/tier 说明 + 新卡样例标记
  for (const [tag, text] of [['zh', zh], ['en', en]]) {
    expect(text, tag + ' 缺 current_phase 说明').toContain('current_phase')
    expect(text, tag + ' 缺 stale 说明').toMatch(/stale|未更新/)
    expect(text, tag + ' 缺 modeCatalog 说明').toContain('modeCatalog')
    expect(text, tag + ' 缺 preset 说明').toContain('preset')
    expect(text, tag + ' 缺 tier 说明').toContain('tier')
    expect(text, tag + ' 缺新卡样例标记').toContain('[omd] 编排状态')
  }
  // 负向：旧 6 行契约字样（en 曾有 six-line/six bounded 三处；zh 曾有 6 行卡/6 行有界 三处）
  expect(en).not.toMatch(/six-line|six bounded/)
  expect(zh).not.toMatch(/6 行卡|6 行有界/)
})

// ---- 2026-12-10 评估轮（IC-14/15/16 销项的残留补齐）钉面：双语同步 ----
test('评估轮补齐钉面：tdd 上报指针 / architecture-survey 交接·非目标·完成定义 / refit 仪表·落地程序·Output / map 路由 / autoresearch 定时任务事实', async () => {
  const read = (skill, zh) => readFile(join(SKILLS, skill, zh ? 'SKILL.zh.md' : 'SKILL.md'), 'utf8')
  for (const zh of [false, true]) {
    const tdd = await read('tdd', zh)
    expect(tdd, 'tdd 缺失接缝的上报对象点名 architecture-survey').toContain('architecture-survey')
    expect(tdd, 'tdd 缺失接缝的上报对象点名 refit').toContain('`refit`')
    const survey = await read('architecture-survey', zh)
    expect(survey).toContain(zh ? '没有任何文件被修改' : 'no file was modified')
    expect(survey).toContain(zh ? '不是门禁' : 'Not a gate')
    expect(survey).toContain(zh ? '## 交接' : '## Handoff')
    expect(survey).toContain('schedule_create') // 宿主 0.2.2 实带定时任务工具；只可在用户明确要求时使用
    expect(survey).toContain(zh ? '明确要求' : 'explicitly') // 定时任务只在用户明确要求时创建
    const refit = await read('refit', zh)
    expect(refit).toContain('omd_interventions')
    expect(refit).toContain(zh ? '## 提案与落地' : '## Proposal and landing')
    expect(refit).toContain(zh ? '## 输出' : '## Output')
    expect(refit).toContain('agent-doc-discipline')
    const map = await read('map', zh)
    const row = map.split('\n').find(l => zh ? l.includes('越来越难改') : l.includes('harder to change'))
    expect(row).toContain('architecture-survey')
    const auto = await read('autoresearch', zh)
    expect(auto).not.toMatch(/no native cron primitive|没有原生 cron 原语/) // 失实句：宿主 0.2.2 带 dsh-tool-schedule
    expect(auto).toContain('schedule_create')
    // D4-A：上游 technical-writing 以 overlay 形态并入 minimal-prose-discipline（交付散文标准），不再新增技能
    const prose = await read('minimal-prose-discipline', zh)
    expect(prose).toContain(zh ? '## 交付散文' : '## Delivery prose')
    expect(prose).toContain(zh ? '结论先行' : 'Outcome first')
    expect(prose).toContain(zh ? '一个含义一个家' : 'One meaning, one home')
    expect(prose).toContain(zh ? '写给人的交付散文' : 'prose that ships to people') // 三部曲表不再把交付散文误指给 agent-doc-discipline
    expect(prose).toContain(zh ? '结论先行，零旁白' : 'outcome first')
  }
})

test('D2-A/D3-A：blast-radius 与 fix-ci 双语落地——宿主适配点、状态契约、署名压平、地图可达', async () => {
  const read = (skill, zh) => readFile(join(SKILLS, skill, zh ? 'SKILL.zh.md' : 'SKILL.md'), 'utf8')
  for (const zh of [false, true]) {
    const br = await read('blast-radius', zh)
    expect(br).toContain('omd_ast_grep_search') // 上游 ast_grep_search MCP → omd 工具名
    expect(br).toContain(zh ? '未验证' : 'unverified') // 无法执行的检查列为未验证，而不是安全
    expect(br).toContain(zh ? '## 状态契约' : '## State contract')
    expect(br).toContain('omd-credits: "impact-analysis: pstack by Lauren Tan') // 署名保留并压平为字符串（规范：metadata 值须为字符串）
    const fc = await read('fix-ci', zh)
    expect(fc).toContain('gh pr checks') // 维护者选择：GitHub + gh
    expect(fc).toContain('omd_defend_scan') // 上游 wrapUntrustedCliResponse → omd 不可信内容扫描
    expect(fc).toContain(zh ? '偶发自白' : 'flake confession')
    expect(fc).toContain(zh ? '没有远端 CI' : 'no remote CI') // 回落路径写明
    expect(fc).toContain('omd-credits: "ci-triage: pstack by Lauren Tan')
    const map = await read('map', zh)
    expect(map).toContain('`blast-radius`')
    expect(map).toContain('`fix-ci`')
    const review = await read('review', zh)
    expect(review).toContain('`blast-radius`') // Risk 条指向影响面映射
  }
})

test('D4-A：git-master 角色卡带提交信息内容规则（双语同步）', async () => {
  for (const f of ['git-master.md', 'git-master.zh.md']) {
    const card = await readFile(join(SKILLS, '..', 'agents', f), 'utf8')
    expect(card).toContain('≤72')
    expect(card).toMatch(/交付散文标准|delivery-prose standard/)
  }
})

test('Host-first 对齐：Team 模式前置、宿主 Plan 模式条件式批准、文件编辑优先 apply_patch（双语同步）', async () => {
  const read = (skill, zh) => readFile(join(SKILLS, skill, zh ? 'SKILL.zh.md' : 'SKILL.md'), 'utf8')
  for (const zh of [false, true]) {
    const team = await read('team', zh)
    expect(team).toContain(zh ? 'Agent Teams / Team 模式' : 'Agent Teams / Team mode is enabled')
    expect(team).toContain(zh ? '不自动切换宿主 Team 模式' : 'never toggles host Team mode automatically')
    const plan = await read('plan', zh)
    expect(plan).toContain('exit_plan_mode')
    expect(plan).toContain(zh ? '不得自行切换宿主 Plan 模式' : 'Never switch host Plan mode yourself')
    expect(plan).toContain(zh ? '工具缺席时' : 'the tool is absent')
    const ralplan = await read('ralplan', zh)
    expect(ralplan).toContain('exit_plan_mode')
    expect(ralplan).toContain(zh ? '不得自行切换宿主 Plan 模式' : 'Never switch host Plan mode yourself')
    for (const skill of ['performance-goal', 'release', 'ultragoal', 'skill']) {
      const text = await read(skill, zh)
      expect(text, skill + ' (' + (zh ? 'zh' : 'en') + ') missing apply_patch fallback').toContain('apply_patch')
    }
  }
})
