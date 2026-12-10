import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const FM = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/

/**
 * frontmatter 解析：顶层 `key: value` + `metadata:` 下**一层**嵌套映射（Agent Skills 开放标准的扩展位）。
 * 2026-12-09：omd 自有扩展键（when-to-use / tier / summary）从顶层迁到 `metadata.omd-*`——官方参考校验器
 * （skills-ref validator.py）对顶层键是严格白名单（name/description/license/compatibility/metadata/allowed-tools），
 * 多余键直接报错。旧顶层写法仍可读（第三方技能目录/历史夹具），但仓内资产只写规范形态。
 * @returns {{ meta: Record<string, string | Record<string,string>>, body: string }}
 */
export function parseFrontmatter(raw, filePath) {
  const m = FM.exec(raw)
  if (!m) throw new Error(`oh-my-dsh: ${filePath} has no frontmatter`)
  const meta = {}
  let inMetadata = false
  for (const line of m[1].split(/\r?\n/)) {
    const nested = inMetadata ? /^\s+([A-Za-z][A-Za-z0-9_-]*):\s*["']?(.*?)["']?\s*$/.exec(line) : null
    if (nested) {
      if (meta.metadata === undefined || typeof meta.metadata !== 'object' || Array.isArray(meta.metadata)) meta.metadata = {}
      meta.metadata[nested[1]] = nested[2]
      continue
    }
    const item = /^([A-Za-z][A-Za-z0-9_-]*):\s*["']?(.*?)["']?\s*$/.exec(line)
    if (!item) continue
    inMetadata = item[1] === 'metadata' // 顶层 metadata：其后缩进行归入映射；下一个顶层键结束嵌套
    if (inMetadata) { if (meta.metadata === undefined) meta.metadata = {}; continue }
    meta[item[1]] = item[2]
  }
  if (!meta.name || !meta.description)
    throw new Error(`oh-my-dsh: ${filePath} requires name and description in frontmatter`)
  return { meta, body: m[2] }
}

/** 规范形态的扩展键（metadata.omd-*）优先，旧顶层写法兜底（只读兼容）。 */
function extension(meta, key) {
  const md = meta?.metadata
  // 规范位存在但为空串时回落旧顶层值（独立评审 2026-12-09 LOW：`omd-tier:` 空不得遮蔽非空的 `tier: core`）
  const fromMeta = md && typeof md === 'object' && !Array.isArray(md) ? md['omd-' + key] : undefined
  const v = (typeof fromMeta === 'string' && fromMeta.trim()) ? fromMeta : meta?.[key]
  return typeof v === 'string' && v.trim() ? v : undefined
}

const suffix = (language) => language === 'en' ? '' : '.zh'   // zh/both 用中文文件；en 用英文

/** 扩展技能目录摘要的字符上限（zh/en 同口径；实测原描述均值 ~150 字符，压到 ≤96 省约四成目录 token）。 */
export const SUMMARY_MAX_CHARS = 96

/**
 * 分层目录（0.9.0）：扩展技能进模型目录时只带压缩摘要，core 技能带全文描述。
 * 规则：显式摘要优先（规范位 `metadata.omd-summary`，旧顶层 `summary:` 仍可读）；否则取 description 首个分句（——/—/；/;/。/". " 之前），超上限截断加 …。
 * 纯函数，宿主目录只渲染 description（whenToUse 不进目录），故压缩 description 即压缩目录。
 */
export function compressDescription(description, summary) {
  const src = typeof summary === 'string' && summary.trim() ? summary.trim() : String(description ?? '').trim()
  if (src.length <= SUMMARY_MAX_CHARS) return src
  const head = src.split(/——|—|；|;|。|\. /)[0].trim()
  const out = head.length > 0 && head.length < src.length ? head : src
  return out.length <= SUMMARY_MAX_CHARS ? out : out.slice(0, SUMMARY_MAX_CHARS - 1).trimEnd() + '…'
}

/** zh/both：优先读中文文件，文件不存在（读取失败）时 fallback 到英文文件；解析错误不吞。 */
async function readLocalized(dir, base, sfx) {
  if (sfx === '') return await readFile(join(dir, `${base}.md`), 'utf8')
  try { return await readFile(join(dir, `${base}${sfx}.md`), 'utf8') }
  catch { return await readFile(join(dir, `${base}.md`), 'utf8') }
}

/** agents 目录筛选：en 只取无后缀 .md；zh/both 只取 .zh.md，缺 .zh.md 的 fallback 到无后缀 .md。 */
function selectAgentFiles(files, sfx) {
  const md = files.filter(f => f.endsWith('.md'))
  if (sfx === '') return md.filter(f => !f.endsWith('.zh.md'))
  const zhSet = new Set(md.filter(f => f.endsWith('.zh.md')))
  const zhBases = new Set([...zhSet].map(f => f.slice(0, -'.zh.md'.length)))
  const fallback = md.filter(f => !f.endsWith('.zh.md') && !zhBases.has(f.slice(0, -'.md'.length)))
  return [...zhSet, ...fallback].sort()
}

/**
 * 加载 assets/ 下全部 skill 与角色卡。
 * @returns { skills: [...], roles: [{name, tier, description, content, source, invocation}] }
 */
export async function loadAssets({ assetsRoot, language }) {
  const sfx = suffix(language)
  const out = { skills: [], roles: [], errors: [] }

  // 2026-10-26 审查 S4：目录不可读/零加载不再 catch{} 静默——归集进 errors，
  // 由 index.js 落 probeReport.skills 行（能力矩阵 + 降级公告可见）。
  let skillDirs = []
  try { skillDirs = await readdir(join(assetsRoot, 'skills')) }
  catch (e) { out.errors.push(`skills 目录不可读：${e?.code ?? e?.message ?? e}`) }
  for (const dir of skillDirs) {
    const skillDir = join(assetsRoot, 'skills', dir)
    const file = join(skillDir, `SKILL${sfx}.md`)
    // 重要热修（主动深审轮 R1）：单文件 frontmatter 损坏只降级该文件——parseFrontmatter 抛错
    // 若不接住会沿 loadAssets→setup→cordis apply 传成插件整体不可用（与 S4 目录级归集口径一致）。
    try {
      const { meta, body } = parseFrontmatter(await readLocalized(skillDir, 'SKILL', sfx), file)
      out.skills.push({
        name: meta.name, description: meta.description, content: body,
        source: 'oh-my-dsh',
        invocation: { modelInvocable: true, userInvocable: true },
        resourceBase: { kind: 'directory', path: skillDir },
        whenToUse: extension(meta, 'when-to-use'),
        tier: extension(meta, 'tier') === 'core' ? 'core' : 'extension',
        summary: compressDescription(meta.description, extension(meta, 'summary')),
      })
    } catch (e) { out.errors.push(`资产解析失败: ${file} — ${e?.message ?? e}`) }
  }

  let agentFiles = []
  try { agentFiles = selectAgentFiles(await readdir(join(assetsRoot, 'agents')), sfx) }
  catch (e) { out.errors.push(`agents 目录不可读：${e?.code ?? e?.message ?? e}`) }
  for (const f of agentFiles) {
    const file = join(assetsRoot, 'agents', f)
    let meta, body
    try {
      ({ meta, body } = parseFrontmatter(await readFile(file, 'utf8'), file))
    } catch (e) { out.errors.push(`资产解析失败: ${file} — ${e?.message ?? e}`); continue }
    let content = body
    if (meta.tier) {
      try {
        content += '\n\n' + await readLocalized(join(assetsRoot, 'overlays'), meta.tier, sfx)
      } catch { /* overlay 缺失时静默跳过，doctor 会发现 */ }
    }
    out.roles.push({
      name: meta.name, description: meta.description, tier: meta.tier, content,
      source: 'oh-my-dsh',
      invocation: { modelInvocable: true, userInvocable: false },
      whenToUse: extension(meta, 'when-to-use'),
    })
  }
  if (!out.skills.length && !out.roles.length && !out.errors.length)
    out.errors.push('资产零加载：skills/ 与 agents/ 均为空（无读取错误——检查 assets 目录内容）')
  return out
}

/**
 * 注册到宿主：仅技能进模型可见目录。角色卡不注册——由 omd_delegate 派发时内联全文（SUBAGENT-STOP），主会话目录因此少 33 条常驻描述。
 * 分层目录（0.9.0）：core 技能注册全文 description；extension 技能注册压缩 summary（全文仍在 frontmatter，
 * 经 skill 工具加载时随正文可读）。whenToUse 原样透传（宿主目录不渲染它，供 skill 工具 info 面用）。
 */
export function registerAssets(ctx, assets) {
  let count = 0
  for (const s of assets.skills) {
    const catalogDescription = s.tier === 'core' ? s.description : (s.summary ?? s.description)
    const entry = { name: s.name, description: catalogDescription, content: s.content, source: s.source, invocation: s.invocation }
    if (s.whenToUse) entry.whenToUse = s.whenToUse
    if (s.resourceBase) entry.resourceBase = s.resourceBase
    ctx.skills.register(entry)
    count++
  }
  return count
}

/** 分层统计（probe/doctor/测试消费）：core 数、extension 数、目录总字符数、压缩前后节省。 */
export function tierStats(assets) {
  let core = 0, extension = 0, fullChars = 0, catalogChars = 0
  for (const s of assets.skills ?? []) {
    fullChars += s.description.length
    if (s.tier === 'core') { core++; catalogChars += s.description.length }
    else { extension++; catalogChars += (s.summary ?? s.description).length }
  }
  return { core, extension, fullChars, catalogChars, savedChars: fullChars - catalogChars }
}
