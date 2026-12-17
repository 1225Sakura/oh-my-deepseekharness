/**
 * omd HUD client half —— dsh web 客户端插件（0.9.1 视觉重设计：继承 dsh 设计系统）。
 *
 * 形态：dsh client-modules 懒加载 CJS bundle（window.__ModuleLoader__.load 注册工厂，
 * 工厂执行只注册、不运行副作用；首次物化时才执行本体）。**手工维护，无构建步骤**——
 * 保持与工厂格式逐字对齐（参照第一方包 lib/client.js 产物形态）；改动时同步
 * tests/lib/client-bundle.test.js 的沙箱断言。
 *
 * 设计（2026-12-11 视觉重做：以 dsh-context 为基准——先量它的样式表与截图，再用 scripts/hud-preview.mjs
 *   把本面板渲染出来对照；亮/暗自动跟随宿主 design-platform 的 --dsw-* token）：
 * - 层次：浅灰画布（卡片色掺 6% 主文字色，亮色≈#f1f1f1）→ 白卡（12px 圆角 + 1px 边框 + 微阴影）→ 卡内 KPI 瓦片（浅灰 + 8px 圆角）。
 *   一张卡回答一个问题：什么在跑（状态行 + 主模式）/ 带了多少上下文 / 调了多少工具 / 记忆与档位。
 * - 字阶八级：10 瓦片附注 · 11 标签与脚注 · 12 正文与次级 · 13 链接与任务句 · 14 卡片标题(600)/右侧总数(700)
 *   · 15 状态标题(600) · 20 KPI 值(700) · 24 核心读数(700)。等宽字体只用于标识符/路径。
 * - 纪律：数字一律 tabular-nums 且右对齐成列；标签一律小号灰字；强调靠字号与字重，不靠分割线；
 *   每个数字带可聚焦的「?」口径提示。色板只用宿主语义 token；颜色不是唯一信息载体：tier 必带文字。
 * - 空态：状态行「待命」+ 上次活动 →「在会话里说」卡（hint 随 modeCatalog 下发，client 不内置目录文案）
 *   → 上下文卡 → 计数卡 → 记忆卡 → 监测目录脚注。
 *
 * 行为契约不变：注册右侧边栏 tab 类型 + tab 体；面板轮询 GET /oh-my-dsh/hud.json?cwd=<会话工作区>
 * （cwd 未知时拒绝取数并显式提示）；只渲染数据面下发内容：preset 三档（minimal/focused/full）、
 * modeCatalog、detail（主模式卡 + 次要模式 + PRD 进度 + stale）、tier 色档（detail.tier 优先，
 * 缺省走 client 侧受锁副本判定）；minimal 与 detail 缺席回退 <pre> 卡文本；full 追加其他模式/
 * 记忆三区/工具调用/数据面（键缺席跳过不炸）；5s 刷新，空转退避 ≤30s，卸载停止。
 * 2026-12-11 H-A/H-B（照 dsh-context 的排版与设计）：计数=统计瓦片；占比=构成条+图例；每个数字带「?」口径提示；
 * 上下文优先读宿主官方会话投影（座注入 props.useProjection：contextPressure 占用 + contextBreakdown 三类构成，
 * 与第一方 ContextMeter 同规则同色），无投影时退回 omd 静态字符面。
 *
 * 依赖面（inject）：slots、sidebarRightTabs——缺失时 apply 告警直通（console.warn），不炸页面。
 */
