// tests/lib/hud-preview-script.test.js
// scripts/hud-preview.mjs 冒烟：这是 HUD 的「镜子」——没有 GUI 凭证时，把真实 bundle 渲染成页面来截图与量测。
// 镜子自己出过错就会把评审带偏（2026-12-11 同一天两次：场景 props 是工厂却没调用→预览里没有投影数据；
// 宿主样式表用 file:// 外链→无头浏览器拦截，令牌全不解析，渲染出来全是兜底色）。这里钉住三件事。
import { test, expect } from 'vitest'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { ORACLE_SKIP_REQUESTED } from '../helpers/host-oracle.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

test('hud-preview：产出亮/暗两套页面；宿主令牌样式表已内联（不外链）；每个场景确实渲染了面板', async (t) => {
  if (ORACLE_SKIP_REQUESTED) { t.skip(true, 'OMD_HOST_ORACLE=skip——无宿主主题样式表可链接'); return }
  const out = await mkdtemp(join(tmpdir(), 'omd-hud-preview-'))
  try {
    await promisify(execFile)(process.execPath, [join(ROOT, 'scripts', 'hud-preview.mjs'), '--out', out, '--width', '380'], { cwd: ROOT })
    const files = await readdir(out)
    expect(files).toContain('index.html')
    expect(files.filter((f) => f.endsWith('.dark.html')).length).toBeGreaterThan(5)
    const page = await readFile(join(out, 'idle-focused.html'), 'utf8')
    expect(page).toContain('--dsw-alias-label-primary:') // 宿主样式表内联
    expect(page).not.toMatch(/<link[^>]+stylesheet/) // 外链会被无头浏览器拦截
    expect(page).toContain('class="omd-hud"')
    expect(page).toContain('.omd-hud .omd-tip{') // 面板自己的作用域样式（exports.HUD_CSS）已内联——「?」标记的样式只在这里
    expect(page).toContain('.omd-hud .omd-skel{')
    expect(page).toContain('aria-label="窗口占用与构成"') // 实时上下文的条（React key 不进 HTML，按 aria-label 认）；场景 props 是工厂，必须被调用——否则没有投影数据
    expect(page).toContain('窗口占用')
    const dark = await readFile(join(out, 'idle-focused.dark.html'), 'utf8')
    expect(dark).toContain('data-ds-dark-theme')
  } finally { await rm(out, { recursive: true, force: true }) }
})
