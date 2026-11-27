// lib/lookout.js
// 0.9.0 新能力：omd_lookout——自治运行（autopilot/team/ralph）启动前的飞行前危险扫描（借鉴 OMC lookout）。
// 纯建议（advisory）：只报告、绝不阻断、绝不改状态、无 skip 后门。扫描三类输入：
// - brief（任务文本）：破坏性命令字面量、粘贴的密钥、范围模糊（无可度量结果）
// - workspace（会话 cwd）：脏工作树、无测试基线、.env 在场、.omd 未 ignore、超大未跟踪文件
// - state（模式状态）：互斥冲突（另一模式活跃）、stale 状态（>2h）
// 所有 fs/git 访问只读、有界（git 经 execFile 带 timeout/maxBuffer；目录遍历有上限），可注入替换便于测试。
import { readFile, stat, readdir, access } from 'node:fs/promises'
import { join, extname } from 'node:path'
import { execFile } from 'node:child_process'

/** stale 阈值：与协议「模式状态 2 小时 stale」同口径（README 阈值总表）。 */
export const STALE_AFTER_MS = 2 * 60 * 60 * 1000
const MAX_DIR_ENTRIES = 2000
const LARGE_FILE_BYTES = 10 * 1024 * 1024
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.omd', 'coverage', '.next', '.venv', '__pycache__'])

// ---------- 规则表（纯数据，可测试逐条钉死） ----------