window.__ModuleLoader__.load({
  id: '@sakura12/oh-my-deepseekharness',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    var React = require('react');
    var e = React.createElement;

    var HUD_ROUTE = '/oh-my-dsh/hud.json';
    var REFRESH_MS = 5000;
    var TAB_ID = 'omd-hud-panel';
    var TAB_KIND = 'omd-hud';
    var PANEL_CLASS = 'omd-hud';
    var PRESETS = ['minimal', 'focused', 'full'];
    var DEFAULT_PRESET = 'focused';

    // 宿主 design-platform token（亮/暗由宿主 body[data-ds-dark-theme] 切换；兜底值为亮色原值）。
    // accentText：宿主 link 色在亮色下仅 4.1:1（13px 正文需 4.5:1）——向 label-primary 掺 20% 提对比
    // （亮色 ≈5.5:1，暗色向近白掺仍 ≥9:1），仍是 token 派生色、无硬编码；accent 原色留给非文本的进度条填充。
    var T = {
      ink: 'var(--dsw-alias-label-primary, rgb(15, 17, 21))',
      ink2: 'var(--dsw-alias-label-secondary, rgb(97, 102, 107))', // 所有次级与说明文字（含 10–11px）：亮色 5.8:1 过 AA；label-caption 只有 1.9:1，不用于文字
      line: 'var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.04))', // 卡内分隔（比卡片边框浅一档）
      line2: 'var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.1))',
      accent: 'var(--dsw-alias-link, var(--dsw-alias-brand-primary, rgb(65, 118, 230)))',
      accentText: 'color-mix(in srgb, var(--dsw-alias-link, rgb(65, 118, 230)) 80%, var(--dsw-alias-label-primary, rgb(15, 17, 21)))',
      // 2026-12 视觉重做新增：卡面 / 画布（浅灰）/ 卡内瓦片填充 / 文字级危险色
      // 画布=卡片色掺 6% 主文字色（亮色≈#f0f0f1，暗色比卡略亮）：白卡浮于其上，亮/暗都有色差
      card: 'var(--dsw-alias-bg-layer-1, rgb(255, 255, 255))',
      canvas: 'color-mix(in srgb, var(--dsw-alias-label-primary) 6%, var(--dsw-alias-bg-layer-1, rgb(255, 255, 255)))',
      tile: 'var(--dsw-alias-interactive-bg-hover-solid, rgb(241, 243, 245))',
      // 文字用的危险色：state-error 原值在浅底上只有 4.0:1（11px 需 4.5:1），向主文字色压深一档（暗色下则是提亮）
      dangerText: 'color-mix(in srgb, var(--dsw-alias-state-error-primary, rgb(236, 19, 19)) 78%, var(--dsw-alias-label-primary, rgb(15, 17, 21)))',
      // 文字用的警示色：state-warn 原值在浅底上只有 2.2:1（hud-audit 2026-12-14 抓到审批旗标），压得更深才过 AA
      warnText: 'color-mix(in srgb, var(--dsw-alias-state-warn-primary, rgb(245, 158, 11)) 60%, var(--dsw-alias-label-primary, rgb(15, 17, 21)))',
    };
    var TIER_TEXT = { ok: '状态正常', warn: '警告', danger: '危险' };
    var TIER_COLOR = {
      ok: 'var(--dsw-alias-state-success-primary, rgb(34, 197, 94))',
      warn: 'var(--dsw-alias-state-warn-primary, rgb(245, 158, 11))',
      danger: 'var(--dsw-alias-state-error-primary, rgb(236, 19, 19))',
    };
    var IDLE_COLOR = 'var(--dsw-alias-state-idle-primary, rgb(173, 178, 184))';
    var MONO = 'var(--dsh-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)';

    function useHudSnapshot(cwd, sessionId) {
      var s1 = React.useState(null), snap = s1[0], setSnap = s1[1];
      var s2 = React.useState(null), err = s2[0], setErr = s2[1];
      var s3 = React.useState(false), noCwd = s3[0], setNoCwd = s3[1];
      React.useEffect(function () {
        // cwd 未知（sessionId/useSessions 缺席或会话尚无 cwd）→ 不取数：静默回落宿主
        // process.cwd() 正是「面板永远空」的病灶（hud-route.js 缺省锚宿主进程目录），
        // 此处显式拒绝，改呈现「未绑定会话工作区」提示。
        if (!cwd) { setNoCwd(true); setSnap(null); setErr(null); return; }
        setNoCwd(false);
        var stopped = false;
        var timer = null;
        var lastKey = null;
        var delay = REFRESH_MS;
        function schedule() { timer = setTimeout(tick, delay); }
        function tick() {
          // N2：带上会话 id（座注入 props.sessionId）——数据面按会话出全程计数；缺席/非法时服务端按工作区聚合
          fetch(HUD_ROUTE + '?cwd=' + encodeURIComponent(cwd) + (sessionId ? '&session=' + encodeURIComponent(sessionId) : '') + '&lang=' + activeLocale() + '&_=' + Date.now(), { headers: { accept: 'application/json' } })
            .then(function (r) { return r.json(); })
            .then(function (data) {
              if (stopped) return;
              if (data && data.ok) {
                // 空转自适应退避：内容不变间隔翻倍（5s→≤30s），有变化即复位 5s。
                // 退避 key 不含卡面与全程计数：卡里的「计数: 工具 N」每次工具调用都变，若进 key 会把空转退避永久复位到 5s
                // （独立评审 2026-12-09 LOW）；模式/PRD/干预/stale/上次活动的变化仍能立即复位。
                var kd = data.detail;
                var key = JSON.stringify([data.summary, data.lastActivity, kd && kd.tier, kd && kd.modes, kd && kd.prd, kd && kd.interventions]);
                if (key === lastKey) { delay = Math.min(delay * 2, 30000); }
                else { delay = REFRESH_MS; lastKey = key; }
                setSnap(data); setErr(null);
              }
              else setErr((data && data.error) || 'HUD 数据面返回异常');
            })
            .catch(function (ex) { if (!stopped) setErr(String((ex && ex.message) || ex)); })
            .finally(function () { if (!stopped) schedule(); });
        }
        tick();
        return function () { stopped = true; if (timer) clearTimeout(timer); };
        // deps 含 cwd：会话 store 异步水合后 cwd 到达须重跑 effect。
      }, [cwd, sessionId]);
      return { snap: snap, err: err, noCwd: noCwd };
    }

    function count(v) { return String(v == null ? 0 : v); }

    /** 相对时长（分钟/小时级）；非法输入 '-'。 */
    function hbAge(at, last) {
      var a = Date.parse(at), b = Date.parse(last);
      if (!isFinite(a) || !isFinite(b)) return '-';
      var ms = a - b;
      if (ms < 0) ms = 0;
      var min = Math.floor(ms / 60000);
      if (min < 1) return '刚刚';
      if (min < 60) return min + ' 分钟';
      return Math.floor(min / 60) + ' 小时';
    }

    /** 「N 分钟前」：不足一分钟只说「刚刚」——曾拼成「刚刚前」（2026-12-17 P4 夹具里的未来时间戳照出来的潜伏 bug）；非法 '-'。 */
    function agoText(at, last) {
      var a = hbAge(at, last);
      return a === '刚刚' || a === '-' ? a : a + '前';
    }

    /** ISO → 本地 HH:MM:SS（脚注「最近取数」用；非法 '-'）。 */
    function clock(iso) {
      var d = new Date(iso);
      return isNaN(d.getTime()) ? '-' : d.toTimeString().slice(0, 8);
    }

    /** tier 判定（AC10 三条件；payload 的 detail.tier 为 lib 单源下发时直接采用）。 */
    function resolveTier(detail) {
      if (detail && TIER_TEXT[detail.tier]) return detail.tier;
      var modes = (detail && detail.modes) || [];
      var i, m;
      for (i = 0; i < modes.length; i++) {
        if (modes[i] && modes[i].state === 'failed') return 'danger';
      }
      if (modes[0] && modes[0].stale === true) return 'warn';
      for (i = 0; i < modes.length; i++) {
        m = modes[i];
        if (m && m.current_phase === 'fix') {
          var loops = m.fixLoops != null ? m.fixLoops : m.fix_loops;
          if (Number(loops || 0) >= 2) return 'warn';
        }
      }
      return 'ok';
    }

    // ---------- 原子（2026-12-11 视觉重做：以 dsh-context 为基准，经 scripts/hud-preview.mjs 渲染实测）----------
    // 层次：浅灰画布 → 白卡（12px 圆角 + 1px 边框 + 微阴影）→ 卡内 KPI 瓦片（浅灰 + 8px 圆角）。
    // 字阶：10 瓦片附注 · 11 标签/脚注 · 12 正文与次级 · 13 链接与任务句 · 14 卡片标题(600)/右侧总数(700) · 15 状态标题(600) · 20 KPI 值(700) · 24 核心读数(700)。
    // 纪律：数字一律 tabular-nums 且右对齐成列；标签一律小号灰字；强调靠字号与字重，不靠分割线；颜色只绑定语义。

    var R = { card: 'var(--dsw-radius-md, 12px)', tile: 'var(--dsw-radius-sm, 8px)' };
    // 宿主无阴影令牌：两层黑色投影（亮色下「纸浮在布上」；暗色下黑影自然不可见，层次靠色差）
    var SHADOW = '0 1px 2px rgba(0, 0, 0, 0.08), 0 6px 20px -6px rgba(0, 0, 0, 0.14)';

    /** 状态文字颜色：色相只留在点/轨上（亮色 warn 琥珀 2.1:1 不达 4.5:1）——ok 用次级色，warn/danger 用主色。 */
    function tierTextColor(tier) { return tier === 'ok' ? T.ink2 : T.ink; }

    /** 顶部状态行（画布上，不在卡内）：点 + 标题 15/600 + 次级说明 + 右侧状态文字（tier≠ok 时着色）。 */
    function statusRow(color, title, sub, rightText, rightColor, key) {
      var kids = [e('span', { key: 'dot', style: { width: 8, height: 8, borderRadius: 8, background: color, flex: '0 0 8px', alignSelf: 'center' } })];
      if (title != null) kids.push(e('span', { key: 'title', style: { fontSize: 15, fontWeight: 600, letterSpacing: '-0.01em', lineHeight: 1.3, color: T.ink } }, String(title)));
      if (sub != null) kids.push(e('span', { key: 'sub', style: { fontSize: 12, color: T.ink2, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, sub));
      if (rightText != null) kids.push(e('span', { key: 'right', style: { marginLeft: 'auto', fontSize: 12, flex: '0 0 auto', color: rightColor || T.ink2 } }, rightText));
      return e('div', { key: key || 'status', style: { display: 'flex', alignItems: 'baseline', gap: 8, padding: '2px 2px 0' } }, kids);
    }

    /** 卡片：白底 + 1px 边框 + 12px 圆角 + 微阴影。 */
    function card(key, children, opts) {
      var o = opts || {};
      var st = { background: T.card, border: '1px solid ' + T.line2, borderRadius: R.card, boxShadow: SHADOW };
      st.padding = o.pad === false ? 0 : '12px 14px';
      return e('div', { key: key, style: st }, children);
    }

    /** 卡片标题行：左 14/600（可带「?」），右 14/700 等宽读数。 */
    function cardHead(left, right, key, rightColor) {
      return e('div', { key: key || 'head', style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 10 } }, [
        e('span', { style: { fontSize: 14, fontWeight: 600, color: T.ink, minWidth: 0 } }, left),
        // right 可以是节点数组：需要只给其中一段着色时由调用方包 span（如活动卡的「· 错 N」）
        right != null ? e('span', { style: { fontSize: 14, fontWeight: 700, color: rightColor || T.ink, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', flex: '0 0 auto' } }, right) : null,
      ]);
    }

    /** 卡内小节标题（11/600 次级色、字距 0.02em）：不画分割线，靠留白分节。 */
    function subhead(text, key) {
      return e('div', { key: key, style: { marginTop: 14, marginBottom: 4, fontSize: 11, fontWeight: 600, letterSpacing: '0.02em', color: T.ink2 } }, text);
    }

    /** 键值行：标签 12 次级色；值 12/600 主色 tabular-nums 右对齐；可选灰色副注（值的左侧）；mono 仅标识符/路径。 */
    function field(label, value, opts) {
      var o = opts || {};
      var valStyle = { fontSize: 12, fontWeight: 600, fontVariantNumeric: 'tabular-nums', textAlign: 'right', minWidth: 0, color: T.ink, whiteSpace: 'nowrap' };
      if (o.mono) { valStyle.fontFamily = MONO; valStyle.fontWeight = 400; }
      if (o.bold) valStyle.fontWeight = 700;
      if (o.color) valStyle.color = o.color;
      if (!o.sub) valStyle.marginLeft = 'auto';
      // grid-column 只在 span 时写入——undefined 键在 React 省略，但会被某些序列化器写成命名网格线
      var cellStyle = { display: 'flex', alignItems: 'baseline', gap: 10, minHeight: 24 };
      if (o.span) cellStyle.gridColumn = '1 / -1';
      if (o.mt) cellStyle.marginTop = o.mt;
      var cellProps = { key: o.key || label, style: cellStyle }; // 标签是界面文案；o.raw 只作用于值（用户内容）
      if (o.title) cellProps['data-tip'] = o.title; // P2：口径挂 data-tip（根节点委托画气泡），不再用原生 title
      return e('div', cellProps, [
        e('span', { style: { fontSize: 12, color: T.ink2, flex: '0 1 auto', minWidth: 0, whiteSpace: 'nowrap' } }, label),
        o.sub ? e('span', { style: { marginLeft: 'auto', fontSize: 11, color: T.ink2, whiteSpace: 'nowrap' } }, o.sub) : null,
        e('span', { style: valStyle, 'data-raw': o.raw ? '1' : undefined }, value == null ? '—' : String(value)), // 用户内容：本地化原样放过
      ]);
    }

    function grid(cells, key) {
      return e('div', { key: key, style: { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', columnGap: 16, rowGap: 2 } }, cells);
    }

    /** 脚注（画布上）：11 说明色；路径/时间等 mono 段由调用方包好。 */
    function footnote(parts, key) {
      return e('div', { key: key, style: { fontSize: 11, color: T.ink2, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'baseline', padding: '0 2px' } }, parts);
    }
    function mono(text) { return e('span', { style: { fontFamily: MONO } }, String(text)); }

    /** PRD 进度：标签行（左标签、右「n/m 通过」等宽）+ 8px 胶囊进度条（accent 填充）。 */
    function prdProgress(prd) {
      var total = Number(prd.total) || 0;
      var done = Number(prd.done) || 0;
      var pct = total > 0 ? Math.max(0, Math.min(100, Math.round((done / total) * 100))) : 0;
      return e('div', { key: 'prd', style: { marginTop: 12 } }, [
        field('PRD 进度', done + '/' + total + ' 通过' + (prd.current ? ' · 当前 ' + prd.current : '')),
        e('div', { key: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': done,
          style: { height: 8, borderRadius: 4, background: T.line2, overflow: 'hidden', marginTop: 6 } },
          e('div', { key: 'fill', style: { height: '100%', width: pct + '%', background: T.accent, borderRadius: 4 } })),
      ]);
    }

    /** 主模式的紧凑两列字段（阶段/轮次 · 代理/故事 · 最近活动通栏）。 */
    function modeFields(mm, at, key) {
      var cells = [
        field('阶段', mm.current_phase != null ? String(mm.current_phase) : '-', { mono: true }),
        field('轮次', mm.iteration != null ? String(mm.iteration) : '未上报'),
        field('代理', Array.isArray(mm.active_agents) ? mm.active_agents.length + ' 个' : '未上报'),
        field('故事', mm.current_story != null ? String(mm.current_story) : '未上报', { mono: true, raw: mm.current_story != null }), // 故事名是用户内容；「未上报」是界面文案
      ];
      if (at != null && mm.updatedAt != null) cells.push(field('最近活动', agoText(at, mm.updatedAt), { span: true, key: 'la' }));
      return grid(cells, key || 'fields');
    }

    function staleLine(mm, key) {
      if (mm.stale !== true) return null;
      // 不写死「2 小时」——读 server 下发的真实阈值；旧 server 无 staleAfterMs 时不说时长。
      var th = typeof mm.staleAfterMs === 'number' && isFinite(mm.staleAfterMs)
        ? (mm.staleAfterMs >= 3600000 ? Math.round(mm.staleAfterMs / 3600000) + ' 小时' : Math.round(mm.staleAfterMs / 60000) + ' 分钟')
        : null;
      return e('div', { key: key || 'stale', style: { marginTop: 8, fontSize: 12, color: T.ink, lineHeight: 1.5 } },
        th != null
          ? '状态已超过阈值（' + th + '）未更新 · 上次 ' + clock(mm.updatedAt)
          : '状态超过阈值未更新 · 上次 ' + (mm.updatedAt != null ? clock(mm.updatedAt) : '-'));
    }

    function modeBrief(m) { return (m.label != null ? m.label : m.mode) + '（' + m.mode + '）'; }
    function modeNames(arr) { var out = []; for (var i = 0; i < arr.length; i++) out.push(modeBrief(arr[i])); return out; }

    /** 次要模式卡（full）：标题=modeBrief + 字段两列 + stale 行。 */
    function minorCard(m, key, at) {
      var mm = m || {};
      return card(key, [cardHead(modeBrief(mm), null), modeFields(mm, at, 'f'), staleLine(mm, 's')]);
    }



    /** 空闲态首卡：「待命」状态行 + 上次活动 +「在会话里说」（hint 随 modeCatalog 下发，client 不内置目录文案）。 */
    function sayCard(snap) {
      var cat = Array.isArray(snap.modeCatalog) ? snap.modeCatalog : [];
      // 空闲态的「待命」状态行就是这张卡的卡头（单行状态独占一张卡会显得空洞）
      var kids = [statusRow(IDLE_COLOR, '待命', '当前没有运行中的 omd 模式', null, null, 'st')];
      var la = snap.lastActivity;
      if (la && la.updatedAt)
        kids.push(e('div', { key: 'la', style: { fontSize: 12, color: T.ink2 } },
          '上次活动 ' + String(la.mode || '?') + ' · ' + agoText(snap.at, la.updatedAt)));
      kids.push(subhead('在会话里说', 'h-say'));
      for (var i = 0; i < cat.length; i++) {
        var c = cat[i] || {};
        kids.push(e('div', { key: 'c' + i, style: { display: 'flex', alignItems: 'baseline', gap: 10, padding: '6px 0' } }, [
          e('span', { style: { fontSize: 13, color: T.accentText, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, String(c.hint != null ? c.hint : c.mode)),
          e('span', { style: { marginLeft: 'auto', fontSize: 12, color: T.ink2, flex: '0 0 auto' } }, String(c.label != null ? c.label : c.mode)),
        ]));
      }
      return card('say', kids);
    }

    /** 口径说明：每个数字都能查到「怎么算的」。 */
    var CAL = {
      counts: '口径：进程内累计——自会话进入干预台账起计，宿主重启即归零；恢复的会话从恢复点起计。子代理含已结束的队员。',
      scopeCwd: '工作区口径：该目录下全部已知会话的合计（面板未绑定会话，或当前会话尚未进入台账）。',
      toolCalls: '口径：路由判定次数——落盘点在模型校验与派发之前，含之后校验失败的派发；只统计 events.jsonl 尾部 64 KiB 窗口。',
      pressure: '口径：宿主官方会话投影 contextPressure——最近一次请求由提供商上报的用量，加上此后增减的启发式补价；与聊天输入框的环形计量器同源，是参考值，不是账单。',
      breakdown: '口径：宿主官方会话投影 contextBreakdown——系统提示、工具定义、消息三类各自的启发式估算（会低估中文与 JSON schema）；三类不求和、不代表总量，只看相对占比。',
      fixed: '口径：omd 注册期静态面——协议段与技能目录的字符数（不是 token）；逐请求的装配实测用 omd_context_audit。',
      memory: '口径：.omd/notepad.md 三区条目数——工作区记忆 7 天过期，优先区永久保留，手动区由人维护。',
      // ---- P1（2026-12-12）：宿主投影面 ----
      goal: '口径：宿主官方会话投影 goal——当前持久目标（目标句、生命周期阶段、已开轮次 / 上限）；没有目标时为空。',
      todos: '口径：宿主官方会话投影 todos——todo 工具维护的任务清单（进行中在前，待办其次，已完成折叠成计数）。',
      questions: '口径：宿主官方会话投影 userQuestions——仍可回答的提问，按提问顺序；回答后移入已结算。',
      attention: '口径：「需要你」= 待回答的提问（宿主投影）+ 干预信号（omd 干预台账：同错误反复、工具错误风暴、队员失联）。全部为空时不出这张卡。',
      crew: '口径：宿主官方会话投影 subagent / subagentTiming——当前会话若是子代理，显示其身份与计时；代理名单读自 omd 干预台账（进程内自会话进入台账起计；标注「工作区合计」时是该目录下全部会话的合并）；模式代理数读自模式状态。',
      cost: '口径：宿主官方会话投影 tokenUsage——提供商上报的累计用量，四桶互斥（推理 token 已含在输出里）；只显示用量，不估算成本。',
      // ---- P3.3（2026-12-14）：omd 自有投影 ----
      activity: '口径：omd 自注册的会话投影 omdActivity——把宿主会话事件折成逐轮计数与旗标（调用按种类着色；派发带角色与档位；错误按 callId 对回工具名）。按会话日志从头折叠，覆盖整个会话。点柱看该轮摘要；摘要里的「你：」「答：」读自宿主官方投影 turnOutline。',
      skills: '口径：本会话里工具名为 skill 的调用（技能加载），按技能名计数——与 omd 干预台账的技能加载计数同源。',
      // ---- P4（2026-12-17）：编队泳道 ----
      lanes: '口径：轨道是 team 技能的五段流水线；当前阶段取自 team 模式状态的 current_phase，「已交接」= 该阶段写过交接文档（omd_handoff_write）；队员泳道读自 omd 干预台账（进程内自会话进入台账起计）。',
    };

    // ---- 中英双语（hud-cockpit P2.5，2026-12-14）----
    // 做法：面板渲染出的元素树在出口统一本地化（localize）——不逐个改写调用点。整句查字典；英文语序不同的整句用规则；
    // 拼接出来的片段（「文件 9 · 命令 2」「步骤 3」）用片段规则循环替换；剩下的中文视为服务端/用户内容，原样放过。
    // 语言来源：宿主 LocaleRuntime（apply 时经 ctx.get('locale') 可选取得；缺席 → 中文）。只发 zh/en 两种文案，其他语言回落英文。
    // 中文环境 localize 原样返回（零开销）。覆盖面由测试钉住：全部场景在英文下不残留中文（服务端/用户内容除外）+ 源码里每条中文都可译或在豁免单上。
    var LOCALE_RT = null;
    function activeLocale() {
      // 缺席 / 读不到 → 中文；zh → 中文；其余（en 与未发的语言）→ 英文
      try {
        var a = LOCALE_RT && typeof LOCALE_RT.getLocale === 'function' ? LOCALE_RT.getLocale().active : null;
        a = a == null ? '' : String(a).toLowerCase();
        return !a || a.indexOf('zh') === 0 ? 'zh' : 'en'; // zh / zh-CN / zh-Hans 都算中文
      } catch (e) { return 'zh'; }
    }
    var I18N = {
      // 固定文案：标签、状态、卡头、口径全文
      exact: {
        '状态正常': 'Healthy', '警告': 'Warning', '危险': 'Critical',
        '待命': 'Standby', '当前没有运行中的 omd 模式': 'No omd mode is running', '加载中': 'Loading', 'omd 编排状态': 'omd status',
        '数据面不可用': 'Data source unavailable', '在会话里说': 'Say it in the session',
        '进行中': 'Active', '已暂停': 'Paused', '受阻': 'Blocked', '已完成': 'Done', '未上报': 'not reported',
        '阶段': 'Phase', '轮次': 'Round', '故事': 'Story', '代理': 'agents', '最近活动': 'Last activity', '刚刚': 'just now',
        '目标': 'Goal', '任务': 'Todos', '待回答': 'Open', '干预': 'Interventions', '需要你': 'Needs you',
        '身份': 'Role', '子代理': 'subagent', '计时': 'Timer', '未开始': 'not started', '模式代理': 'mode agents', '谁在干活': 'Who is working',
        '缓存读': 'Cache read', '未缓存输入': 'Uncached input', '缓存写': 'Cache write', '输出': 'Output', '代价': 'Cost', '模型': 'Model',
        '文件': 'Files', '命令': 'Shell', '网页': 'Web', '其他': 'Other',
        '被中止': 'aborted', '被阻断': 'blocked', '出错': 'error', '触顶': 'max tokens', '被中断': 'interrupted', '未知工具': 'unknown tool',
        '上下文压缩': 'Compaction', '等待审批': 'Awaiting approval', '模型重试': 'Model retry', '最近的事件': 'Recent events', '已加载技能': 'Skills loaded', '活动': 'Activity',
        '本会话计数': 'Session counts', '工具调用': 'Tool calls', '技能加载': 'Skill loads', '推理档位（tierEffort）': 'Reasoning effort (tierEffort)',
        '档位映射': 'Tier map', '最近下发': 'Last dispatch', '未配置': 'unset', '路由判定': 'Routing decisions', 'fallback 异常': 'fallback errors',
        '数据面': 'Data source', '其他模式': 'Other modes', '主模式': 'Main mode', 'PRD 进度': 'PRD progress',
        '上下文': 'Context', '构成': 'Breakdown', '占用未知': 'window unknown',
        '相对占比，非占窗（窗口容量未上报）': 'Relative share, not of window (window size not reported)', '窗口占用与构成': 'Context window and breakdown',
        '系统提示': 'System prompt', '工具定义': 'Tool definitions', '消息': 'Messages', '协议段': 'Protocol', '技能目录': 'Skill catalog', 'omd 固定负载': 'omd fixed load',
        '上下文（固定负载）': 'Context (fixed load)', '档位构成': 'By tier',
        '记忆': 'Memory', '记忆（notepad 三区）': 'Memory (notepad, 3 zones)', '工作区': 'Working', '工作区（working）': 'Working memory',
        // ---- P4：编队泳道 / 设置卡 ----
        '编队泳道': 'Team lanes', '已交接': 'Done', '待开始': 'Pending', '运行中': 'Running', '已结束': 'Ended',
        '设置': 'Settings', '收起设置': 'Hide settings', '预设': 'Preset', '显示这些卡片': 'Show these cards', '恢复默认': 'Reset',
        '精简': 'Minimal', '聚焦': 'Focused', '完整': 'Full', '计数': 'Counts', '服务端默认': 'Server default', '还没有派出队员': 'No teammates dispatched yet',
        '口径：轨道是 team 技能的五段流水线；当前阶段取自 team 模式状态的 current_phase，「已交接」= 该阶段写过交接文档（omd_handoff_write）；队员泳道读自 omd 干预台账（进程内自会话进入台账起计）。': 'Source: the track is the team skill five-stage pipeline; the current stage comes from the team mode state current_phase; "Handed off" = a handoff doc was written for that stage (omd_handoff_write); teammate lanes come from the omd intervention ledger (counted in process since the session entered the ledger).',
        '预设与卡片显示；只存在本浏览器，不改服务端配置': 'Preset and card visibility; stored in this browser only, the server config is not touched',
        '优先区': 'Priority', '优先区（priority）': 'Priority memory', '手动区': 'Manual', '手动区（manual）': 'Manual memory',
        '手动维护': 'by hand', '永久保留': 'kept forever', '收起': 'Collapse', // 瓦片备注宽度有限：英文要短（hud-audit 量出 maintained by hand 被截成省略号）
        '最近取数': 'Fetched', '最近取数 ': 'Fetched ', '正在监测目录：': 'Watching: ',
        // 模式名与触发提示不在这里：目录文案单源自服务端（lib/hud.js 按 Config.language 出英文），客户端只渲染（⑭）
        'omd 编排状态五要素摘要卡（mode/round/story/agents/todo）': 'omd status summary: mode / round / story / agents / todos',
        // 口径全文
        '口径：宿主官方会话投影 contextPressure——最近一次请求由提供商上报的用量，加上此后增减的启发式补价；与聊天输入框的环形计量器同源，是参考值，不是账单。': 'Source: host session projection contextPressure - the usage the provider reported for the last request plus a heuristic for everything added or removed since. Same source as the ring meter next to the chat input; a reference, not a bill.',
        '口径：宿主官方会话投影 contextBreakdown——系统提示、工具定义、消息三类各自的启发式估算（会低估中文与 JSON schema）；三类不求和、不代表总量，只看相对占比。': 'Source: host session projection contextBreakdown - heuristic estimates for the three groups system prompt, tool definitions and messages (they undercount Chinese text and JSON schemas). The three do not add up to a total; read the relative shares only.',
        '口径：进程内累计——自会话进入干预台账起计，宿主重启即归零；恢复的会话从恢复点起计。子代理含已结束的队员。': 'Counted in process since the session entered the intervention ledger; resets when the host restarts, and a resumed session counts from the resume point. Subagents include teammates that have ended.',
        '口径：.omd/notepad.md 三区条目数——工作区记忆 7 天过期，优先区永久保留，手动区由人维护。': 'Entry counts of the three zones in .omd/notepad.md - working memory expires after 7 days, the priority zone is kept forever, the manual zone is maintained by hand.',
        '口径：omd 注册期静态面——协议段与技能目录的字符数（不是 token）；逐请求的装配实测用 omd_context_audit。': 'The static face at omd registration time - character counts (not tokens) of the protocol sections and the skill catalog. For the per-request assembly measurement use omd_context_audit.',
        '口径：模式状态读自 .omd/state（按 cwd + sessionId 派生）；「未更新」按服务端下发的 staleAfterMs 判定。': 'Mode state is read from .omd/state (derived from cwd + sessionId); "stale" is judged by the staleAfterMs the server sends.',
        '口径：宿主官方会话投影 subagent / subagentTiming——当前会话若是子代理，显示其身份与计时；代理名单读自 omd 干预台账（进程内自会话进入台账起计；标注「工作区合计」时是该目录下全部会话的合并）；模式代理数读自模式状态。': 'Source: host session projections subagent / subagentTiming - when the current session is a subagent, its role and timer. The agent list comes from the omd intervention ledger (counted in process since the session entered the ledger; "all sessions in this workspace" marks a merge over every session in that directory); the mode agent count comes from mode state.',
        '口径：路由判定次数——落盘点在模型校验与派发之前，含之后校验失败的派发；只统计 events.jsonl 尾部 64 KiB 窗口。': 'Number of routing decisions - recorded before model validation and dispatch, so failed validations are included; only the last 64 KiB of events.jsonl is counted.',
        '口径：「需要你」= 待回答的提问（宿主投影）+ 干预信号（omd 干预台账：同错误反复、工具错误风暴、队员失联）。全部为空时不出这张卡。': '"Needs you" = open questions (host projection) + intervention signals (omd intervention ledger: repeated errors, tool error storms, stale teammates). The card is hidden when both are empty.',
        '口径：宿主官方会话投影 goal——当前持久目标（目标句、生命周期阶段、已开轮次 / 上限）；没有目标时为空。': 'Source: host session projection goal - the current persistent goal (objective, lifecycle phase, rounds started / cap). Empty when there is no goal.',
        '口径：宿主官方会话投影 todos——todo 工具维护的任务清单（进行中在前，待办其次，已完成折叠成计数）。': 'Source: host session projection todos - the list kept by the todo tool (in progress first, then pending; completed items are folded into a count).',
        '口径：宿主官方会话投影 userQuestions——仍可回答的提问，按提问顺序；回答后移入已结算。': 'Source: host session projection userQuestions - questions that can still be answered, in the order asked; answered ones move to settled.',
        '口径：omd 自注册的会话投影 omdActivity——把宿主会话事件折成逐轮计数与旗标（调用按种类着色；派发带角色与档位；错误按 callId 对回工具名）。按会话日志从头折叠，覆盖整个会话。点柱看该轮摘要；摘要里的「你：」「答：」读自宿主官方投影 turnOutline。': 'Source: omd own session projection omdActivity - folds host session events into per-turn counts and flags (calls coloured by kind; dispatches carry role and tier; errors are matched to the tool name by callId). Folded from the start of the session log, so it covers the whole session. Click a bar for that turn; "You:" / "Reply:" in the brief come from the host projection turnOutline.',
        '口径：本会话里工具名为 skill 的调用（技能加载），按技能名计数——与 omd 干预台账的技能加载计数同源。': 'Calls of the tool named skill in this session (skill loads), counted by skill name - same source as the skill-load count in the omd intervention ledger.',
        '口径：宿主官方会话投影 tokenUsage——提供商上报的累计用量，四桶互斥（推理 token 已含在输出里）；只显示用量，不估算成本。': 'Source: host session projection tokenUsage - cumulative usage reported by the provider; the four buckets are disjoint (reasoning tokens are part of the output). Usage only - no cost estimate.',
        '工作区口径：该目录下全部已知会话的合计（面板未绑定会话，或当前会话尚未进入台账）。': 'Workspace scope: the sum over every known session in that directory (the panel is not bound to a session, or the current session has not entered the ledger yet).',
        // 边界分支：未绑定工作区 / 数据面异常 / minimal 脚注
        '未绑定会话工作区': 'No session workspace',
        'HUD 需要当前会话的项目目录才能取数（已拒绝回落到 dsh 启动目录）。请确认本面板挂在已打开工作区的会话页内。': 'The HUD needs the project directory of the current session to fetch data (it refused to fall back to the dsh launch directory). Make sure this panel is attached to a session page with an open workspace.',
        'HUD 数据面返回异常': 'The HUD data source returned an error',
        '未知': 'unknown',
        // 服务端干预台账的三条消息模板里的固定后半句（模板整体由下面的规则重排；漂移由测试 56 用真实消息钉住）
        '同错误 3 次提前停——换策略而非重试': 'stop after 3 repeats - change strategy instead of retrying',
        '环境或参数系统性失败，先停手诊断': 'the environment or the arguments are failing systematically; stop and diagnose first',
        'list_agents 核实；仅报告不自动杀': 'verify with list_agents; reported only, never killed automatically',
      },
      // 整句规则：英文语序与中文不同的，整体重排
      // 规则按序首中即止：专用规则必须排在通用规则前面（「第 N 轮 · 调用 M」排在「第 N 轮…」前；档位图例排在通用括号规则前）
      rules: [
        [/^第 (\d+) \/ (\d+) 轮$/, function (m, a, b) { return 'Round ' + a + ' / ' + b; }],
        [/^第 (\d+) 轮触顶$/, function (m, a) { return 'Turn ' + a + ' hit max tokens'; }],
        [/^第 (\d+) 轮：调用 (\d+)（([^）)]+)）(.*)$/, function (m, a, b, kinds, rest) { return 'Turn ' + a + ': ' + b + ' calls (' + t9(kinds) + ')' + t9(rest); }],
        [/^(\d+) 轮 · 调用 (\d+)$/, function (m, a, b) { return a + ' turns · ' + b + ' calls'; }],
        [/^第 (\d+) 轮 · 调用 (\d+)(.*)$/, function (m, a, b, rest) { return 'Turn ' + a + ' · ' + b + ' calls' + t9(rest); }],
        [/^第 (\d+) 轮(.+)$/, function (m, a, kind) { return 'Turn ' + a + ': ' + t9(kind); }],
        [/^第 (\d+) 轮$/, function (m, a) { return 'Turn ' + a; }],
        [/^(\S+) (\d+) 次（(\d+)%）$/, function (m, tier, n, pct) { return tier + ' ×' + n + ' (' + pct + '%)'; }],
        [/^(\d+) 个代理(（工作区合计）)?$/, function (m, a, all) { return a + (a === '1' ? ' agent' : ' agents') + (all ? ' (all sessions in this workspace)' : ''); }],
        [/^另有 (\d+) 个模式：(.+)$/, function (m, a, list) { return a + ' more mode' + (a === '1' ? '' : 's') + ': ' + t9(list); }],
        [/^另有 (\d+) 个$/, function (m, a) { return a + ' more'; }],
        [/^展开全部（(\d+)）$/, function (m, a) { return 'Show all (' + a + ')'; }],
        [/^已完成 (\d+)$/, function (m, a) { return a + ' done'; }],
        [/^本工作区计数（(\d+) 会话）$/, function (m, a) { return 'Workspace counts (' + a + ' sessions)'; }],
        [/^(\d+) 字符 · core (\d+) \/ ext (\d+)（共 (\d+)）$/, function (m, a, b, c, d) { return a + ' chars · core ' + b + ' / ext ' + c + ' (total ' + d + ')'; }],
        [/^(\d+) 字符 · core (\d+) \/ ext (\d+)$/, function (m, a, b, c) { return a + ' chars · core ' + b + ' / ext ' + c; }],
        [/^(\d+) 字符（已注入）$/, function (m, a) { return a + ' chars (injected)'; }],
        [/^(\d+) 字符$/, function (m, a) { return a + ' chars'; }],
        [/^≈ ([\d.]+[kM]?) \/ ([\d.]+[kM]?) 窗口占用$/, function (m, a, b) { return '≈ ' + a + ' / ' + b + ' of window'; }],
        [/^(\d+)\/(\d+) 通过 · 当前 (.+)$/, function (m, a, b, story) { return a + '/' + b + ' passed · now: ' + t9(story); }],
        [/^(.+?) ≈ ([\d.]+[kM]?) · 占窗 ([\d.]+)% — (.+)$/, function (m, label, tok, pct, cal) { return t9(label) + ' ≈ ' + tok + ' · ' + pct + '% of window — ' + t9(cal); }],
        [/^(.+?) ≈ ([\d.]+[kM]?) · (\d+)% — (.+)$/, function (m, label, tok, pct, cal) { return t9(label) + ' ≈ ' + tok + ' · ' + pct + '% — ' + t9(cal); }],
        [/^最近 (\d+) 轮的工具调用与事件$/, function (m, a) { return 'Tool calls and events for the last ' + a + ' turns'; }],
        [/^状态已超过阈值（(\d+) 小时）未更新 · 上次 (.+)$/, function (m, h, when) { return 'Stale for over ' + h + 'h · last update ' + t9(when); }],
        [/^状态已超过阈值（(\d+) 分钟）未更新 · 上次 (.+)$/, function (m, min, when) { return 'Stale for over ' + min + ' min · last update ' + t9(when); }],
        [/^错误 (.+)$/, function (m, name) { return 'error in ' + name; }],
        [/^技能 (.+)$/, function (m, name) { return 'skill ' + name; }],
        [/^命令 (.+)$/, function (m, name) { return 'cmd ' + name; }],
        [/^派发 (.+)$/, function (m, rest) { return 'dispatch ' + rest; }],
        [/^你：([\s\S]*)$/, function (m, text) { return 'You: ' + text; }],
        [/^答：([\s\S]*)$/, function (m, text) { return 'Reply: ' + text; }],
        [/^已结束 · (.+?) · (.+)$/, function (m, dur, reason) { return 'ended · ' + t9(dur) + ' · ' + reason; }],
        [/^已结束 · (.+)$/, function (m, rest) { return 'ended · ' + t9(rest); }],
        [/^运行中 · (.+)$/, function (m, rest) { return 'running · ' + t9(rest); }],
        [/^进行中 · 已用 (.+)$/, function (m, d) { return 'active · elapsed ' + t9(d); }],
        [/^已结束 · 累计 (.+)$/, function (m, d) { return 'ended · total ' + t9(d); }],
        [/^同错误 (\d+) 次：(.+)$/, function (m, n, sample) { return 'same error ' + n + '×: ' + sample; }, 'raw'], // 样本是用户内容
        [/^已结束 · (.+?) · (.+)$/, function (m, dur, reason) { return 'ended · ' + t9(dur) + ' · ' + reason; }, 'raw'], // 收尾原因是用户内容
        [/^(.+)（确认 dsh web 宿主已加载 omd 插件；或经 omd_hud_render 获取同款摘要）$/, function (m, err) { return err + ' (check that the dsh web host has loaded the omd plugin, or call omd_hud_render for the same summary)'; }],
        [/^口径：宿主 modelSelection 投影——最近一次模型请求实际使用的路由（(.+?)）$/, function (m, prov) { return 'Source: host modelSelection projection - the route actually used by the last model request (' + prov + ')'; }],
        [/^状态超过阈值未更新 · 上次 (.+)$/, function (m, when) { return 'Stale · last update ' + t9(when); }],
        [/^上次活动 (.+)$/, function (m, rest) { return 'Last activity ' + t9(rest); }],
        [/^正在监测 (.+?) · 最近取数 (.+)$/, function (m, dir, at) { return 'Watching ' + dir + ' · fetched ' + at; }],
        [/^最近取数 (.+?) · (.+)$/, function (m, at, dir) { return 'Fetched ' + at + ' · ' + dir; }],
        [/^最近取数 (.+)$/, function (m, at) { return 'Fetched ' + at; }],
        [/^上次活动 (.+)$/, function (m, when) { return 'Last activity ' + when; }],
        // 服务端干预消息模板（lib/intervene.js detectInterventions）
        [/^同一错误已出现 (\d+) 次（协议阈值 (\d+)：(.+)）$/, function (m, n, th, tail) { return 'The same error has occurred ' + n + ' times (protocol threshold ' + th + ': ' + t9(tail) + ')'; }],
        [/^(\d+)s 内 (\d+) 次工具错误（阈值 (\d+)）——(.+)$/, function (m, win, n, th, tail) { return n + ' tool errors in ' + win + 's (threshold ' + th + ') - ' + t9(tail); }],
        [/^队员 (.+?) running 已 (\d+)s 无 end（阈值 (\d+)s）——(.+)$/, function (m, who, sec, th, tail) { return 'Teammate ' + who + ' has been running for ' + sec + 's without an end event (threshold ' + th + 's) - ' + t9(tail); }],
        [/^(\d+) 小时 (\d+) 分 (\d+) 秒$/, function (m, a, b, c) { return a + 'h ' + b + 'm ' + c + 's'; }],
        [/^(\d+) 小时 (\d+) 分$/, function (m, a, b) { return a + 'h ' + b + 'm'; }],
        [/^(\d+) 分 (\d+) 秒$/, function (m, a, b) { return a + 'm ' + b + 's'; }],
        [/^(\d+) 小时$/, function (m, a) { return a + 'h'; }],
        [/^(\d+) 分$/, function (m, a) { return a + 'm'; }],
        [/^(\d+) 秒$/, function (m, a) { return a + 's'; }],
        [/^(.+?)（([^（）]+)）$/, function (m, a, b) { return t9(a) + ' (' + b + ')'; }],
        [/^(\d+) 分钟前$/, function (m, a) { return a + ' min ago'; }],
        [/^(\d+) 小时前$/, function (m, a) { return a + 'h ago'; }],
        [/^(\d+) 天前$/, function (m, a) { return a + 'd ago'; }],
        [/^(\d+) 天过期$/, function (m, a) { return 'expires in ' + a + 'd'; }],
        // P4：编队泳道 / 设置卡（专用规则先于下面的通用括号规则）
        [/^(plan|prd|exec|verify|fix) · (.+)$/, function (m, s, st) { return s + ' · ' + t9(st); }],
        [/^(plan|prd|exec|verify|fix)：(.+)$/, function (m, s, st) { return s + ': ' + t9(st); }],
        [/^(\d+) 轮$/, function (m, a) { return a + (a === '1' ? ' round' : ' rounds'); }],
        // 最终复审（2026-12-17）：三处漏译
        [/^已用 (\d+)% — (.+)$/, function (m, pct, cal) { return 'In use ' + pct + '% — ' + t9(cal); }],
        [/^子代理 · (.+)$/, function (m, label) { return 'subagent · ' + label; }],
      ],
      // 片段规则：拼接句里的成分，循环到不再变化为止
      fragments: [
        [/文件 (\d+)/g, 'files $1'], [/命令 (\d+)/g, 'shell $1'], [/网页 (\d+)/g, 'web $1'], [/其他 (\d+)/g, 'other $1'],
        [/ · 派发 (\d+)/g, ' · dispatches $1'], [/ · 错误 (\d+)/g, ' · errors $1'], [/ · 压缩 (\d+)/g, ' · compactions $1'], [/ · 步骤 (\d+)/g, ' · step $1'],
        [/ · 收尾：([^\s].*)$/g, ' · ended: $1'],
        [/ · 用时 ([^·]+)/g, ' · took $1'],
        // 嵌在已译句子里的时长（片段替换不递归调用 t9，所以时长要有自己的片段规则）
        [/(\d+) 小时 (\d+) 分 (\d+) 秒/g, '$1h $2m $3s'], [/(\d+) 小时 (\d+) 分/g, '$1h $2m'], [/(\d+) 分 (\d+) 秒/g, '$1m $2s'],
        [/(\d+) 小时(?![\u4e00-\u9fff])/g, '$1h'], [/(\d+) 分(?![\u4e00-\u9fff])/g, '$1m'], [/(\d+) 秒(?![\u4e00-\u9fff])/g, '$1s'],
        // 嵌在句中的时长（评审 2026-12-17：「Fetched 5 分钟」「Stale · last update 3 小时前」曾漏）：整句规则锚定整句，片段要自己有
        [/(\d+) 分钟前/g, '$1 min ago'], [/(\d+) 小时前/g, '$1h ago'], [/(\d+) 分钟(?![\u4e00-\u9fff])/g, '$1 min'],
        [/ (\d+) 次(?=[（\s]|$)/g, ' ×$1'],
        [/ · 错 (\d+)$/g, ' · err $1'], [/^错 (\d+)$/g, 'err $1'],
        [/^(\d+) 次$/g, '×$1'], [/^(\d+) 个$/g, '$1'], [/^(\d+) 条$/g, '$1 items'], [/^(\d+) 项$/g, '$1 items'],
      ],
    };
    var T9_CACHE = {};
    function t9(text) {
      var s = String(text);
      if (!/[\u4e00-\u9fff]/.test(s)) return s; // 没有中文：数字、路径、英文名——原样
      if (s.length > 240) return s; // 超长串按内容处理：不译也不进缓存（评审 2026-12-17：60KB 目标句会以键+值各存一份）
      if (Object.keys(T9_CACHE).length > 400) T9_CACHE = {}; // 有界
      var hit = T9_CACHE[s];
      if (hit != null) return hit;
      var out = s;
      if (Object.prototype.hasOwnProperty.call(I18N.exact, s)) out = I18N.exact[s];
      else {
        var matched = false, noFrag = false;
        for (var i = 0; i < I18N.rules.length && !matched; i++) { var r = I18N.rules[i]; if (r[0].test(s)) { out = s.replace(r[0], r[1]); matched = true; noFrag = r[2] === 'raw'; } }
        // 片段规则：整句规则命中后只要还有中文也循环替换——规则把捕获原样透传时（「最近取数 5 分钟」）要靠它补完。
        // 例外：带 'raw' 标记的规则（透传的是用户内容：错误样本、收尾原因）不再过片段循环，否则样本会被改成「评分 10m」（最终复审 2026-12-17）
        for (var pass = 0; !noFrag && pass < 6 && /[\u4e00-\u9fff]/.test(out); pass++) {
          var prev = out;
          for (var j = 0; j < I18N.fragments.length; j++) { var f = I18N.fragments[j]; f[0].lastIndex = 0; out = out.replace(f[0], f[1]); }
          // 片段里的中文成分（收尾原因、种类名）再过一遍
          out = out.replace(/ended: ([^\s·]+)/g, function (m, w) { return /[\u4e00-\u9fff]/.test(w) ? 'ended: ' + t9(w) : m; });
          if (out === prev) break;
        }
      }
      T9_CACHE[s] = out;
      return out;
    }
    /** 元素树本地化（英文环境）：文本叶子 + data-tip / aria-label；其余属性原样。中文环境原样返回同一引用。 */
    function localize(node) {
      if (activeLocale() === 'zh') return node; // 中文环境：整棵树原样返回（同一引用，零开销）
      if (node == null || typeof node === 'boolean') return node;
      if (typeof node === 'string') return t9(node);
      if (typeof node !== 'object') return node;
      if (Array.isArray(node)) { var arr = []; for (var i = 0; i < node.length; i++) arr.push(localize(node[i])); return arr; }
      // 只有「像元素」的对象（有 type 与 props）才进树；style 之类的普通对象原样返回——
      // 否则内联样式会被翻译成空壳（英文暗色页整页 1.34:1 就是这么来的，hud-audit 2026-12-14）
      if (typeof node.type === 'undefined' || !node.props || typeof node.props !== 'object') return node;
      if (typeof node.type === 'function' || node.props['data-raw']) return node; // 组件节点 / 用户内容节点：原样（规则会把「评分 10 分」改成「评分 10m」——评审 2026-12-17）
      var real = typeof node.$$typeof !== 'undefined', changed = null;
      for (var k in node.props) {
        if (!Object.prototype.hasOwnProperty.call(node.props, k)) continue;
        var v = node.props[k], nv = (k === 'data-tip' || k === 'aria-label') && typeof v === 'string' ? t9(v) : localize(v);
        if (nv !== v) (changed = changed || {})[k] = nv;
      }
      if (real) return changed ? React.cloneElement(node, changed) : node; // 真 React 元素必须 cloneElement：手拼 {type, props} 丢掉 $$typeof 就是 Minified error #31（英文环境整块空白）
      // 假形状（镜子/沙箱）：children 是独立属性——先翻 children 再决定要不要复制（先判 changed 会把整棵子树原样放过）
      var kids = Object.prototype.hasOwnProperty.call(node, 'children') ? localize(node.children) : undefined;
      if (!changed && kids === node.children) return node;
      var out = { type: node.type, props: changed ? Object.assign({}, node.props, changed) : node.props };
      if (kids !== undefined) out.children = kids;
      return out;
    }

    /** 「展开全部 / 收起」链接式按钮（P2.3）：键盘可达（button），aria-expanded 如实；悬停才出下划线。 */
    function linkBtn(key, text, expanded, tipText, onClick) {
      return e('button', { key: key, type: 'button', className: 'omd-linkbtn', 'aria-expanded': expanded ? 'true' : 'false', 'data-tip': tipText, onClick: onClick }, text);
    }

    /** 「?」口径标记（P2）：可聚焦；文案挂在 data-tip 上，由面板根节点的事件委托在滚动容器之外画气泡
     *  （原生 title 延迟长、不能排版，画在滚动容器里又会被裁切）。 */
    function tip(text, key) {
      return e('span', { key: key || 'q', className: 'omd-tip', 'data-tip': text, role: 'note', 'aria-label': text, tabIndex: 0 }, '?');
    }

    /** 标签 + 「?」口径标记。 */
    function labeled(text, calText, key) {
      return e('span', { style: { display: 'inline-flex', alignItems: 'center' } }, [text, tip(calText, key)]);
    }

    /** KPI 瓦片（dsh-context 的 Context Stats 同款）：数值在上（20/700 tabular，可带小灰单位与右对齐的彩色备注）；标签在下（11 灰）。 */
    function kpi(item, basis) {
      return e('div', { key: item.key, 'data-tip': item.title, tabIndex: 0, style: { flex: basis || '1 1 0', minWidth: 0, background: T.tile, border: '1px solid ' + T.line2, borderRadius: R.tile, padding: '10px 12px' } }, [
        e('div', { key: 'vrow', style: { display: 'flex', alignItems: 'baseline', whiteSpace: 'nowrap' } }, [
          e('span', { key: 'v', style: { fontSize: 20, fontWeight: 700, lineHeight: 1.1, color: item.color || T.ink, fontVariantNumeric: 'tabular-nums' } }, String(item.value)),
          item.unit ? e('span', { key: 'u', style: { fontSize: 11, color: T.ink2, marginLeft: 3 } }, item.unit) : null,
          // 负向量（如错误数）：紧邻数值、同一基线的彩色小字——不挤标签（会截断），也不推到瓦片右端（像贴歪的角标）
          item.note ? e('span', { key: 'n', style: { marginLeft: 6, fontSize: 11, fontWeight: 600, color: item.noteColor || T.ink2 } }, item.note) : null,
        ]),
        e('div', { key: 'lrow', style: { marginTop: 4, fontSize: 11, color: T.ink2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, item.label),
        // 可选第三行（10px 说明色）：放保留策略这类限定语——比塞进标签稳，320px 窄栏也不截断（DOM 量测 2026-12-11）
        item.sub ? e('div', { key: 'srow', style: { marginTop: 2, fontSize: 10, color: T.ink2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, item.sub) : null,
      ]);
    }
    /** 瓦片行：缺省等分一行；cols=2 时两列网格（四个指标挤一行会把标签截成省略号——DOM 量测 2026-12-12）。
     *  必须用网格而不是 flex 换行：flex-basis 算的是内容盒，加上瓦片的内边距与边框后两块超出一行，
     *  实测排成了四行一列（放大图评审 2026-12-14）；hud-audit 据 data-omd-cols 复核「声明两列就真是两列」。
     *  注意 map 不能直接传 kpi：其第二参会被当成 basis（索引）。 */
    function kpiRow(items, key, opts) {
      var o = opts || {};
      if (o.cols === 2) return e('div', { key: key, 'data-omd-cols': '2', style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 8 } }, items.map(function (it) { return kpi(it, 'none'); }));
      return e('div', { key: key, style: { display: 'flex', gap: 8 } }, items.map(function (it) { return kpi(it, '1 1 0'); }));
    }

    /** 构成条：8px 胶囊轨道；segments=[{pct,color,title,key}]，段宽=百分比；舍入为 0% 的段不渲染（第一方同款）。 */
    function stackedBar(segments, key, ariaLabel) {
      // 轨道比 border-l2 更浅：宿主的「系统提示」类别色本身就是浅灰（neutral-bluish-400），轨道深了会融成一片
      return e('div', { key: key, role: 'img', 'aria-label': ariaLabel, style: { display: 'flex', height: 10, borderRadius: 5, background: 'color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent)', overflow: 'hidden' } },
        segments.filter(function (s) { return s.pct > 0; }).map(function (s) {
          return e('div', { key: s.key, 'data-tip': s.title, style: { width: s.pct + '%', minWidth: 2, background: s.color, borderRadius: 1, flex: 'none', boxShadow: 'inset -2px 0 0 ' + T.card } }); // 段间 2px 卡底色分隔，边界不靠色差硬分
        }));
    }

    /** 图例行（dsh-context 的 Current Context 同款）：8px 色块 + 标签 + 右侧两列等宽数字。items=[{key,color,label,v1,v2,title}] */
    function legendRows(items, key) {
      return e('div', { key: key, style: { marginTop: 8 } }, items.map(function (it) {
        return e('div', { key: it.key, 'data-tip': it.title, tabIndex: 0, style: { display: 'flex', alignItems: 'center', gap: 8, height: 26 } }, [
          e('i', { 'aria-hidden': 'true', style: { width: 8, height: 8, borderRadius: 2, background: it.color, flex: '0 0 8px' } }),
          e('span', { style: { fontSize: 12, color: T.ink2, minWidth: 0 } }, it.label),
          e('span', { style: { marginLeft: 'auto', fontSize: 12, fontWeight: 600, color: T.ink, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } }, it.v1),
          it.v2 != null ? e('span', { style: { width: 40, textAlign: 'right', fontSize: 12, color: T.ink2, fontVariantNumeric: 'tabular-nums' } }, it.v2) : null,
        ]);
      }));
    }

    /** token 数格式：与第一方 ContextMeter 的 formatTokens 同规则（<1k 原样；<1M→k；≥1M→M；缩放值 ≥100 取整，否则一位小数）。 */
    function fmtTokens(v) {
      var n = Number(v);
      if (!isFinite(n)) return '-';
      if (n < 1e3) return String(n);
      var scaled = function (c) { return c >= 100 ? String(Math.round(c)) : String(Math.round(c * 10) / 10); };
      return n < 1e6 ? scaled(n / 1e3) + 'k' : scaled(n / 1e6) + 'M';
    }
    function pct2(x) { return Math.round(x * 100) / 100; }
    /** 整数占比且和恰为 100（最大余数法）：四舍五入会出现 34+28+39=101% 这种痕迹。 */
    function wholeShares(values) {
      var raw = values.map(function (v) { return v * 100; });
      var floors = raw.map(function (v) { return Math.floor(v); });
      var rest = 100 - floors.reduce(function (a, b) { return a + b; }, 0);
      var order = raw.map(function (v, i) { return { i: i, frac: v - floors[i] }; }).sort(function (a, b) { return b.frac - a.frac; });
      for (var k = 0; k < rest; k++) floors[order[k % order.length].i]++;
      return floors;
    }

    /** tier 构成（full「工具调用」卡）：四个 tier 按占比成条 + 图例；无派发 → null。色调=accent 的三档 + explicit 次级色。 */
    var TIER_SEG = [
      { key: 'low', color: 'color-mix(in srgb, ' + T.accent + ' 45%, transparent)' },
      { key: 'medium', color: 'color-mix(in srgb, ' + T.accent + ' 72%, transparent)' },
      { key: 'high', color: T.accent },
      { key: 'explicit', color: 'var(--dsw-alias-label-tertiary, rgb(90, 98, 108))' },
    ];
    function tierBar(byTier) {
      var bt = byTier || {};
      var total = 0, i, segs = [];
      for (i = 0; i < TIER_SEG.length; i++) total += Number(bt[TIER_SEG[i].key]) || 0;
      if (total <= 0) return null;
      for (i = 0; i < TIER_SEG.length; i++) {
        var n = Number(bt[TIER_SEG[i].key]) || 0;
        segs.push({ key: TIER_SEG[i].key, pct: pct2((n / total) * 100), color: TIER_SEG[i].color, title: TIER_SEG[i].key + ' ' + n + ' 次（' + Math.round((n / total) * 100) + '%）' });
      }
      return e('div', { key: 'tier-bar', style: { marginTop: 12 } }, [
        stackedBar(segs, 'tb', '档位构成'),
        legendRows(segs.map(function (s) { return { key: s.key, color: s.color, label: s.key, v1: count(bt[s.key]) + ' 次', v2: Math.round((Number(bt[s.key]) / total) * 100) + '%', title: s.title }; }), 'tl'),
      ]);
    }

    /** 三类构成色：与第一方 ContextMeter 弹出面板同一组宿主图表令牌（视觉同源）；兜底值只在主题未定义令牌时生效。 */
    // 宿主图表色原值偏浅（chart-system 是 neutral-bluish-400，在 8–10px 高的条里与轨道难分）：向主文字色压深一档，色相不变
    var CHART = {
      system: 'color-mix(in srgb, var(--dsw-alias-chart-system, rgb(148, 163, 184)) 78%, var(--dsw-alias-label-primary, rgb(15, 17, 21)))',
      tools: 'color-mix(in srgb, var(--dsw-alias-chart-tools, rgb(167, 139, 250)) 78%, var(--dsw-alias-label-primary, rgb(15, 17, 21)))',
      messages: 'color-mix(in srgb, var(--dsw-alias-chart-messages, rgb(96, 165, 250)) 78%, var(--dsw-alias-label-primary, rgb(15, 17, 21)))',
    };

    /** 官方会话投影（H-B）：hook 调用数只取决于「useProjection 是否函数」；缺席/抛错/两键皆空 → null（面板退回静态字符面）。 */
    function useLiveContext(props) {
      var useProjection = props && props.useProjection;
      if (typeof useProjection !== 'function') return null;
      var pressure, breakdown;
      try {
        pressure = useProjection('contextPressure');
        breakdown = useProjection('contextBreakdown');
      } catch (err) { return null; }
      if (pressure === undefined && breakdown === undefined) return null;
      return { pressure: pressure || null, breakdown: breakdown || null };
    }

    /**
     * 实时上下文的显示模型（纯函数）。占用率与第一方 ContextMeter 的 contextOccupancy 同规则：
     * used = projectedTokens ?? pressureTokens（null 视同缺席）；used 与 contextWindow 缺一即无占用率。
     * 一条条：总宽=占用率（占窗），内部按三类在「三类之和」里的占比切分——与第一方「一条按占用长度画、内部按构成切分」同形
     * （官方文档：三类是启发式估算、不求和、不代表总量）。窗口未知时只能是满宽构成条，并点明「相对占比，非占窗」。
     */
    function liveContextModel(live) {
      if (!live) return null;
      var p = live.pressure || {};
      var b = live.breakdown || {};
      var pos = function (v) { return v != null && isFinite(v) && Number(v) > 0 ? Number(v) : 0; };
      var used = p.projectedTokens != null && isFinite(p.projectedTokens) ? Number(p.projectedTokens)
        : (p.pressureTokens != null && isFinite(p.pressureTokens) ? Number(p.pressureTokens) : null);
      var win = p.contextWindow != null && isFinite(p.contextWindow) && Number(p.contextWindow) > 0 ? Number(p.contextWindow) : null;
      var pct = used != null && win != null ? Math.min(100, Math.round((used / win) * 100)) : null;
      var sys = pos(b.systemTokens), tools = pos(b.toolsTokens), msgs = pos(b.messageTokens);
      var sum = sys + tools + msgs;
      if (pct == null && sum <= 0) return null;
      var segs = null, i;
      if (sum > 0) {
        segs = [
          { key: 'system', label: '系统提示', tokens: sys, color: CHART.system },
          { key: 'tools', label: '工具定义', tokens: tools, color: CHART.tools },
          { key: 'messages', label: '消息', tokens: msgs, color: CHART.messages },
        ];
        var shown = wholeShares(segs.map(function (s) { return s.tokens / sum; })); // 图例百分比：和恰为 100
        for (i = 0; i < segs.length; i++) {
          segs[i].share = (segs[i].tokens / sum);
          segs[i].pct = shown[i];
          segs[i].title = segs[i].label + ' ≈ ' + fmtTokens(segs[i].tokens) + ' · ' + shown[i] + '% — ' + CAL.breakdown;
        }
      }
      var barSegs, note = null;
      if (pct != null) {
        barSegs = segs
          ? segs.map(function (s) { return { key: s.key, pct: pct2(s.share * pct), color: s.color, title: s.label + ' ≈ ' + fmtTokens(s.tokens) + ' · 占窗 ' + pct2(s.share * pct) + '% — ' + CAL.breakdown }; })
          : [{ key: 'used', pct: pct, color: T.accent, title: '已用 ' + pct + '% — ' + CAL.pressure }];
      } else {
        // 窗口未知：图例对象没有 pct，须另生成满宽构成段（否则条宽是 undefined%）
        barSegs = segs.map(function (s) { return { key: s.key, pct: s.pct, color: s.color, title: s.title }; }); // 与图例同一组整数占比
        note = '相对占比，非占窗（窗口容量未上报）';
      }
      return { pct: pct, used: used, win: win, segs: segs, barSegs: barSegs, note: note };
    }

    /** 上下文卡：有投影=「24px 占用率 + 小单位」→ 一条条 → 图例行；full 追加 omd 静态字符面为明细。
     *  无投影=静态字符面（协议段 / 技能目录两行）。 */
    function contextCard(model, cx, preset) {
      var kids = [];
      if (model) {
        kids.push(cardHead(labeled(model.win != null ? '上下文' : '构成', model.win != null ? CAL.pressure : CAL.breakdown, 'q-ctx'), model.win != null ? null : '占用未知', 'h-context'));
        if (model.win != null) kids.push(e('div', { key: 'hero', style: { display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 10 } }, [
          e('span', { style: { fontSize: 24, fontWeight: 700, lineHeight: 1.1, color: T.ink, fontVariantNumeric: 'tabular-nums' } }, model.pct + '%'),
          e('span', { style: { fontSize: 12, color: T.ink2, fontVariantNumeric: 'tabular-nums' } }, '≈ ' + fmtTokens(model.used) + ' / ' + fmtTokens(model.win) + ' 窗口占用'),
        ]));
        kids.push(stackedBar(model.barSegs, 'ctx-bar', model.win != null ? '窗口占用与构成' : '上下文构成（相对占比）'));
        if (model.segs) kids.push(legendRows(model.segs.map(function (s) {
          return { key: s.key, color: s.color, label: s.label, v1: '≈ ' + fmtTokens(s.tokens), v2: s.pct + '%', title: s.title };
        }), 'ctx-legend'));
        if (model.note) kids.push(e('div', { key: 'note', style: { marginTop: 8, fontSize: 11, color: T.ink2 } }, model.note));
      } else {
        kids.push(cardHead(labeled('上下文（固定负载）', CAL.fixed, 'q-ctx'), null, 'h-context'));
        kids.push(field('协议段', count(cx.protocolChars) + ' 字符（已注入）', { span: true }));
        kids.push(field('技能目录', count(cx.catalogChars) + ' 字符 · core ' + count(cx.core) + ' / ext ' + count(cx.extension) + '（共 ' + count(cx.skills) + '）', { span: true }));
      }
      if (model && cx && isFinite(cx.protocolChars) && preset === 'full') {
        // 有实时投影：omd 静态面降为明细（字符数不是 token，口径另注）
        kids.push(e('div', { key: 'fixed', style: { marginTop: 12, paddingTop: 10, borderTop: '1px dashed ' + T.line } }, [
          e('div', { style: { fontSize: 11, fontWeight: 600, color: T.ink2, marginBottom: 4 } }, labeled('omd 固定负载', CAL.fixed, 'q-fixed')),
          field('协议段', count(cx.protocolChars) + ' 字符'),
          field('技能目录', count(cx.catalogChars) + ' 字符 · core ' + count(cx.core) + ' / ext ' + count(cx.extension)),
        ]));
      }
      return card('card-context', kids);
    }

    /** 记忆卡：focused=三个 KPI 瓦片；full=三行键值（带保留说明）。 */
    function memoryCard(todo, preset) {
      if (preset === 'full') {
        return card('mem', [
          cardHead(labeled('记忆（notepad 三区）', CAL.memory, 'q-mem'), null, 'h-mem'),
          field('工作区（working）', count(todo.working) + ' 条', { span: true, sub: '7 天过期' }),
          field('优先区（priority）', count(todo.priority) + ' 条', { span: true, sub: '永久保留' }),
          field('手动区（manual）', count(todo.manual) + ' 条', { span: true, sub: '手动维护' }),
        ]);
      }
      return card('mem', [
        cardHead(labeled('记忆', CAL.memory, 'q-mem'), null, 'h-mem'),
        kpiRow([
          { key: 'm-work', label: '工作区', value: count(todo.working), sub: '7 天过期', title: CAL.memory },
          { key: 'm-prio', label: '优先区', value: count(todo.priority), sub: '永久保留', title: CAL.memory },
          { key: 'm-man', label: '手动区', value: count(todo.manual), sub: '手动维护', title: CAL.memory },
        ], 'tiles-mem'),
      ]);
    }

    /** 宿主投影面（P1）：目标 / 任务清单 / 待回答的提问 / 子代理身份与计时 / token 用量 / 模型。
     *  hook 调用数只取决于「useProjection 是否函数」：固定 7 次、顺序固定；任一抛错 → 整面缺席。 */
    var HOST_FACE_KEYS = ['goal', 'todos', 'userQuestions', 'subagent', 'subagentTiming', 'tokenUsage', 'modelSelection', 'omdActivity', 'turnOutline'];
    function useHostFaces(props) {
      var useProjection = props && props.useProjection;
      if (typeof useProjection !== 'function') return null;
      var faces = {};
      try {
        for (var i = 0; i < HOST_FACE_KEYS.length; i++) faces[HOST_FACE_KEYS[i]] = useProjection(HOST_FACE_KEYS[i]) || null;
      } catch (err) { return null; }
      return faces;
    }

    var GOAL_PHASE_COLOR = { active: 'var(--dsw-alias-state-success-primary, rgb(34, 197, 94))', paused: 'var(--dsw-alias-state-idle-primary, rgb(148, 163, 184))', blocked: 'var(--dsw-alias-state-warn-primary, rgb(245, 158, 11))', complete: 'var(--dsw-alias-state-success-primary, rgb(34, 197, 94))' };

    function goalPhaseText(p) {
      return { active: '进行中', paused: '已暂停', blocked: '受阻', complete: '已完成' }[p] || String(p || '-');
    }

    /** 卡内小节行：左小节标题（可带「?」）+ 右侧等宽计数（如「已完成 1」）——计数跟着标题走，不在卡底另起一行。 */
    function subheadRow(left, right, key) {
      return e('div', { key: key || 'sub', style: { marginTop: 14, marginBottom: 4, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 } }, [
        e('span', { style: { fontSize: 11, fontWeight: 600, letterSpacing: '0.02em', color: T.ink2, minWidth: 0 } }, left),
        right != null ? e('span', { style: { fontSize: 11, color: T.ink2, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', flex: '0 0 auto' } }, right) : null,
      ]);
    }

    /** 「走到哪了」卡：宿主 goal（卡头右=轮次；目标句两行截断；色点 + 阶段文字）与 todos 清单（● 进行中 / ○ 待办，已完成折叠成计数）。
     *  单独成卡：状态卡只回答「状态如何、当前任务句」，这张回答「走到哪了」——挤在一起密度过高（放大图评审 2026-12-12）。 */
    function questCard(goal, todos, expanded, onToggle) {
      var kids = [];
      var g = goal && goal.goal && typeof goal.goal.objective === 'string' ? goal.goal : null;
      var list = Array.isArray(todos) ? todos.filter(function (t) { return t && typeof t.content === 'string'; }) : [];
      if (g) {
        kids.push(cardHead(labeled('目标', CAL.goal, 'q-goal'), '第 ' + count(goal.roundsStarted) + ' / ' + count(g.maxGoalRounds) + ' 轮', 'h-goal'));
        kids.push(e('div', { key: 'goal-text', 'data-raw': '1', style: { fontSize: 13, lineHeight: 1.5, color: T.ink, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }, 'data-tip': g.objective }, g.objective)); // 用户内容：本地化原样放过
        // 阶段必带文字（不只靠颜色）；受阻时把原因跟在后面
        kids.push(e('div', { key: 'goal-phase', style: { marginTop: 6, display: 'flex', alignItems: 'baseline', gap: 6, fontSize: 12, color: T.ink2 } }, [
          e('span', { 'aria-hidden': 'true', style: { width: 6, height: 6, borderRadius: 3, background: GOAL_PHASE_COLOR[g.phase] || T.ink2, flex: '0 0 auto' } }),
          e('span', { style: { fontSize: 11, fontWeight: 600, color: T.ink } }, goalPhaseText(g.phase)),
          g.blockedReason && g.blockedReason.message ? e('span', { style: { minWidth: 0 } }, String(g.blockedReason.message)) : null,
        ]));
      }
      if (list.length) {
        var open = list.filter(function (t) { return t.status !== 'completed'; });
        var done = list.length - open.length;
        kids.push(subheadRow(labeled('任务', CAL.todos, 'q-todos'), done > 0 ? '已完成 ' + done : null, 'h-todos'));
        var openAll = !!(expanded && expanded.todos); // P2.3：折叠时最多 8 条待办、已完成只计数；展开后全列
        var shown = openAll ? open : open.slice(0, 8);
        for (var i = 0; i < shown.length; i++) {
          var t = shown[i], busy = t.status === 'in_progress';
          kids.push(e('div', { key: 'td' + i, style: { display: 'flex', alignItems: 'baseline', gap: 8, padding: '3px 0', fontSize: 12, color: busy ? T.ink : T.ink2 } }, [
            // ● / ○ 同族几何形：同字号下尺寸一致、基线一致（▸ 比 ○ 小且偏高——放大图评审）
            e('span', { 'aria-hidden': 'true', style: { flex: '0 0 auto', fontSize: 11, color: busy ? T.accentText : T.ink2 } }, busy ? '●' : '○'),
            e('span', { 'data-raw': '1', style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, 'data-tip': t.content }, t.content),
          ]));
        }
        if (openAll) for (var j = 0; j < list.length; j++) {
          var d = list[j];
          if (d.status === 'completed') kids.push(e('div', { key: 'tdd' + j, style: { display: 'flex', alignItems: 'baseline', gap: 8, padding: '3px 0', fontSize: 12, color: T.ink2 } }, [
            e('span', { 'aria-hidden': 'true', style: { flex: '0 0 auto', fontSize: 11, color: T.ink2 } }, '✓'),
            e('span', { style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, 'data-tip': d.content }, d.content),
          ]));
        }
        if (open.length > 8 || done > 0) kids.push(linkBtn('td-more', openAll ? '收起' : '展开全部（' + list.length + '）', openAll, CAL.todos, function () { onToggle('todos'); }));
      }
      return kids.length ? card('quest', kids) : null;
    }

    /** 「需要你」卡：待回答的提问（宿主 userQuestions）+ 干预信号（omd 干预台账）。全空 → null（不画空壳）。 */
    function needsCard(questions, interventions) {
      var rows = [];
      var active = questions && Array.isArray(questions.active) ? questions.active : [];
      for (var i = 0; i < active.length; i++) {
        var qs = active[i] && Array.isArray(active[i].questions) ? active[i].questions : [];
        for (var j = 0; j < qs.length; j++) {
          var q = qs[j] || {};
          var text = typeof q.question === 'string' ? q.question : '';
          if (!text) continue;
          rows.push(e('div', { key: 'q' + i + '-' + j, style: { display: 'flex', gap: 8, alignItems: 'baseline', padding: '4px 0', fontSize: 12, color: T.ink } }, [
            e('span', { style: { flex: '0 0 auto', fontSize: 11, fontWeight: 600, color: T.accentText } }, '待回答'),
            e('span', { style: { minWidth: 0 }, 'data-tip': CAL.questions }, e('span', { 'data-raw': '1' }, (q.header ? q.header + '：' : '') + text)), // 提问是用户内容；口径提示是界面文案
          ]));
        }
      }
      var iv = Array.isArray(interventions) ? interventions : [];
      for (var k = 0; k < iv.length; k++) {
        var it = iv[k] || {};
        rows.push(e('div', { key: 'iv' + k, style: { display: 'flex', gap: 8, alignItems: 'baseline', padding: '4px 0', fontSize: 12, color: T.ink } }, [
          e('span', { style: { flex: '0 0 auto', fontSize: 11, fontWeight: 600, color: T.dangerText } }, '干预'),
          e('span', { style: { minWidth: 0 } }, String(it.message || it.code || '')),
        ]));
      }
      if (!rows.length) return null;
      return card('needs', [cardHead(labeled('需要你', CAL.attention, 'q-need'), count(rows.length) + ' 项', 'h-need')].concat(rows));
    }

    function fmtDuration(ms) {
      var s = Math.max(0, Math.round((Number(ms) || 0) / 1000));
      if (s < 60) return s + ' 秒';
      var m = Math.floor(s / 60);
      if (m < 60) return m + ' 分 ' + (s % 60) + ' 秒';
      return Math.floor(m / 60) + ' 小时 ' + (m % 60) + ' 分';
    }

    /** 「谁在干活」卡：当前会话若是子代理 → 身份与计时；模式代理数读自模式状态。没有可报的 → null。 */
    function crewCard(subagent, timing, detail, preset) {
      var kids = [];
      if (subagent && typeof subagent === 'object') {
        kids.push(field('身份', '子代理' + (subagent.label ? ' · ' + subagent.label : ''), { span: true, title: CAL.crew }));
        if (timing && typeof timing === 'object') {
          kids.push(field('计时', timing.active
            ? '进行中 · 已用 ' + fmtDuration(Number(timing.active.through) - Number(timing.active.since))
            : (timing.settledMs ? '已结束 · 累计 ' + fmtDuration(timing.settledMs) : '未开始'), { span: true }));
        }
      }
      var modes = detail && Array.isArray(detail.modes) ? detail.modes : [];
      var agents = 0, i;
      for (i = 0; i < modes.length; i++) agents += modes[i] && Array.isArray(modes[i].active_agents) ? modes[i].active_agents.length : 0;
      // 代理名单（hud-cockpit P3.4）：omd 干预台账里的子代理，运行中在前、时长长的在前；scope=cwd 是工作区合计（卡头如实标注）。
      // 明细行是 full 专属——0.9.0 的 U8/AC11 决定「队员明细区不在 focused 出场」；focused 只给一行计数。
      var tm = detail && detail.teammates && Array.isArray(detail.teammates.items)
        ? detail.teammates.items.filter(function (t) { return t && (t.name || t.id); }).slice()
          .sort(function (a, b) { return (Number(b.running === true) - Number(a.running === true)) || (Number(b.seconds) || 0) - (Number(a.seconds) || 0); })
        : [];
      var head = null;
      if (tm.length && preset !== 'full') kids.push(field('代理', tm.length + ' 个' + (detail.teammates.scope === 'cwd' ? '（工作区合计）' : ''), { span: true }));
      if (tm.length && preset === 'full') {
        head = tm.length + ' 个代理' + (detail.teammates.scope === 'cwd' ? '（工作区合计）' : '');
        for (i = 0; i < tm.length && i < 8; i++) {
          (function (t, k) {
            var running = t.running === true;
            // 行可折（2026-12-17 尺子：长名字 + 长收尾原因在 380 下把名字挤成省略号）：状态放不下就换行靠右，名字不截断
            kids.push(e('div', { key: 'tm' + k, style: { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 8px', padding: '3px 0', fontSize: 12 } }, [
              e('span', { 'aria-hidden': 'true', style: { flex: '0 0 auto', fontSize: 11, color: running ? T.accentText : T.ink2 } }, running ? '●' : '○'),
              e('span', { style: { flex: '1 1 140px', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: MONO, color: running ? T.ink : T.ink2 }, 'data-tip': t.id || t.name }, String(t.name || t.id)),
              e('span', { style: { flex: '0 0 auto', marginLeft: 'auto', color: T.ink2, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } },
                (running ? '运行中 · ' : '已结束 · ') + fmtDuration((Number(t.seconds) || 0) * 1000) + (!running && typeof t.stopReason === 'string' && t.stopReason ? ' · ' + t.stopReason : '')),
            ]));
          })(tm[i], i);
        }
        if (tm.length > 8) kids.push(e('div', { key: 'tm-more', style: { fontSize: 11, color: T.ink2 } }, '另有 ' + (tm.length - 8) + ' 个'));
      }
      if (agents > 0 && !tm.length) kids.push(field('模式代理', agents + ' 个', { span: true })); // 有队员名单时不再出这一行
      if (!kids.length) return null;
      return card('crew', [cardHead(labeled('谁在干活', CAL.crew, 'q-crew'), head, 'h-crew')].concat(kids));
    }

    var USAGE_BUCKETS = [['c-cr', '缓存读', 'cacheReadTokens'], ['c-in', '未缓存输入', 'uncachedInputTokens'], ['c-cw', '缓存写', 'cacheWriteTokens'], ['c-out', '输出', 'outputTokens']];

    /** 「代价」卡：token 用量（有限数值的桶才成瓦片，两列 KPI）+ 最近一次请求的模型（有模型名才出行）。
     *  没有可显示的 → null：空对象不出四个「-」的空壳，也不出「模型 undefined」（独立评审 2026-12-12 LOW）。 */
    function costCard(usage, model) {
      var u = usage && typeof usage === 'object' ? usage : null;
      var tiles = [];
      for (var i = 0; i < USAGE_BUCKETS.length; i++) {
        var raw = u ? u[USAGE_BUCKETS[i][2]] : null; // null / '' 不是 0：Number(null) 与 Number('') 都会给 0（独立评审 2026-12-12 LOW）
        var n = raw != null && raw !== '' ? Number(raw) : NaN;
        if (isFinite(n)) tiles.push({ key: USAGE_BUCKETS[i][0], label: USAGE_BUCKETS[i][1], value: fmtTokens(n), title: CAL.cost });
      }
      var m = model && model.lastUsed && typeof model.lastUsed.model === 'string' && model.lastUsed.model ? model.lastUsed : null;
      if (!tiles.length && !m) return null;
      var kids = [cardHead(labeled('代价', CAL.cost, 'q-cost'), null, 'h-cost')];
      if (tiles.length) kids.push(kpiRow(tiles, 'tiles-cost', { cols: 2 }));
      if (m) kids.push(field('模型', m.model + (m.reasoningEffort ? ' · ' + m.reasoningEffort : ''), { span: true, mono: true, title: '口径：宿主 modelSelection 投影——最近一次模型请求实际使用的路由（' + String(m.provider || '') + '）' }));
      return card('cost', kids);
    }

    // ---- 活动时间线（hud-cockpit P3.3）：数据来自 omd 自注册的会话投影 omdActivity ----
    var PLOT_H = 56; // 柱区高度；上方另留 12px 放旗标
    var FLAG_H = 14;
    // 调用种类配色（放大图评审 2026-12-14 两轮：蓝紫相邻会糊；近黑与蓝在小尺度下也难分）：最常见的「文件」用中性灰
    // 让图面安静，「命令」紫，「omd」链接蓝（自家工具最醒目），「网页」是它的浅色——靠明度拉开而不是靠色相；「其他」最淡。
    var KIND_META = [
      ['files', '文件', CHART.system],
      ['shell', '命令', CHART.tools],
      ['omd', 'omd', T.accent],
      ['web', '网页', 'color-mix(in srgb, var(--dsw-alias-link, rgb(65, 118, 230)) 45%, var(--dsw-alias-bg-layer-1, rgb(255, 255, 255)))'],
      ['other', '其他', 'color-mix(in srgb, var(--dsw-alias-label-primary, rgb(15, 17, 21)) 18%, transparent)'],
    ];
    var END_KIND_TEXT = { aborted: '被中止', blocked: '被阻断', error: '出错', 'max-tokens': '触顶', interrupted: '被中断' };
    function endKindText(k) { return END_KIND_TEXT[k] || String(k || '-'); }
    function callsOf(b) { var n = 0, c = (b && b.calls) || {}; for (var i = 0; i < KIND_META.length; i++) n += Number(c[KIND_META[i][0]]) || 0; return n; }

    /** 某轮的旗标（至多 3 个）：错误 ✕ / 派发 ▸ / 压缩 ≡ / 审批 ? / 重试 ↺ / 异常收尾 ■。 */
    function turnFlags(b) {
      var f = [];
      if (b.errors) f.push({ k: 'e', g: '✕', color: T.dangerText });
      if (b.dispatches) f.push({ k: 'd', g: '▸', color: T.accentText });
      if (b.compactions) f.push({ k: 'c', g: '≡', color: T.ink2 });
      if (b.approvals) f.push({ k: 'a', g: '?', color: T.warnText });
      if (b.retries) f.push({ k: 'r', g: '↺', color: T.ink2 });
      if (b.endKind && b.endKind !== 'completed') f.push({ k: 'x', g: '■', color: T.dangerText });
      if (f.length > 3) f = f.slice(0, 3).concat([{ k: 'more', g: '+', color: T.ink2 }]);
      return f;
    }

    function turnTitle(b) {
      var c = b.calls || {}, parts = [];
      for (var i = 0; i < KIND_META.length; i++) if (Number(c[KIND_META[i][0]]) || 0) parts.push(KIND_META[i][1] + ' ' + c[KIND_META[i][0]]);
      var s = '第 ' + b.turn + ' 轮：调用 ' + callsOf(b) + (parts.length ? '（' + parts.join(' · ') + '）' : '');
      if (b.errors) s += ' · 错误 ' + b.errors;
      if (b.dispatches) s += ' · 派发 ' + b.dispatches;
      if (b.compactions) s += ' · 压缩 ' + b.compactions;
      if (b.steps) s += ' · 步骤 ' + b.steps;
      if (b.endKind && b.endKind !== 'completed') s += ' · 收尾：' + endKindText(b.endKind);
      return s;
    }

    /** 一根柱：上方旗标行，下方按种类自底向上堆叠（比例取本轮最大调用数；空轮画 2px 基线）。点选可看该轮摘要。 */
    function timelineCol(b, max, onPick) {
      var segs = [];
      for (var i = 0; i < KIND_META.length; i++) {
        var n = Number((b.calls || {})[KIND_META[i][0]]) || 0;
        if (n) segs.push(e('span', { key: 's' + i, style: { display: 'block', height: Math.max(2, Math.round(n / max * PLOT_H)), background: KIND_META[i][2] } }));
      }
      if (!segs.length) segs.push(e('span', { key: 's0', style: { display: 'block', height: 2, background: T.line2 } }));
      var flags = turnFlags(b), title = turnTitle(b);
      return e('button', { key: 't' + b.turn, type: 'button', className: 'omd-col', 'data-tip': title, 'aria-label': title, onClick: function () { onPick(b.turn); },
        style: { flex: '1 1 0', minWidth: 0, height: PLOT_H + FLAG_H + 2, padding: 0, border: 0, background: 'transparent', cursor: 'pointer', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 2, font: 'inherit', color: 'inherit' } }, [
        e('span', { key: 'f', 'aria-hidden': 'true', style: { display: 'block', height: FLAG_H, lineHeight: FLAG_H + 'px', fontSize: 11, textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden' } },
          flags.map(function (f) { return e('span', { key: f.k, style: { color: f.color, fontWeight: 700 } }, f.g); })),
        e('span', { key: 'bar', style: { display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' } }, segs),
      ]);
    }

    function clampText(key, text, lines, color, raw) {
      return e('div', { key: key, 'data-raw': raw ? '1' : undefined, style: { marginTop: 2, fontSize: 12, lineHeight: 1.5, color: color, display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, text);
    }

    function legendKindRow() {
      return e('div', { key: 'tl-legend', style: { display: 'flex', flexWrap: 'wrap', gap: '4px 10px', marginTop: 6, fontSize: 10, color: T.ink2 } },
        KIND_META.map(function (k) { return e('span', { key: 'lg' + k[0], style: { display: 'inline-flex', alignItems: 'center', gap: 4 } }, [
          e('span', { 'aria-hidden': 'true', style: { width: 8, height: 8, borderRadius: 2, background: k[2] } }), k[1] ]); }));
    }

    /** 最近事件行：旗标字形 + 一句话（派发带名字/角色/档位，错误带工具名，异常收尾带原因）。 */
    function recentRow(r, key) {
      if (!r || typeof r.t !== 'string') return null;
      var g, color, text;
      if (r.t === 'dispatch') { g = '▸'; color = T.accentText; text = '派发 ' + (r.label || '子代理') + (r.role ? ' · ' + String(r.role).replace(/^omd-agent-/, '') : '') + (r.tier ? ' · ' + r.tier : ''); }
      else if (r.t === 'error') { g = '✕'; color = T.dangerText; text = '错误 ' + (r.name || '未知工具'); }
      else if (r.t === 'skill') { g = '◆'; color = T.ink2; text = '技能 ' + (r.name || '?'); }
      else if (r.t === 'compaction') { g = '≡'; color = T.ink2; text = '上下文压缩'; }
      else if (r.t === 'approval') { g = '?'; color = T.warnText; text = '等待审批' + (r.name ? ' ' + r.name : ''); }
      else if (r.t === 'retry') { g = '↺'; color = T.ink2; text = '模型重试' + (r.n ? ' ×' + r.n : ''); }
      else if (r.t === 'cmd') { g = '/'; color = T.ink2; text = '命令 ' + (r.name || '?'); }
      else if (r.t === 'end') { g = '■'; color = T.dangerText; text = '第 ' + count(r.turn) + ' 轮' + endKindText(r.kind); }
      else return null;
      return e('div', { key: key, style: { display: 'flex', alignItems: 'baseline', gap: 8, padding: '3px 0', fontSize: 12, color: T.ink } }, [
        e('span', { 'aria-hidden': 'true', style: { flex: '0 0 10px', textAlign: 'center', color: color, fontWeight: 700 } }, g),
        e('span', { style: { minWidth: 0 } }, text),
      ]);
    }

    /** 「活动」卡：逐轮堆叠柱（点选看该轮摘要）+（full）图例与最近事件。没有轮次也没有事件 → null。 */
    function activityCard(activity, outline, preset, sel, expanded, onToggle) {
      var a = activity && typeof activity === 'object' ? activity : null;
      var turns = a && Array.isArray(a.turns) ? a.turns.filter(function (b) { return b && typeof b.turn === 'number'; }) : [];
      var recent = a && Array.isArray(a.recent) ? a.recent : [];
      if (!turns.length && !recent.length) return null;
      var max = 1, i;
      for (i = 0; i < turns.length; i++) { var c = callsOf(turns[i]); if (c > max) max = c; }
      var totals = a.totals || {};
      // 卡头只有「· 错 N」用文字级危险色（与图里的 ✕ 旗标呼应）——整串着红会让红色元素过多（放大图评审 2026-12-14）
      var kids = [cardHead(labeled('活动', CAL.activity, 'q-act'), [
        turns.length + ' 轮 · 调用 ' + count(totals.calls),
        totals.errors ? e('span', { key: 'act-err', style: { color: T.dangerText } }, ' · 错 ' + count(totals.errors)) : null,
      ], 'h-act')];
      if (turns.length) {
        var cols = [];
        for (i = 0; i < turns.length; i++) cols.push(timelineCol(turns[i], max, sel.setSelected));
        kids.push(e('div', { key: 'tl-plot', role: 'img', 'aria-label': '最近 ' + turns.length + ' 轮的工具调用与事件', style: { display: 'flex', alignItems: 'flex-end', gap: 3 } }, cols));
        kids.push(e('div', { key: 'tl-axis', style: { display: 'flex', justifyContent: 'space-between', fontSize: 10, color: T.ink2, marginTop: 2, fontVariantNumeric: 'tabular-nums' } }, [
          e('span', { key: 'ax0' }, '第 ' + turns[0].turn + ' 轮'), e('span', { key: 'ax1' }, '第 ' + turns[turns.length - 1].turn + ' 轮')]));
      }
      if (preset === 'full' && turns.length) kids.push(legendKindRow());
      // 选中轮的摘要：默认最新一轮；点柱切换（state 由 HudPanel 持有，hook 顺序稳定）
      var cur = turns.length ? turns[turns.length - 1].turn : null;
      for (i = 0; sel.selected != null && i < turns.length; i++) if (turns[i].turn === sel.selected) cur = sel.selected;
      if (cur != null) {
        var b = null;
        for (i = 0; i < turns.length; i++) if (turns[i].turn === cur) b = turns[i];
        var ol = null;
        for (i = 0; i < (Array.isArray(outline) ? outline.length : 0); i++) if (outline[i] && outline[i].turn === cur) ol = outline[i];
        var parts = ['第 ' + cur + ' 轮', '调用 ' + callsOf(b)];
        if (b.errors) parts.push('错误 ' + b.errors);
        if (b.dispatches) parts.push('派发 ' + b.dispatches);
        if (b.compactions) parts.push('压缩 ' + b.compactions);
        if (b.start != null && b.end != null) parts.push('用时 ' + fmtDuration(b.end - b.start));
        if (b.endKind && b.endKind !== 'completed') parts.push('收尾：' + endKindText(b.endKind)); // 用时与异常收尾并列，不互相顶掉
        var brief = [e('div', { key: 'tb1', style: { marginTop: 8, fontSize: 12, fontWeight: 600, color: T.ink, fontVariantNumeric: 'tabular-nums' } }, parts.join(' · '))];
        if (ol && ol.prompt) brief.push(clampText('tb2', localize('你：') + ol.prompt, 1, T.ink2, true)); // 前缀译、内容原样（用户/模型内容）；次级色：不与统计行抢
        if (ol && ol.response) brief.push(clampText('tb3', localize('答：') + ol.response, 2, T.ink2, true));
        kids.push(e('div', { key: 'tl-brief', style: { marginTop: 6 } }, brief));
      }
      if (preset === 'full' && recent.length) {
        kids.push(subhead(labeled('最近的事件', CAL.activity, 'q-recent'), 'h-recent'));
        var rAll = !!(expanded && expanded.recent), rMax = rAll ? recent.length : 6; // P2.3：折叠时最新 6 条，展开全列（折叠本身已限 64 条）
        for (i = recent.length - 1; i >= 0 && i >= recent.length - rMax; i--) { var row = recentRow(recent[i], 'rc' + i); if (row) kids.push(row); }
        if (recent.length > 6) kids.push(linkBtn('rc-more', rAll ? '收起' : '展开全部（' + recent.length + '）', rAll, CAL.activity, function () { onToggle('recent'); }));
      }
      return card('activity', kids);
    }

    /** 「已加载技能」卡：本会话 skill 调用按技能名计数（与干预台账同口径）。空 → null。 */
    function skillsCard(skills, expanded, onToggle) {
      // 按最近使用排序（折叠给的 lastAt）：早加载但最近又用的技能排前面——按数组倒序只是按首次加载的倒序（独立评审 2026-12-14 LOW）
      var list = Array.isArray(skills) ? skills.filter(function (s) { return s && typeof s.name === 'string'; }) : [];
      if (!list.length) return null;
      list = list.slice().sort(function (a, b) { return (Number(b.lastAt) || 0) - (Number(a.lastAt) || 0); });
      var total = 0, rows = [], i;
      for (i = 0; i < list.length; i++) total += Number(list[i].n) || 0;
      var sAll = !!(expanded && expanded.skills); // P2.3：折叠时最近使用的 8 个，展开全列（折叠本身已限 32 个）
      for (i = 0; i < list.length && (sAll || rows.length < 8); i++) {
        (function (s, k) {
          rows.push(e('div', { key: 'sk' + k, style: { display: 'flex', alignItems: 'baseline', gap: 8, padding: '3px 0', fontSize: 12 } }, [
            e('span', { 'data-raw': '1', style: { flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: MONO, color: T.ink }, 'data-tip': s.name }, s.name), // 技能名是用户内容
            e('span', { style: { flex: '0 0 auto', color: T.ink2, fontVariantNumeric: 'tabular-nums' } }, count(s.n) + ' 次'),
          ]));
        })(list[i], i);
      }
      if (list.length > 8) rows.push(linkBtn('sk-more', sAll ? '收起' : '展开全部（' + list.length + '）', sAll, CAL.skills, function () { onToggle('skills'); }));
      return card('skills', [cardHead(labeled('已加载技能', CAL.skills, 'q-skills'), total + ' 次', 'h-skills')].concat(rows));
    }

    /** 附加数据面（空闲态与活跃态共用）：上下文卡 / 计数卡 / 推理档位卡（full）。数据缺席即不出（不画空壳）。 */
    /** 上下文卡（实时官方投影优先，退回 omd 静态字符面）。P2.6：从 extraFaces 拆出，按预设单独排序。 */
    function contextFace(snap, preset, live) {
      var detail = snap.detail;
      if (!detail) return null;
      var model = liveContextModel(live);
      var cx = detail.context;
      return model || (cx && isFinite(cx.protocolChars)) ? contextCard(model, cx, preset) : null;
    }

    /** 计数卡（进程内全程计数；scope none 不出）。 */
    function countsFace(snap) {
      var counts = snap.detail && snap.detail.counts;
      if (!counts || !counts.scope || counts.scope === 'none') return null;
      var scopeTitle = CAL.counts, scopeLabel = '本会话计数';
      if (counts.scope !== 'session') {
        scopeTitle = CAL.counts + ' ' + CAL.scopeCwd;
        scopeLabel = '本工作区计数（' + count(counts.sessions) + ' 会话）';
      }
      var errs = Number(counts.toolErrors) || 0;
      // 瓦片口径只贴本量的规则（评审 2026-12-11 M1）：台账按宿主 tools/result 事件计数，不是路由判定数
      return card('counts', [
        cardHead(labeled(scopeLabel, scopeTitle, 'q-cnt'), null, 'h-counts'),
        kpiRow([
          { key: 't-tools', label: '工具调用', value: count(counts.toolCalls), note: '错 ' + count(counts.toolErrors), noteColor: errs > 0 ? T.dangerText : T.ink2, title: CAL.counts },
          { key: 't-sub', label: '子代理', value: count(counts.subagents), title: CAL.counts },
          { key: 't-skill', label: '技能加载', value: count(counts.skillLoads), title: CAL.counts },
        ], 'tiles-counts'),
      ]);
    }

    /** 推理档位卡（tierEffort；full 专属）。 */
    function effortFace(snap) {
      var eff = snap.detail && snap.detail.effort;
      if (!eff) return null;
      var effPairs = Object.keys(eff.map || {}).map(function (k) { return k + '=' + eff.map[k]; }).join(' · ');
      return card('effort', [
        cardHead('推理档位（tierEffort）', null, 'h-effort'),
        field('档位映射', effPairs || '未配置', { span: true }),
        field('最近下发', eff.last ? (eff.last.tier ? eff.last.tier + ' → ' : '') + eff.last.effort : '—', { span: true }),
      ]);
    }

    /** 旧顺序的便捷拼装：上下文 / 计数 / 推理档位（full）。 */
    function extraFaces(snap, preset, live) {
      var out = [];
      var c = contextFace(snap, preset, live); if (c) out.push(c);
      var n = countsFace(snap); if (n) out.push(n);
      var ef = preset === 'full' ? effortFace(snap) : null; if (ef) out.push(ef);
      return out;
    }
    // ---- 编队泳道（hud-cockpit P4，2026-12-17）：只在 team 模式活跃时出现 ----
    // 轨道 = team 技能的五段流水线；当前阶段取自模式状态 current_phase；「已交接」= detail.handoffs 里有该阶段（写过交接文档）；
    // 当前阶段之前的阶段即使没找到交接文档也按已交接着色（阶段只能顺序推进——以状态为准，交接文档是旁证）。
    var TEAM_STAGES = ['plan', 'prd', 'exec', 'verify', 'fix'];
    // 状态词要短：五等分格在 320 窄栏里只有 ~60px，英文再长就折成三行（放大图目检 2026-12-17）
    var LANE_STATE = { done: '已交接', now: '进行中', todo: '待开始' };
    function teamModeOf(detail) {
      var ms = (detail && detail.modes) || [];
      for (var i = 0; i < ms.length; i++) {
        var m = ms[i];
        if (m && m.mode === 'team' && m.state !== 'failed' && m.state !== 'cancelled') return m;
      }
      return null;
    }
    function laneStates(team, handoffs) {
      var cur = typeof team.current_phase === 'string' ? String(team.current_phase).replace(/^team-/, '') : '';
      var ci = TEAM_STAGES.indexOf(cur), done = {}, out = [], i, k;
      if (Array.isArray(handoffs)) for (i = 0; i < handoffs.length && i < 12; i++) if (typeof handoffs[i] === 'string') done[String(handoffs[i]).replace(/^team-/, '').slice(0, 40)] = true;
      for (k = 0; k < TEAM_STAGES.length; k++) out.push(done[TEAM_STAGES[k]] || (ci >= 0 && k < ci) ? 'done' : (k === ci ? 'now' : 'todo'));
      return out;
    }
    function lanesCard(detail) {
      var team = teamModeOf(detail);
      if (!team) return null;
      var states = laneStates(team, detail.handoffs), track = [], i;
      for (i = 0; i < TEAM_STAGES.length; i++) {
        var st = states[i];
        // 两行格（阶段名 / 状态），允许折行：单行「plan · Handed off」在 320 窄栏的五等分格里会互相重叠（放大图目检 2026-12-17；格子不裁切，尺子的溢出判据不响）
        track.push(e('div', { key: 's' + i, tabIndex: 0, 'aria-label': TEAM_STAGES[i] + '：' + LANE_STATE[st], 'data-tip': CAL.lanes,
          style: { flex: '1 1 0', minWidth: 0, textAlign: 'center', fontSize: 11, lineHeight: 1.35, padding: '4px 2px', borderRadius: 6, border: '1px solid ' + (st === 'now' ? T.accent : T.line), overflowWrap: 'anywhere' } }, [
          e('div', { key: 'n', style: { fontWeight: 600, color: st === 'now' ? T.accentText : T.ink } }, TEAM_STAGES[i]), // 当前阶段用 accentText（链接原值在 11px 小字上只有 4.23:1）
          e('div', { key: 'm', style: { fontSize: 10, color: T.ink2 } }, LANE_STATE[st]),
        ]));
      }
      var kids = [
        cardHead(labeled('编队泳道', CAL.lanes, 'q-l'), typeof team.iteration === 'number' ? team.iteration + ' 轮' : null, 'h-l'),
        e('div', { key: 'track', style: { display: 'flex', gap: 4 } }, track),
      ];
      var tm = detail && detail.teammates && Array.isArray(detail.teammates.items) ? detail.teammates.items.slice(0, 8) : [];
      for (i = 0; i < tm.length; i++) { // 每个队员一条泳道：运行中 / 已结束 + 存活时长
        var t = tm[i];
        kids.push(statusRow(t.running ? T.ok : T.ink2, t.name || t.id, t.running ? '运行中' : '已结束', fmtDuration(t.seconds * 1000), null, 'tm' + i));
      }
      if (!tm.length) kids.push(e('div', { key: 'none', style: { fontSize: 12, color: T.ink2 } }, '还没有派出队员'));
      return card('lanes', kids);
    }

    // ---- 设置卡（hud-cockpit P4）：预设切换 + 可选卡显示开关。只存浏览器本地（localStorage），不改服务端 Config ----
    var PREFS_KEY = 'omd-hud.prefs.v1';
    var PRESET_LABELS = { minimal: '精简', focused: '聚焦', full: '完整' };
    var HIDABLE = [['counts', '计数'], ['context', '上下文'], ['activity', '活动'], ['memory', '记忆']]; // 可从 focused/full 里收起的卡
    function hudStorage() { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (err) { return null; } }
    /** 读偏好：形状不对一律回默认（preset 必须是三档之一；hide 必须是对象）。 */
    function readPrefs(storage) {
      var p = null;
      try { var raw = storage && storage.getItem(PREFS_KEY); p = raw ? JSON.parse(raw) : null; } catch (err) { p = null; }
      return { preset: p && PRESETS.indexOf(p.preset) >= 0 ? p.preset : null, hide: p && p.hide && typeof p.hide === 'object' && !Array.isArray(p.hide) ? p.hide : {} };
    }
    function writePrefs(storage, prefs) {
      try { if (storage) storage.setItem(PREFS_KEY, JSON.stringify({ preset: prefs.preset || null, hide: prefs.hide || {} })); } catch (err) { /* 隐私模式 / 配额：写不进去时本次渲染仍生效 */ }
    }
    function settingsLink(open, set) { return linkBtn('set', open ? '收起设置' : '设置', open, '预设与卡片显示；只存在本浏览器，不改服务端配置', function () { set(!open); }); }
    function settingsCard(prefs, serverPreset, api) {
      var opts = [['', '服务端默认' + '（' + (PRESET_LABELS[serverPreset] || serverPreset || DEFAULT_PRESET) + '）']]; // 运行时整句走通用括号规则 + 整句词典
      for (var i = 0; i < PRESETS.length; i++) opts.push([PRESETS[i], PRESET_LABELS[PRESETS[i]]]);
      var seg = [];
      for (var j = 0; j < opts.length; j++) seg.push(e('button', { key: 'p' + j, type: 'button', className: 'omd-seg', 'aria-pressed': (prefs.preset || '') === opts[j][0] ? 'true' : 'false', onClick: api.preset(opts[j][0] || null) }, opts[j][1]));
      var toggles = [], hide = prefs.hide || {};
      for (var k = 0; k < HIDABLE.length; k++) toggles.push(e('label', { key: 'h' + k, className: 'omd-check' }, [
        e('input', { key: 'i', type: 'checkbox', checked: !hide[HIDABLE[k][0]], onChange: api.hide(HIDABLE[k][0]) }),
        HIDABLE[k][1],
      ]));
      return card('settings', [
        cardHead('设置', null, 'h-set'),
        e('div', { key: 'l1', style: { fontSize: 11, color: T.ink2, marginBottom: 4 } }, '预设'),
        e('div', { key: 'seg', style: { display: 'flex', flexWrap: 'wrap', gap: 4 } }, seg),
        e('div', { key: 'l2', style: { fontSize: 11, color: T.ink2, margin: '8px 0 4px' } }, '显示这些卡片'),
        e('div', { key: 'toggles', style: { display: 'flex', flexWrap: 'wrap', gap: '4px 12px' } }, toggles),
        e('button', { key: 'reset', type: 'button', className: 'omd-linkbtn', onClick: api.reset() }, '恢复默认'),
      ]);
    }
    function isIdle(snap) {
      var s = snap.summary || {};
      if (s.mode === 'idle') return true;
      var d = snap.detail;
      return !!(d && Array.isArray(d.modes) && d.modes.length === 0);
    }

    /** 面板根：浅灰画布 + 卡片流（12px 间距）。状态由状态卡里的色点 + 文字承载——
     *  2026-12-11 视觉重做去掉了贯穿全高的 3px 状态色轨（卡片体系下读作无语义的装饰；颜色本就不是唯一载体）。
     *  railColor 形参保留：调用点不改语义，颜色落在面板顶部一条不随内容滚动的 2px 线上（画在滚动容器之外——
     *  内阴影画在子元素之下，卡片一滚上来就把它盖住），活跃/空闲一眼可辨。 */
    /** ui（P2）：{ tip, ref, onOver, onOut, onBlur }——根节点挂事件委托，气泡画在滚动容器之外。 */
    function panel(children, tier, railColor, ui) {
      var color = railColor || (tier ? TIER_COLOR[tier] : IDLE_COLOR);
      var props = { className: PANEL_CLASS, role: 'status', style: { position: 'relative', display: 'flex', height: '100%', minHeight: 0, fontSize: 13, lineHeight: 1.45, color: T.ink, fontFamily: 'inherit', background: T.canvas } };
      if (tier) props['data-tier'] = tier;
      props.style.flexDirection = 'column';
      var tip = ui && ui.tip;
      if (ui) {
        props.ref = ui.ref;
        props.onMouseOver = ui.onOver; // React 合成事件冒泡：在根上委托，带 data-tip 的元素不必各自挂处理器
        props.onMouseOut = ui.onOut;
        props.onFocus = ui.onOver; // focus 在 React 里同样冒泡
        props.onBlur = ui.onBlur;
      }
      return localize(e('div', props, [
        e('div', { key: 'line', 'aria-hidden': 'true', style: { flex: '0 0 2px', height: 2, background: color } }),
        e('div', { key: 'body', style: { flex: '1 1 auto', minWidth: 0, padding: 14, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 12 } }, children),
        tip ? e('div', { key: 'tip', role: 'tooltip', className: 'omd-tip__pop', style: { left: tip.left, maxWidth: tip.maxWidth, ...(tip.below ? { top: tip.top } : { bottom: tip.bottom }) } }, tip.text) : null,
      ])); // 出口本地化：英文环境下整棵树的文案在此统一翻译
    }

    /** <pre> 卡（minimal 预设与 detail 缺席回退；与 MCP 卡同源的至多 8 行中文卡）。 */
    function preCard(text) {
      return e('pre', {
        key: 'card',
        style: {
          margin: 0, padding: 12, borderRadius: R.tile, fontSize: 12, lineHeight: 1.6,
          background: T.card, border: '1px solid ' + T.line2, boxShadow: SHADOW, color: T.ink,
          whiteSpace: 'pre-wrap', fontFamily: MONO,
        },
      }, String(text != null ? text : ''));
    }

    /** 会话工作区 cwd：座注入的标准 props（sessionId + useSessions，第一方 sidebar-files
     *  FilesBody 同款契约——session 作用域座的标准 props 面）。hook 调用数只依赖「useSessions
     *  是否函数」；缺席 sessionId 由 selector 返回 undefined → 走「未绑定」分支。 */
    function useSessionCwd(props) {
      var useSessions = props && props.useSessions;
      var sessionId = props && props.sessionId;
      if (typeof useSessions !== 'function') return undefined;
      return useSessions(function (sessions) {
        var s = sessionId && sessions && sessions.byId && sessions.byId[sessionId];
        return s && s.cwd ? s.cwd : undefined;
      });
    }

    /** HUD 面板体（sidebar.right.pane.tab 座组件）。 */
    function HudPanel(props) {
      var cwd = useSessionCwd(props);
      var sessionId = props && typeof props.sessionId === 'string' ? props.sessionId : null;
      var st = useHudSnapshot(cwd, sessionId);
      var live = useLiveContext(props); // H-B：宿主官方会话投影（座注入的标准 props.useProjection）
      var faces = useHostFaces(props); // P1：目标 / 任务 / 提问 / 子代理 / token / 模型
      var s4 = React.useState(null), selTurn = s4[0], setSelTurn = s4[1]; // 活动时间线选中的轮次（null = 最新一轮）；第 4 个 hook，顺序固定
      var s5 = React.useState(null), tipState = s5[0], setTipState = s5[1]; // P2：口径气泡 { text, left, top|bottom, maxWidth, below }；第 5 个 hook
      // 事件委托（P2）：带 data-tip 的元素悬停/聚焦时，在滚动容器之外画一个气泡——
      // 原生 title 延迟长且不能排版；画在滚动容器里又会被容器裁切（甚至撑出横向滚动）。
      var rootEl = null;
      function tipTarget(ev) {
        var n = ev && ev.target;
        while (n && n !== rootEl) { if (n.getAttribute && n.getAttribute('data-tip')) return n; n = n.parentNode; }
        return null;
      }
      function showTip(ev) {
        var el = tipTarget(ev);
        if (!el || !rootEl || typeof rootEl.getBoundingClientRect !== 'function') return;
        var text = el.getAttribute('data-tip');
        if (!text) return;
        var r = el.getBoundingClientRect(), rr = rootEl.getBoundingClientRect();
        var maxW = Math.max(120, Math.min(260, rr.width - 16)); // 夹在面板宽度内：窄栏也不横向溢出
        var left = Math.max(8, Math.min(r.left - rr.left, rr.width - maxW - 8));
        var relTop = r.top - rr.top;
        var below = relTop < rr.height * 0.6; // 目标在下半部 → 往上弹（下方空间不够）
        setTipState({ text: text, left: Math.round(left), maxWidth: Math.round(maxW), below: below, top: Math.round(r.bottom - rr.top + 6), bottom: Math.round(rr.height - relTop + 6) });
      }
      function hideTip(ev) {
        var el = tipTarget(ev);
        if (el && ev && ev.relatedTarget && typeof el.contains === 'function' && el.contains(ev.relatedTarget)) return; // 仍在同一目标内移动
        if (tipState) setTipState(null);
      }
      var ui = { tip: tipState, ref: function (el) { rootEl = el; }, onOver: showTip, onOut: hideTip, onBlur: function () { if (tipState) setTipState(null); } };
      var s6 = React.useState({}), expanded = s6[0], setExpanded = s6[1]; // P2.3：各清单的展开状态 { todos?, recent?, skills? }；第 6 个 hook
      function onToggle(id) { var next = {}; for (var k in expanded) if (Object.prototype.hasOwnProperty.call(expanded, k)) next[k] = expanded[k]; next[id] = !expanded[id]; setExpanded(next); }
      // 语言切换 → 重渲染（P2.5）：订阅宿主 LocaleRuntime 的变更；缺席时不订阅。第 7 个 hook。
      var s7 = React.useState(0), setLocRev = s7[1];
      React.useEffect(function () {
        if (!LOCALE_RT || typeof LOCALE_RT.subscribe !== 'function') return;
        return LOCALE_RT.subscribe(function () { try { setLocRev(LOCALE_RT.getLocale().revision); } catch (e) { /* 读不到版本号：忽略 */ } });
      }, []);
      // P4：面板本地偏好（预设覆盖 + 卡片显示）——第 8 个 hook；落盘 effect 第 9 个；设置卡展开态第 10 个（不持久化）。
      // 假 React（镜子/沙箱）不支持惰性初始化：直接传值。
      var s8 = React.useState(readPrefs(hudStorage())), prefs = s8[0], setPrefs = s8[1];
      React.useEffect(function () { writePrefs(hudStorage(), prefs); }, [prefs]);
      var s10 = React.useState(false), settingsOpen = s10[0], setSettings = s10[1];
      var settingsApi = {
        preset: function (v) { return function () { setPrefs({ preset: v, hide: prefs.hide }); }; },
        hide: function (k) { return function () { var h = {}; for (var x in prefs.hide) if (Object.prototype.hasOwnProperty.call(prefs.hide, x)) h[x] = prefs.hide[x]; h[k] = !h[k]; setPrefs({ preset: prefs.preset, hide: h }); }; },
        reset: function () { return function () { try { var st = hudStorage(); if (st) st.removeItem(PREFS_KEY); } catch (err) { /* 删不掉也无妨：下次写入会覆盖 */ } setPrefs({ preset: null, hide: {} }); }; },
      };
      // 会话切换 → 清单展开态与选中的轮次复位（旧会话的选择对新会话没有意义）
      React.useEffect(function () { setExpanded({}); setSelTurn(null); }, [cwd, sessionId]);
      var children = [];
      if (st.noCwd) {
        children.push(card('nc', [
          statusRow(TIER_COLOR.danger, '未绑定会话工作区', null, null, null, 'nc'),
          e('div', { key: 'ncb', style: { fontSize: 12, color: T.ink2, lineHeight: 1.6 } },
            'HUD 需要当前会话的项目目录才能取数（已拒绝回落到 dsh 启动目录）。请确认本面板挂在已打开工作区的会话页内。'),
        ]));
        return panel(children, null, undefined, ui);
      }
      if (st.err) {
        children.push(card('err', [
          statusRow(TIER_COLOR.danger, '数据面不可用', null, null, null, 'err'),
          e('div', { key: 'errb', style: { fontSize: 12, color: T.ink2, lineHeight: 1.6 } },
            String(st.err) + '（确认 dsh web 宿主已加载 omd 插件；或经 omd_hud_render 获取同款摘要）'),
        ]));
        return panel(children, null, undefined, ui);
      }
      if (!st.snap) {
        children.push(statusRow(IDLE_COLOR, 'omd 编排状态', '加载中', null, null, 'l'));
        // P2 骨架屏：形状对应即将到来的首卡与瓦片行，而不是一行干巴巴的「加载中」
        children.push(card('skel', [
          e('div', { key: 'skel-lines', style: { display: 'flex', flexDirection: 'column', gap: 10 } }, [skel('sk1', '40%', 14), skel('sk2', '100%', 12), skel('sk3', '72%', 12)]),
          e('div', { key: 'skel-tiles', style: { display: 'flex', gap: 8 } }, [skelTile('sk4'), skelTile('sk5'), skelTile('sk6')]),
        ])); // 骨架块之间留出与真实行距相当的间距——贴在一起会糊成一团（放大图评审 2026-12-14）
        return panel(children, null, undefined, ui);
      }
      var snap = st.snap;
      var preset = prefs.preset || (PRESETS.indexOf(snap.preset) >= 0 ? snap.preset : DEFAULT_PRESET); // P4：本浏览器选过的预设优先于服务端 Config
      var hide = prefs.hide || {};
      var detail = snap.detail;
      var todo = (snap.summary && snap.summary.todo) || {};
      var tier = resolveTier(detail);
      var mm = (detail && detail.modes && detail.modes[0]) || {};

      if (preset === 'minimal' || !detail) {
        // minimal 预设（<pre> 卡文本档）；detail 缺席回退同款（AC11）。空态时点/轨用 idle 色（与 focused 空态一致）
        var idleMin = isIdle(snap);
        children.push(statusRow(idleMin ? IDLE_COLOR : TIER_COLOR[tier], 'omd 编排状态', null, TIER_TEXT[tier], tierTextColor(tier), 'st'));
        children.push(preCard(snap.card));
        children.push(footnote(['正在监测 ', mono(snap.cwd || '未知'), ' · 最近取数 ', clock(snap.at)], 'fn'));
        children.push(settingsLink(settingsOpen, setSettings)); // 精简档也要能切回来
        if (settingsOpen) children.push(settingsCard(prefs, snap.preset, settingsApi));
        return panel(children, tier, idleMin ? IDLE_COLOR : undefined, ui);
      }

      // ---- 预设重排（hud-cockpit P2.6，2026-12-14）：按「六个问题」的顺序排卡；focused 只留回答前几问的卡 ----
      // focused：首卡（状态 / 待命）→ 需要你 → 目标与任务 → 主模式 → 上下文 → 活动时间线 → 计数 → 记忆 → 脚注
      //   （计数、上下文、记忆留在 focused：2026-12-11「空闲面板要有计数与上下文」与 0.9.0「focused = 状态 + 记忆」是既有决定，不回退）
      // full：另有 谁在干活、已加载技能、其他模式、工具调用、推理档位、代价、数据面——都是下钻类
      var idle = isIdle(snap);
      var full = preset === 'full';
      var sel = { selected: selTurn, setSelected: setSelTurn };
      function add(node) { if (node) children.push(node); }

      if (idle) children.push(sayCard(snap));
      else {
      children.push(card('status', [
        statusRow(TIER_COLOR[tier], mm.label != null ? mm.label : mm.mode, String(mm.mode != null ? mm.mode : ''), TIER_TEXT[tier], tierTextColor(tier), 'st'),
        typeof mm.prompt_echo === 'string' && mm.prompt_echo
          ? e('div', { key: 'task', 'data-raw': '1', style: { fontSize: 13, lineHeight: 1.5, marginTop: 4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', color: T.ink2 } }, mm.prompt_echo)
          : null,
      ]));
      }
      add(needsCard(faces && faces.userQuestions, detail.interventions)); // 需要你做什么：注意力优先，紧跟首卡
      add(questCard(faces && faces.goal, faces && faces.todos, expanded, onToggle)); // 走到哪了
      if (!idle) {
      var mainKids = [
        cardHead(labeled('主模式', '口径：模式状态读自 .omd/state（按 cwd + sessionId 派生）；「未更新」按服务端下发的 staleAfterMs 判定。', 'q-main'), null, 'h-p'),
        modeFields(mm, snap.at, 'f-p'),
      ];
      var sl = staleLine(mm, 'stale');
      if (sl) mainKids.push(sl);
      if (detail.prd && typeof detail.prd.total === 'number') mainKids.push(prdProgress(detail.prd));
      children.push(card('main', mainKids));
      var minors = (detail.modes || []).slice(1);
      if (minors.length && preset === 'full') {
        children.push(e('div', { key: 'h-m', style: { fontSize: 11, fontWeight: 600, letterSpacing: '0.02em', color: T.ink2, padding: '4px 2px 0' } }, '其他模式'));
        for (var i = 0; i < minors.length; i++) children.push(minorCard(minors[i], 'm' + i, snap.at));
      } else if (minors.length) {
        children.push(e('div', { key: 'more', style: { fontSize: 12, color: T.ink2, padding: '0 2px' } },
          '另有 ' + minors.length + ' 个模式：' + modeNames(minors).join('、')));
      }
      }
      add(lanesCard(detail)); // 编队泳道：仅 team 模式活跃时出现（P4）
      if (full) add(crewCard(faces && faces.subagent, faces && faces.subagentTiming, detail, preset)); // 谁在干活
      if (!hide.context) add(contextFace(snap, preset, live)); // 代价与负载：上下文
      if (!hide.activity) add(activityCard(faces && faces.omdActivity, faces && faces.turnOutline, preset, sel, expanded, onToggle)); // 刚才发生了什么
      if (full) add(skillsCard(faces && faces.omdActivity && faces.omdActivity.skills, expanded, onToggle)); // 带了什么
      if (!hide.counts) add(countsFace(snap));
      if (!hide.memory) add(memoryCard(todo, preset));
      if (full) {
        var toolCalls = snap.toolCalls;
        if (toolCalls && typeof toolCalls === 'object') {
          var byTier = toolCalls.byTier || {};
          var fb = toolCalls.fallbackCount != null ? toolCalls.fallbackCount : 0;
          var toolKids = [
            cardHead(labeled('工具调用', CAL.toolCalls, 'q-tc'), count(toolCalls.total) + ' 次', 'h-tools'),
            field('路由判定', count(toolCalls.total) + ' 次', { span: true }),
            field('fallback 异常', fb + ' 次', { span: true, color: fb > 0 ? T.dangerText : undefined }),
          ];
          var tb = tierBar(byTier); // tier 分布：文本 → 构成条 + 图例（无派发不画）
          if (tb) toolKids.push(tb);
          children.push(card('tools', toolKids));
        }
        add(effortFace(snap));
        add(costCard(faces && faces.tokenUsage, faces && faces.modelSelection));
        children.push(card('meta', [
          cardHead('数据面', null, 'h-meta'),
          field('cwd', snap.cwd || '-', { mono: true, span: true }),
          field('最近取数', clock(snap.at), { span: true }),
        ]));
      } else {
        // 空闲态脚注沿用 0.9.0 的「正在监测目录」（2026-10-26 审查 S3 钉住的文案）；活跃态报最近取数时间
        children.push(idle ? footnote(['正在监测目录：', mono(snap.cwd || '未知')], 'fn') : footnote(['最近取数 ', clock(snap.at), ' · ', mono(snap.cwd || '-')], 'fn'));
      }
      children.push(settingsLink(settingsOpen, setSettings));
      if (settingsOpen) children.push(settingsCard(prefs, snap.preset, settingsApi));
      return panel(children, tier, idle ? IDLE_COLOR : undefined, ui);
    }

    /** 面板作用域样式（P2 交互层）：交互态与动效只放这里——布局常量仍在内联样式里。
     *  纪律：只写具体的 transition 属性（禁 transition:all）；尊重 prefers-reduced-motion；颜色只引用宿主 token。
     *  导出给镜子（scripts/hud-preview.mjs 内联进预览页）；沙箱测试用源码文本钉关键规则。 */
    var HUD_CSS = ''
      + '.omd-hud ::selection{background:var(--dsw-alias-bg-document-selection,rgba(59,130,246,.35))}'
      + '.omd-hud *{scrollbar-width:thin;scrollbar-color:var(--dsw-alias-scrollbar-hover-l1,var(--dsw-alias-border-l2,rgba(127,127,127,.4))) transparent}'
      // 「?」口径标记
      + '.omd-hud .omd-tip{position:relative;display:inline-block;vertical-align:-2px;margin-left:5px;width:15px;height:15px;line-height:15px;text-align:center;font-size:11px;font-weight:700;border-radius:8px;border:1px solid color-mix(in srgb,var(--dsw-alias-label-primary) 30%,transparent);color:var(--dsw-alias-label-primary);cursor:help;flex:0 0 auto;align-self:center}' // 11px/主文字色：10px 次级色在这个尺度下看不出是问号（放大图评审 2026-12-14）
      + '.omd-hud .omd-tip:hover{border-color:var(--dsw-alias-label-primary);background:color-mix(in srgb,var(--dsw-alias-label-primary) 6%,transparent)}'
      // 口径气泡：画在滚动容器之外（根节点的事件委托定位），不会被卡片容器裁切
      + '.omd-hud .omd-tip__pop{position:absolute;z-index:5;padding:8px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:11px;font-weight:400;line-height:1.55;text-align:left;white-space:normal;box-shadow:0 6px 20px -6px rgba(0,0,0,.2);pointer-events:none}'
      // 焦点环（键盘可达：? 标记、瓦片、图例行、时间线柱都可聚焦）
      + '.omd-hud .omd-tip:focus-visible,.omd-hud [tabindex="0"]:focus-visible,.omd-hud button:focus-visible{outline:2px solid color-mix(in srgb,var(--dsw-alias-label-primary,rgb(15,17,21)) 55%,transparent);outline-offset:1px}' // 焦点指示用主文字色的半透明（选区色太弱——评审 2026-12-17）
      // 时间线柱的悬停底色
      + '.omd-hud .omd-col{transition:background-color .12s ease;border-radius:4px}'
      + '.omd-hud .omd-col:hover,.omd-hud .omd-col:focus-visible{background:color-mix(in srgb,var(--dsw-alias-label-primary) 6%,transparent)}'
      // 「展开全部 / 收起」：链接外观的按钮
      // 文字用的链接色与内联的 accentText 同配方（链接原值在 11px 小字上只有 4.23:1——hud-audit 量出）；测试钉住两处同式
      + '.omd-hud .omd-linkbtn{display:block;background:none;border:0;margin:2px 0 0;padding:3px 0;font:inherit;font-size:11px;line-height:1.5;color:color-mix(in srgb,var(--dsw-alias-link,rgb(65, 118, 230)) 80%,var(--dsw-alias-label-primary,rgb(15, 17, 21)));cursor:pointer;text-align:left;text-decoration:none}'
      + '.omd-hud .omd-linkbtn:hover{text-decoration:underline}'
      // 骨架屏
      + '.omd-hud .omd-skel{position:relative;overflow:hidden;border-radius:6px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent)}'
      + '.omd-hud .omd-skel::after{content:"";position:absolute;inset:0;transform:translateX(-100%);background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--dsw-alias-bg-layer-1) 70%,transparent),transparent);animation:omd-hud-shimmer 1.4s infinite}'
      + '@keyframes omd-hud-shimmer{to{transform:translateX(100%)}}'
      // 设置卡（P4）：分段按钮与复选框——只用宿主 token，无动效
      + '.omd-hud .omd-seg{font:inherit;font-size:11px;line-height:1.5;padding:2px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.4));background:transparent;color:var(--dsw-alias-label-primary,rgb(15,17,21));cursor:pointer}'
      + '.omd-hud .omd-seg[aria-pressed="true"]{border-color:var(--dsw-alias-label-primary,rgb(15,17,21));background:color-mix(in srgb,var(--dsw-alias-label-primary,rgb(15,17,21)) 10%,transparent);font-weight:600}'
      + '.omd-hud .omd-check{display:inline-flex;align-items:center;gap:4px;font-size:12px;color:var(--dsw-alias-label-primary,rgb(15,17,21))}'
      + '@media (prefers-reduced-motion:reduce){.omd-hud .omd-skel::after{animation:none}.omd-hud .omd-col{transition:none}}';

    function ensureStyle() {
      if (typeof document === 'undefined' || !document.getElementById || !document.head) return;
      var id = 'omd-hud-style';
      if (document.getElementById(id)) return;
      var s = document.createElement('style');
      s.id = id;
      s.textContent = HUD_CSS;
      document.head.appendChild(s);
    }

    /** 骨架瓦片（加载中）：与真瓦片同尺寸同底色，里面一块数值位置的骨架。 */
    function skelTile(key) {
      return e('div', { key: key, style: { flex: '1 1 0', minWidth: 0, background: T.tile, border: '1px solid ' + T.line2, borderRadius: R.tile, padding: '10px 12px' } }, [
        e('div', { key: key + 'in', style: { display: 'flex', flexDirection: 'column', gap: 8 } }, [skel(key + 'v', '56%', 16), skel(key + 'l', '72%', 10)]),
      ]);
    }

    /** 骨架块（加载中）：尺寸由调用方给，闪动由样式表负责。 */
    function skel(key, width, height) {
      return e('div', { key: key, className: 'omd-skel', 'aria-hidden': 'true', style: { width: width, height: height } });
    }

    /** client 插件本体：注册 tab 类型 + tab 体。服务缺席告警直通（不炸页面）。
     *  注册经 ctx.effect 托管（插件重放/HMR 时先注销再重注册）。 */
    function apply(ctx) {
      if (!ctx || !ctx.sidebarRightTabs || !ctx.slots) {
        (typeof console !== 'undefined' && console.warn || function () {})(
          'oh-my-dsh: sidebarRightTabs/slots 服务缺席，HUD 面板未注册（非 web 组合或服务未挂载）');
        return;
      }
      try { ensureStyle(); } catch (err) { /* 样式注入失败不影响面板 */ }
      // 宿主 locale 服务是可选依赖：不写进 inject（缺席时插件照常加载），经 ctx.get 取；取不到 → 中文
      try { LOCALE_RT = typeof ctx.get === 'function' ? ctx.get('locale') : null; } catch (err) { LOCALE_RT = null; }
      function registerAll() {
        var disposeTab = ctx.sidebarRightTabs.register({
          id: TAB_ID,
          kind: TAB_KIND,
          title: function () { return 'omd HUD'; },
          guide: [{
            order: 50,
            title: function () { return 'omd HUD'; },
            description: function () { return localize('omd 编排状态五要素摘要卡（mode/round/story/agents/todo）'); },
          }],
        });
        var disposeBody = ctx.slots.inject('sidebar.right.pane.tab', function () {
          // keyed 会话座按 key=tab 定义 id 派发（第一方契约：sidebar-files/documentpreview 同款 key:）
          return ctx.slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID, priority: 50 }, HudPanel);
        });
        return function () {
          try { typeof disposeBody === 'function' && disposeBody(); } catch (e) { /* 注销失败不阻断重放 */ }
          try { typeof disposeTab === 'function' && disposeTab(); } catch (e) { /* 同上 */ }
        };
      }
      if (typeof ctx.effect === 'function') ctx.effect(registerAll);
      else registerAll(); // 测试/降级环境：裸注册（无重放语义）
    }

    exports.apply = apply;
    exports.inject = ['slots', 'sidebarRightTabs'];
    exports.HUD_CSS = HUD_CSS; // 镜子内联进预览页；沙箱测试钉关键规则
    // P2.5 双语的测试/镜像接线面：bindLocale 绑定宿主 LocaleRuntime（或任何 { getLocale, subscribe }）；__i18n 暴露 t9 供覆盖面测试
    exports.bindLocale = function (rt) { LOCALE_RT = rt || null; T9_CACHE = {}; };
    exports.__i18n = { t9: t9, localize: localize, activeLocale: activeLocale, patterns: function () { return I18N.rules.concat(I18N.fragments).map(function (r) { return r[0].source; }); }, cacheSize: function () { return Object.keys(T9_CACHE).length; }, exact: I18N.exact };
    exports.HUD_ROUTE = HUD_ROUTE;
    // P4 的测试/镜像接线面：偏好读写、泳道状态；renderSettingsForMirror 把设置卡按真实面板外壳渲染（镜子量尺用）
    exports.__prefs = { readPrefs: readPrefs, writePrefs: writePrefs, PREFS_KEY: PREFS_KEY, laneStates: laneStates, teamModeOf: teamModeOf, HIDABLE: HIDABLE };
    exports.renderSettingsForMirror = function (serverPreset) { var noop = function () { return function () {}; }; return panel([settingsCard(readPrefs(null), serverPreset, { preset: noop, hide: noop, reset: noop })], 'ok', undefined, { ref: function () {} }); };
    exports.HudPanel = HudPanel; // 尾部哨兵钉在末 10 行内（syntax-gate）：新增导出请放在它之前
    return module.exports;
  }
});
