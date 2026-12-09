import { test, expect } from 'vitest'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadAssets, registerAssets, compressDescription, tierStats, SUMMARY_MAX_CHARS, parseFrontmatter } from '../../lib/skills.js'

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'omd-'))
  await mkdir(join(root, 'skills', 'demo'), { recursive: true })
  await writeFile(join(root, 'skills', 'demo', 'SKILL.md'),
    '---\nname: demo\ndescription: demo skill en\n---\nEN body\n')
  await writeFile(join(root, 'skills', 'demo', 'SKILL.zh.md'),
    '---\nname: demo\ndescription: 演示技能\n---\n中文正文\n')
  await mkdir(join(root, 'agents'), { recursive: true })
  await writeFile(join(root, 'agents', 'executor.md'),
    '---\nname: omd-agent-executor\ndescription: exec\ntier: medium\n---\nEN role\n')
  await writeFile(join(root, 'agents', 'executor.zh.md'),
    '---\nname: omd-agent-executor\ndescription: 实现者\ntier: medium\n---\n中文角色\n')
  await mkdir(join(root, 'overlays'), { recursive: true })
  await writeFile(join(root, 'overlays', 'medium.zh.md'), '## 档位：medium\n行为指引\n')
  return root
}

test('language=zh 选中文资产且带 source', async () => {
  const assets = await loadAssets({ assetsRoot: await fixture(), language: 'zh' })
  const skill = assets.skills.find(s => s.name === 'demo')
  expect(skill.content).toContain('中文正文')
  expect(skill.source).toBe('oh-my-dsh')
  expect(skill.invocation).toEqual({ modelInvocable: true, userInvocable: true })
})

test('language=en 选英文资产', async () => {
  const assets = await loadAssets({ assetsRoot: await fixture(), language: 'en' })
  expect(assets.skills.find(s => s.name === 'demo').content).toContain('EN body')
})

test('language=en 不混入 .zh.md 角色卡（每角色恰好一份，英文正文）', async () => {
  const assets = await loadAssets({ assetsRoot: await fixture(), language: 'en' })
  expect(assets.roles).toHaveLength(1)
  expect(assets.roles[0].name).toBe('omd-agent-executor')
  expect(assets.roles[0].content).toContain('EN role')
  expect(assets.roles[0].content).not.toContain('中文角色')
})

test('角色卡拼接档位 overlay（zh）', async () => {
  const assets = await loadAssets({ assetsRoot: await fixture(), language: 'zh' })
  const role = assets.roles.find(r => r.name === 'omd-agent-executor')
  expect(role.tier).toBe('medium')
  expect(role.content).toContain('中文角色')
  expect(role.content).toContain('## 档位：medium')
})

test('registerAssets 只注册技能——角色卡退出模型目录（A2 契约）', async () => {
  const assets = await loadAssets({ assetsRoot: await fixture(), language: 'en' })
  const registered = []
  const ctx = { skills: { register: entry => registered.push(entry) } }
  const count = registerAssets(ctx, assets)
  expect(count).toBe(registered.length)
  expect(registered.map(e => e.name)).toEqual(['demo'])
  expect(registered.some(e => e.name.startsWith('omd-agent-'))).toBe(false)
})

test('zh 文件缺失时 fallback 到英文资产', async () => {
  const root = await fixture()
  await rm(join(root, 'skills', 'demo', 'SKILL.zh.md'))
  const assets = await loadAssets({ assetsRoot: root, language: 'zh' })
  const skill = assets.skills.find(s => s.name === 'demo')
  expect(skill).toBeDefined()
  expect(skill.content).toContain('EN body')
})

test('缺 frontmatter 的资产不再炸整插件——降级进 errors（主动深审轮 R1 契约变更）', async () => {
  const root = await fixture()
  await writeFile(join(root, 'skills', 'demo', 'SKILL.md'), '没有 frontmatter')
  const assets = await loadAssets({ assetsRoot: root, language: 'en' })
  expect(assets.skills).toEqual([])
  expect(assets.errors.some(e => e.includes('资产解析失败') && e.includes('demo'))).toBe(true)
})