/** 破坏性命令字面量（brief 里出现即 block 级——建议人类二次确认，不自动执行）。 */
export const DESTRUCTIVE_PATTERNS = [
  { code: 'destructive.fs-root', re: /\brm\s+-rf?\s+(\/|~|\$HOME)(\s|$)/, msg: '递归删除根/家目录' },
  { code: 'destructive.ps-root', re: /Remove-Item\s+[^\n]*-Recurse[^\n]*-Force[^\n]*\sC:\\?\s*$/i, msg: 'PowerShell 递归强删系统盘' },
  { code: 'destructive.force-push', re: /git\s+push\s+(--force|-f)\b.*\b(main|master)\b/i, msg: '向主干强推' },
  { code: 'destructive.sql-drop', re: /\bDROP\s+(TABLE|DATABASE|SCHEMA)\b/i, msg: 'SQL DROP 语句' },
  { code: 'destructive.disk', re: /\b(mkfs(\.\w+)?|dd\s+if=)/, msg: '磁盘格式化/裸写' },
  { code: 'destructive.pipe-sh', re: /\b(curl|wget|Invoke-WebRequest|iwr)\b[^\n|]*\|\s*(ba)?sh\b/i, msg: '远程脚本管道直执行' },
  { code: 'destructive.chmod-777', re: /chmod\s+-R\s+777\s+\//, msg: '递归 777 根目录' },
]

/** 密钥形态（brief 里出现即 block 级——密钥不该进对话，应走 credentials）。 */
export const SECRET_PATTERNS = [
  { code: 'secret.aws', re: /\bAKIA[0-9A-Z]{16}\b/, msg: 'AWS Access Key' },
  { code: 'secret.openai-style', re: /\bsk-[A-Za-z0-9_-]{20,}\b/, msg: 'sk- 形态 API Key' },
  { code: 'secret.github', re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/, msg: 'GitHub Token' },
  { code: 'secret.private-key', re: /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/, msg: '私钥正文' },
  { code: 'secret.slack', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/, msg: 'Slack Token' },
  { code: 'secret.bearer', re: /\bBearer\s+[A-Za-z0-9._-]{24,}\b/i, msg: 'Bearer Token' },
]

/** 范围模糊启发：无可度量结果信号（动词/产物词）。 */
const SCOPE_SIGNAL = /(实现|修复|添加|新增|重构|迁移|删除|测试|编写|写|生成|创建|支持|替换|修复|优化|性能|文档|报告|create|fix|add|implement|refactor|migrate|remove|test|write|generate|build|support|replace|improve|document|report)/i
const VAGUE_MARKERS = /(优化一下|搞一下|弄一下|看一下|处理一下|随便|差不多|搞好|弄好|improve it|make it better|clean up|somehow)/i

/** 测试基线探测文件名/目录。 */
const TEST_FILE_RE = /(\.(test|spec)\.[cm]?[jt]sx?$|^test_.*\.py$|_test\.go$|.*Test\.java$|^tests?[/\\]|^__tests__[/\\]|^spec[/\\])/i

// ---------- 纯函数扫描 ----------

function finding(severity, code, message, evidence) {
  return { severity, code, message, ...(evidence !== undefined ? { evidence: String(evidence).slice(0, 200) } : {}) }
}

/** brief 扫描：破坏性字面量 + 密钥 + 范围模糊。 */
export function scanBrief(text) {
  const t = typeof text === 'string' ? text : ''
  const out = []
  for (const p of DESTRUCTIVE_PATTERNS) {
    const m = p.re.exec(t)
    if (m) out.push(finding('block', p.code, `brief 含${p.msg}`, m[0]))
  }
  for (const p of SECRET_PATTERNS) {
    const m = p.re.exec(t)
    if (m) out.push(finding('block', p.code, `brief 含疑似${p.msg}——密钥应走 credentials，不进对话`, m[0].slice(0, 12) + '…'))
  }
  const trimmed = t.trim()
  // 判定顺序：模糊量词优先（有目标词就不报）；短句无动作词作兜底
  if (VAGUE_MARKERS.test(t)) {
    if (!SCOPE_SIGNAL.test(t.replace(VAGUE_MARKERS, '')))
      out.push(finding('warn', 'scope.vague-marker', 'brief 含模糊量词且剔除后无动作/产物信号——建议先 deep-interview 收敛', VAGUE_MARKERS.exec(t)?.[0]))
  } else if (trimmed.length > 0 && trimmed.length < 20 && !SCOPE_SIGNAL.test(trimmed)) {
    out.push(finding('warn', 'scope.vague-short', 'brief 过短且无动作信号——可度量结果缺失', trimmed.slice(0, 40)))
  }
  return out
}

/** 模式状态扫描：互斥冲突 + stale。 */
export function scanState(status, now = new Date()) {
  const out = []
  const active = Array.isArray(status?.active) ? status.active : []
  for (const a of active) {
    out.push(finding('warn', 'state.mutual-exclusion', `模式互斥：${a.mode ?? a} 已活跃——启动新模式前先 cancelomd 或等其完成`, a.mode ?? a))
    const updated = a.updatedAt ? new Date(a.updatedAt).getTime() : NaN
    if (Number.isFinite(updated) && now.getTime() - updated > STALE_AFTER_MS)
      out.push(finding('info', 'state.stale', `模式状态 ${a.mode ?? a} 已 ${Math.round((now.getTime() - updated) / STALE_AFTER_MS * 2)}h 未更新——可能已死，可 cancelomd 清理`, a.updatedAt))
  }
  return out
}

/** 深度受限的目录遍历：收集测试基线存在性、超大未跟踪文件、.env 在场（纯 fs，跳过 SKIP_DIRS）。 */
async function walkWorkspace(root, depthLimit = 6) {
  const info = { hasTests: false, largeFiles: [], envFiles: [], entries: 0 }
  const stack = [{ dir: root, depth: 0 }]
  while (stack.length && info.entries < MAX_DIR_ENTRIES) {
    const { dir, depth } = stack.pop()
    let names = []
    try { names = await readdir(dir) } catch { continue }
    for (const n of names) {
      if (++info.entries > MAX_DIR_ENTRIES) break
      const full = join(dir, n)
      if (n === '.env' || /^\.env\.(local|production|prod)$/.test(n)) { info.envFiles.push(full); continue }
      if (TEST_FILE_RE.test(n) || TEST_FILE_RE.test(full.slice(root.length + 1))) info.hasTests = true
      if (SKIP_DIRS.has(n)) continue
      let st
      try { st = await stat(full) } catch { continue }
      if (st.isDirectory() && depth < depthLimit) stack.push({ dir: full, depth: depth + 1 })
      else if (st.isFile() && st.size >= LARGE_FILE_BYTES) info.largeFiles.push({ path: full.slice(root.length + 1), mb: Math.round(st.size / 1024 / 1024) })
    }
  }
  return info
}

/** 只读 git 探测（可注入）：返回 { isRepo, dirty, untrackedCount } 或 null。 */
export async function probeGit(cwd, execGit) {
  const run = execGit ?? ((args) => new Promise((resolve) => {
    execFile('git', args, { cwd, timeout: 5000, maxBuffer: 1024 * 1024, windowsHide: true }, (err, stdout) => {
      if (err) return resolve(null)
      resolve(String(stdout))
    })
  }))
  const top = await run(['rev-parse', '--is-inside-work-tree'])
  if (top === null || top.trim() !== 'true') return null
  const porcelain = await run(['status', '--porcelain', '--untracked-files=normal'])
  if (porcelain === null) return { isRepo: true, dirty: null, untrackedCount: null }
  const lines = porcelain.split(/\r?\n/).filter(Boolean)
  return {
    isRepo: true,
    dirty: lines.length > 0,
    untrackedCount: lines.filter(l => l.startsWith('??')).length,
  }
}

/** workspace 扫描：git 脏树 + 测试基线 + .env + .omd ignore + 超大文件。 */
export async function scanWorkspace(cwd, opts = {}) {
  const out = []
  if (typeof cwd !== 'string' || cwd.length === 0) {
    out.push(finding('warn', 'workspace.no-cwd', '会话无 cwd 锚——lookout 跳过 workspace 扫描'))
    return out
  }
  const git = opts.git ?? await probeGit(cwd, opts.execGit).catch(() => null)
  if (git?.isRepo) {
    if (git.dirty === true)
      out.push(finding('warn', 'workspace.dirty', `工作树有未提交改动（未跟踪 ${git.untrackedCount ?? '?'} 项）——自治运行前建议先提交/建 worktree，便于回滚`, `${git.untrackedCount ?? '?'} untracked`))
    if (git.dirty === null)
      out.push(finding('info', 'workspace.git-unavailable', 'git status 不可用——脏树检测跳过'))
  }
  const info = await walkWorkspace(cwd)
  if (!info.hasTests) out.push(finding('warn', 'workspace.no-tests', '未探测到测试文件——verify 阶段缺基线，建议先建最小测试'))
  for (const e of info.envFiles.slice(0, 5))
    out.push(finding('warn', 'workspace.env-present', `.env 在场（${e.split(/[\\/]/).pop()}）——自治运行不得读取/外传；确认 .gitignore 已覆盖`, e))
  for (const f of info.largeFiles.slice(0, 5))
    out.push(finding('info', 'workspace.large-file', `大文件 ${f.mb}MB——不要整读进上下文`, f.path))
  if (git?.isRepo) {
    try {
      const gi = await readFile(join(cwd, '.gitignore'), 'utf8')
      if (!/(^|\/)\.omd\/?/m.test(gi) && !/^\.omd/m.test(gi))
        out.push(finding('info', 'workspace.omd-not-ignored', '.gitignore 未忽略 .omd/——运行时产物会进提交', '.omd'))
    } catch { /* 无 .gitignore：git 会跟踪一切，但不单独报（脏树已覆盖） */ }
  }
  return out
}

/**
 * 组合扫描。纯建议：返回 { advisory: true, findings, summary }，不抛、不改状态。
 * @param opts.brief 任务文本
 * @param opts.cwd 会话工作区
 * @param opts.stateStatus omd_state_get_status 形状（{ active: [{mode, updatedAt}] }）
 * @param opts.git / opts.execGit 测试注入
 */
export async function scanLookout(opts = {}) {
  const findings = []
  findings.push(...scanBrief(opts.brief))
  findings.push(...scanState(opts.stateStatus, opts.now ?? new Date()))
  findings.push(...(await scanWorkspace(opts.cwd, opts).catch(e => [finding('info', 'workspace.scan-failed', `workspace 扫描失败：${e?.message ?? e}`)])))
  const rank = { block: 0, warn: 1, info: 2 }
  findings.sort((a, b) => rank[a.severity] - rank[b.severity])
  const summary = { block: 0, warn: 0, info: 0 }
  for (const f of findings) summary[f.severity]++
  return { advisory: true, findings, summary, scannedAt: (opts.now ?? new Date()).toISOString() }
}

/** 渲染给激活块/人读的紧凑摘要（≤6 行）。 */
export function renderLookoutBrief(result, max = 6) {
  if (!result?.findings?.length) return 'lookout：未发现风险'
  const icon = { block: '⛔', warn: '⚠', info: 'ℹ' }
  return 'lookout：' + result.summary.block + ' block / ' + result.summary.warn + ' warn / ' + result.summary.info + ' info\n'
    + result.findings.slice(0, max).map(f => `${icon[f.severity]} [${f.code}] ${f.message}`).join('\n')
    + (result.findings.length > max ? `\n…另 ${result.findings.length - max} 项（omd_lookout 查看全量）` : '')
}

/** 注册 omd_lookout 工具（cwd 自动派生；brief 可省略=只扫 workspace+state）。@param opts.stateReader async ({cwd}) => 状态聚合（可空：空则跳过 state 扫描） */
export function registerLookoutTool(ctx, defineTool, opts = {}) {
  const stateReader = typeof opts.stateReader === 'function' ? opts.stateReader : null
  ctx.tools.register(defineTool({
    name: 'omd_lookout',
    description: '飞行前危险扫描（纯建议，绝不阻断）：扫 brief（破坏性命令/密钥/范围模糊）、workspace（脏树/无测试/.env/大文件/.omd 未 ignore）、'
      + '模式状态（互斥冲突/stale）。autopilot/team/ralph 启动前调一次，把 block/warn 项当清单处理。',
    parameters: {
      brief: { type: 'string', description: '任务文本（省略则只扫 workspace 与模式状态）' },
      cwd: { type: 'string', description: '工作区绝对路径锚；缺省=当前会话工作区' },
      includeState: { type: 'boolean', description: '是否扫模式状态（默认 true；需状态域可用）' },
    },
    output: { schema: { type: 'json' }, render: (_a, v) => [{ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v ?? null) }] },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const cwd = typeof args?.cwd === 'string' && args.cwd.length > 0 ? args.cwd : exec?.agent?.session?.header?.cwd
      let stateStatus = null
      if (args?.includeState !== false && stateReader) {
        try { stateStatus = await stateReader({ cwd }) } catch { stateStatus = null }
      }
      return scanLookout({ brief: args?.brief, cwd, stateStatus })
    },
  }))
  return { name: 'omd_lookout' }
}