test('损坏 frontmatter 回归钉（主动深审轮 R1 重要项）：单文件损坏只降级该文件，不炸整插件', async () => {
  const root = await mkdtemp(join(tmpdir(), 'omd-broken-'))
  try {
    await mkdir(join(root, 'skills', 'broken'), { recursive: true })
    await writeFile(join(root, 'skills', 'broken', 'SKILL.md'), '没有 frontmatter 的纯文本\n')
    await mkdir(join(root, 'skills', 'good'), { recursive: true })
    await writeFile(join(root, 'skills', 'good', 'SKILL.md'), '---\nname: good\ndescription: good skill\n---\nbody\n')
    await mkdir(join(root, 'agents'), { recursive: true })
    await writeFile(join(root, 'agents', 'broken-agent.zh.md'), 'no frontmatter here\n')
    const assets = await loadAssets({ assetsRoot: root, language: 'zh' })
    expect(assets.skills.some(s => s.name === 'good')).toBe(true)
    expect(assets.skills.some(s => s.name === 'broken')).toBe(false)
    expect(assets.roles.some(r => r.name === 'broken-agent')).toBe(false)
    expect(assets.errors.filter(e => e.includes('资产解析失败')).length).toBe(2) // skill+agent 各一条
  } finally { await rm(root, { recursive: true, force: true }) }
})

// ---------- 0.9.0 分层目录 ----------

test('compressDescription：≤上限整句保留（信息不丢）；超上限取首分句；显式 summary 优先；无分句截断加省略号', () => {
  // 短描述（≤96）即使含 —— 也整句保留——压缩是预算机制，不是信息销毁
  expect(compressDescription('只读的深度仓库分析通道——返回带显式置信度的结论')).toBe('只读的深度仓库分析通道——返回带显式置信度的结论')
  // 超上限 → 首分句
  expect(compressDescription('Use when a task needs facts about DSH; and when the user asks to design, review, build, install, enable, or debug a DSH plugin bundle')).toBe('Use when a task needs facts about DSH')
  expect(compressDescription('用回归安全、删除优先的流程清理 AI 生成的代码残渣，支持只评审模式（--review）')).toBe('用回归安全、删除优先的流程清理 AI 生成的代码残渣，支持只评审模式（--review）')
  expect(compressDescription('任意长描述', '显式摘要优先')).toBe('显式摘要优先')
  const long = '无分隔符的超长描述'.repeat(30)
  const out = compressDescription(long)
  expect(out.length).toBe(SUMMARY_MAX_CHARS)
  expect(out.endsWith('…')).toBe(true)
  expect(compressDescription('短')).toBe('短')
  expect(compressDescription(undefined)).toBe('')
})

async function tieredFixture() {
  const root = await mkdtemp(join(tmpdir(), 'omd-tier-'))
  await mkdir(join(root, 'agents'), { recursive: true })
  const mk = async (dir, fm, body) => {
    await mkdir(join(root, 'skills', dir), { recursive: true })
    await writeFile(join(root, 'skills', dir, 'SKILL.md'), `---\n${fm}\n---\n${body}\n`)
  }
  // 2026-12-09：规范形态 = metadata.omd-tier / metadata.omd-when-to-use（Agent Skills 顶层键严格白名单）；ext-one 保留旧顶层写法钉住只读兼容
  await mk('core-one', 'name: core-one\ndescription: core skill with a fairly long description that must stay intact——and more\nmetadata:\n  omd-tier: core\n  omd-when-to-use: when the tiered catalog is under test', 'CORE')
  await mk('ext-one', 'name: ext-one\ndescription: extension skill——lots of elaboration that should never reach the catalog because it exceeds the summary budget we set for the model-facing skill directory', 'EXT')
  await mk('ext-two', 'name: ext-two\ndescription: whatever\ntier: extension\nsummary: 自定义摘要', 'EXT2')
  await mk('ext-three', 'name: ext-three\ndescription: no tier field defaults to extension——and a long tail that pushes this description well past the summary budget limit for the catalog', 'EXT3')
  return root
}

test('metadata.omd-tier 为空串时回落旧顶层 tier（规范位空值不得遮蔽非空旧值）；metadata 空块与块后再接顶层键都能解析', async () => {
  const root = await tieredFixture()
  try {
    await mkdir(join(root, 'skills', 'blank-tier'), { recursive: true })
    await writeFile(join(root, 'skills', 'blank-tier', 'SKILL.md'), '---\nname: blank-tier\ndescription: d\nmetadata:\n  omd-tier:\n  omd-when-to-use: w\ntier: core\nsummary: s\n---\nB\n')
    const { meta } = parseFrontmatter(await readFile(join(root, 'skills', 'blank-tier', 'SKILL.md'), 'utf8'), 'x')
    expect(meta.metadata).toEqual({ 'omd-tier': '', 'omd-when-to-use': 'w' })
    expect(meta.tier).toBe('core') // 块后再接顶层键：嵌套正确结束
    const a = await loadAssets({ assetsRoot: root, language: 'en' })
    const s = a.skills.find(x => x.name === 'blank-tier')
    expect(s.tier).toBe('core')
    expect(s.whenToUse).toBe('w')
    expect(s.summary).toBe('s')
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('loadAssets 读 tier/summary：core 保留全文，extension 生成压缩摘要；无 tier 字段默认 extension', async () => {
  const root = await tieredFixture()
  try {
    const assets = await loadAssets({ assetsRoot: root, language: 'en' })
    const by = Object.fromEntries(assets.skills.map(s => [s.name, s]))
    expect(by['core-one'].tier).toBe('core')
    expect(by['ext-one'].tier).toBe('extension')
    expect(by['ext-two'].tier).toBe('extension')
    expect(by['ext-three'].tier).toBe('extension')
    expect(by['ext-one'].summary).toBe('extension skill')
    expect(by['ext-two'].summary).toBe('自定义摘要') // 显式 summary 优先
    expect(by['ext-three'].summary).toBe('no tier field defaults to extension')
    expect(by['core-one'].description).toContain('and more') // 原描述不丢
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('registerAssets 分层注册：core 目录带全文 description，extension 目录带 summary；正文完整', async () => {
  const root = await tieredFixture()
  try {
    const assets = await loadAssets({ assetsRoot: root, language: 'en' })
    const registered = []
    registerAssets({ skills: { register: e => registered.push(e) } }, assets)
    const by = Object.fromEntries(registered.map(e => [e.name, e]))
    expect(by['core-one'].description).toContain('and more')
    expect(by['ext-one'].description).toBe('extension skill')
    expect(by['ext-two'].description).toBe('自定义摘要')
    expect(by['ext-three'].description).toBe('no tier field defaults to extension')
    // 正文完整（skill 工具加载时读全文）
    expect(by['ext-one'].content).toContain('EXT')
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('tierStats：core/extension 计数与目录字符节省', async () => {
  const root = await tieredFixture()
  try {
    const assets = await loadAssets({ assetsRoot: root, language: 'en' })
    const st = tierStats(assets)
    expect(st.core).toBe(1)
    expect(st.extension).toBe(3)
    expect(st.savedChars).toBeGreaterThan(0)
    expect(st.catalogChars).toBeLessThan(st.fullChars)
    expect(st.catalogChars).toBe(registeredDescLen(assets))
    function registeredDescLen(a) {
      const reg = []
      registerAssets({ skills: { register: e => reg.push(e) } }, a)
      return reg.reduce((n, e) => n + e.description.length, 0)
    }
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('真实资产：core 集合 == protocol.CORE_SKILLS；分层后目录字符数显著低于全文本', async () => {
  const root = join(fileURLToPath(new URL('../../', import.meta.url)), 'assets')
  const { CORE_SKILLS } = await import('../../lib/protocol.js')
  const assets = await loadAssets({ assetsRoot: root, language: 'zh' })
  const core = assets.skills.filter(s => s.tier === 'core').map(s => s.name).sort()
  expect(core).toEqual([...CORE_SKILLS].sort())
  const st = tierStats(assets)
  expect(st.core).toBe(13)
  expect(st.extension).toBe(assets.skills.length - 13)
  // 扩展摘要全部不超上限；整体目录至少省 25%
  for (const s of assets.skills) if (s.tier === 'extension') expect(s.summary.length).toBeLessThanOrEqual(SUMMARY_MAX_CHARS)
  expect(st.savedChars / st.fullChars).toBeGreaterThan(0.25)
})
