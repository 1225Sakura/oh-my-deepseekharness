/**
 * omd HUD client half —— dsh web 客户端插件（0.9.1 视觉重设计：继承 dsh 设计系统）。
 *
 * 形态：dsh client-modules 懒加载 CJS bundle（window.__ModuleLoader__.load 注册工厂，
 * 工厂执行只注册、不运行副作用；首次物化时才执行本体）。**手工维护，无构建步骤**——
 * 保持与工厂格式逐字对齐（参照第一方包 lib/client.js 产物形态）；改动时同步
 * tests/lib/client-bundle.test.js 的沙箱断言。
 *
 * 设计（Operate 面板，继承宿主 design-platform 的 --dsw-* token；亮/暗自动跟随）：
 * - 一条 3px 状态色轨（tier 色）+ 顶部状态行（8px 状态点 + 模式中文名 15/600 + 模式 id mono 次级
 *   + 右侧状态文字）——「什么在跑、健不健康」一眼可见；其余细节退到其后。
 * - 字段区紧凑两列（阶段/轮次 · 代理/故事 · 最近活动通栏），标签 12 次级色，值 13 主色
 *   tabular-nums；等宽字体只用于标识符/路径/数字，不用于中文。
 * - PRD 进度=真进度条（brand 轨道 + link/accent 填充）+ 文本；记忆一行三计数。
 * - 分区标题是正文内的小标题（12/500 主色，上方 1px 发丝分隔线、上间距>下间距），不是 eyebrow。
 * - 空态：状态行「待命」+ 上次活动 + 「在会话里说」触发词列表（hint 随 modeCatalog 下发，
 *   client 不内置目录文案）+ 监测目录脚注。
 * - 色板只用宿主语义 token：label-primary/secondary、border-l1/l2、bg-layer-2、link、
 *   state-success/warn/error/idle；无阴影、无重圆角（≤6px）。颜色不是唯一信息载体：tier 必带文字。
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
      ink2: 'var(--dsw-alias-label-secondary, rgb(97, 102, 107))',
      line: 'var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.04))',
      line2: 'var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.1))',
      fill: 'var(--dsw-alias-bg-layer-2, rgb(233, 236, 242))',
      accent: 'var(--dsw-alias-link, var(--dsw-alias-brand-primary, rgb(65, 118, 230)))',
      accentText: 'color-mix(in srgb, var(--dsw-alias-link, rgb(65, 118, 230)) 80%, var(--dsw-alias-label-primary, rgb(15, 17, 21)))',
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
          fetch(HUD_ROUTE + '?cwd=' + encodeURIComponent(cwd) + (sessionId ? '&session=' + encodeURIComponent(sessionId) : '') + '&_=' + Date.now(), { headers: { accept: 'application/json' } })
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

    // ---------- 原子 ----------

    /** 状态文字颜色：色相只留在点/轨上（亮色 warn 琥珀 2.1:1 不达 4.5:1）——ok 用次级色，warn/danger 用主色。 */
    function tierTextColor(tier) { return tier === 'ok' ? T.ink2 : T.ink; }

    /** 状态行：点 + 主标题 + 次级说明 + 右侧状态文字（tier≠ok 时着色）。 */
    function statusRow(color, title, sub, rightText, rightColor, key) {
      var kids = [e('span', { key: 'dot', style: { width: 8, height: 8, borderRadius: 8, background: color, flex: '0 0 8px', alignSelf: 'center' } })];
      if (title != null) kids.push(e('span', { key: 'title', style: { fontSize: 15, fontWeight: 600, letterSpacing: '-0.01em', lineHeight: 1.3 } }, String(title)));
      if (sub != null) kids.push(e('span', { key: 'sub', style: { fontSize: 12, color: T.ink2, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, sub));
      if (rightText != null) kids.push(e('span', { key: 'right', style: { marginLeft: 'auto', fontSize: 12, flex: '0 0 auto', color: rightColor || T.ink2 } }, rightText));
      return e('div', { key: key || 'status', style: { display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 10 } }, kids);
    }

    /** 正文内小标题：上方发丝分隔线，上间距 > 下间距（craft-floor 间距律）。 */
    function heading(text, key) {
      return e('div', { key: key, style: { marginTop: 14, paddingTop: 10, borderTop: '1px solid ' + T.line, fontSize: 12, fontWeight: 500, color: T.ink, marginBottom: 6 } }, text);
    }

    /** 标签/值单元：标签 12 次级色，值 13 主色 tabular-nums；mono 仅标识符/路径；span 通栏；mt 外边距。 */
    function field(label, value, opts) {
      var o = opts || {};
      var valStyle = { fontSize: 13, fontVariantNumeric: 'tabular-nums', textAlign: 'right', minWidth: 0, wordBreak: 'break-word' };
      if (o.mono) valStyle.fontFamily = MONO;
      if (o.color) valStyle.color = o.color;
      if (o.bold) valStyle.fontWeight = 600;
      // grid-column 只在 span 时写入——undefined 键在 React 省略，但会被某些序列化器写成命名网格线
      var cellStyle = { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, minHeight: 20 };
      if (o.span) cellStyle.gridColumn = '1 / -1';
      if (o.mt) cellStyle.marginTop = o.mt;
      return e('div', { key: o.key || label, style: cellStyle }, [
        e('span', { style: { fontSize: 12, color: T.ink2, flex: '0 0 auto' } }, label),
        e('span', { style: valStyle }, value == null ? '-' : String(value)),
      ]);
    }

    function grid(cells, key) {
      return e('div', { key: key, style: { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', columnGap: 16, rowGap: 4 } }, cells);
    }

    /** 脚注：11 次级色；路径/时间等 mono 段由调用方包好。 */
    function footnote(parts, key) {
      return e('div', { key: key, style: { marginTop: 12, fontSize: 11, color: T.ink2, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'baseline' } }, parts);
    }
    function mono(text) { return e('span', { style: { fontFamily: MONO } }, String(text)); }

    function memoryBrief(todo) {
      return '工作区 ' + count(todo.working) + ' 条 · 优先区 ' + count(todo.priority) + ' 条 · 手动区 ' + count(todo.manual) + ' 条';
    }

    /** PRD 进度：文本 + 真进度条（brand 轨道 / accent 填充）。 */
    function prdProgress(prd) {
      var total = Number(prd.total) || 0;
      var done = Number(prd.done) || 0;
      var pct = total > 0 ? Math.max(0, Math.min(100, Math.round((done / total) * 100))) : 0;
      return e('div', { key: 'prd', style: { marginTop: 10 } }, [
        e('div', { key: 'lbl', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, marginBottom: 5 } }, [
          e('span', { style: { fontSize: 12, color: T.ink2 } }, 'PRD 进度'),
          e('span', { style: { fontSize: 12, color: T.ink, fontVariantNumeric: 'tabular-nums' } },
            done + '/' + total + ' 通过' + (prd.current ? ' · 当前 ' + prd.current : '')),
        ]),
        e('div', { key: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': done,
          style: { height: 4, borderRadius: 2, background: T.line2, overflow: 'hidden' } },
          e('div', { key: 'fill', style: { height: '100%', width: pct + '%', background: T.accent, borderRadius: 2 } })),
      ]);
    }

    /** 主模式：任务句 + 紧凑两列字段 + stale 行（「未更新」为受锁文案）。 */
    function modeFields(mm, at, key) {
      var cells = [
        field('阶段', mm.current_phase != null ? String(mm.current_phase) : '-', { mono: true }),
        field('轮次', mm.iteration != null ? String(mm.iteration) : '未上报'),
        field('代理', Array.isArray(mm.active_agents) ? mm.active_agents.length + ' 个' : '未上报'),
        field('故事', mm.current_story != null ? String(mm.current_story) : '未上报', { mono: true }),
      ];
      if (at != null && mm.updatedAt != null) cells.push(field('最近活动', hbAge(at, mm.updatedAt) + '前', { span: true, key: 'la' }));
      return grid(cells, key || 'fields');
    }

    function staleLine(mm, key) {
      if (mm.stale !== true) return null;
      // 不写死「2 小时」——读 server 下发的真实阈值；旧 server 无 staleAfterMs 时不说时长。
      var th = typeof mm.staleAfterMs === 'number' && isFinite(mm.staleAfterMs)
        ? (mm.staleAfterMs >= 3600000 ? Math.round(mm.staleAfterMs / 3600000) + ' 小时' : Math.round(mm.staleAfterMs / 60000) + ' 分钟')
        : null;
      return e('div', { key: key || 'stale', style: { marginTop: 6, fontSize: 12, color: T.ink, lineHeight: 1.5 } },
        th != null
          ? '状态已超过阈值（' + th + '）未更新 · 上次 ' + clock(mm.updatedAt)
          : '状态超过阈值未更新 · 上次 ' + (mm.updatedAt != null ? clock(mm.updatedAt) : '-'));
    }

    function modeBrief(m) { return (m.label != null ? m.label : m.mode) + '（' + m.mode + '）'; }
    function modeNames(arr) { var out = []; for (var i = 0; i < arr.length; i++) out.push(modeBrief(arr[i])); return out; }

    /** 次要模式（full）：标题 modeBrief 13/500 + 字段两列；多张时卡片间 hairline 分隔。 */
    function minorCard(m, key, at, separated) {
      var mm = m || {};
      return e('div', { key: key, style: { padding: separated ? '8px 0 0' : '0', marginTop: separated ? 8 : 0, borderTop: separated ? '1px solid ' + T.line : undefined } }, [
        e('div', { style: { fontSize: 13, fontWeight: 500, marginBottom: 4 } }, modeBrief(mm)),
        modeFields(mm, at, 'f'),
        staleLine(mm, 's'),
      ]);
    }

    /** 空态：状态行「待命」+ 上次活动 + 「在会话里说」触发词列表（hint 下发，缺省回落 mode id）+ 脚注。 */
    function idleView(snap) {
      var kids = [];
      kids.push(statusRow(IDLE_COLOR, '待命', '当前没有运行中的 omd 模式', null, null, 'st'));
      var la = snap.lastActivity;
      if (la && la.updatedAt)
        kids.push(e('div', { key: 'la', style: { fontSize: 12, color: T.ink2, marginBottom: 4 } },
          '上次活动 ' + String(la.mode || '?') + ' · ' + hbAge(snap.at, la.updatedAt) + '前'));
      kids.push(heading('在会话里说', 'h-say'));
      var cat = Array.isArray(snap.modeCatalog) ? snap.modeCatalog : [];
      for (var i = 0; i < cat.length; i++) {
        var c = cat[i] || {};
        kids.push(e('div', { key: 'c' + i, style: { display: 'flex', alignItems: 'baseline', gap: 10, padding: '5px 0', borderBottom: i < cat.length - 1 ? '1px solid ' + T.line : undefined } }, [
          e('span', { style: { fontSize: 13, color: T.accentText } }, String(c.hint != null ? c.hint : c.mode)),
          e('span', { style: { marginLeft: 'auto', fontSize: 12, color: T.ink2, flex: '0 0 auto' } }, String(c.label != null ? c.label : c.mode)),
        ]));
      }
      return kids;
    }

    // ---------- 2026-12-11 H-A/H-B（维护者决策：照 dsh-context 的排版与设计改） ----------
    // 原则取自 dsh-context：每个数字可查口径（title 原生气泡）；统计用瓦片（标签 11/600 次级色、
    // 值 tabular-nums）；占比用构成条 + 图例；类别色只用宿主语义令牌。
    // H-B：上下文读宿主官方会话投影——座注入的标准 props.useProjection（宿主槽位契约：sidebar.right.pane.tab
    // 为 session 作用域，standardProps 含 useProjection），口径与算法逐条照第一方 ContextMeter。

    /** 三类构成色：与第一方 ContextMeter 弹出面板同一组宿主图表令牌（视觉同源）；兜底值只在主题未定义令牌时生效。 */
    var CHART = {
      system: 'var(--dsw-alias-chart-system, rgb(148, 163, 184))',
      tools: 'var(--dsw-alias-chart-tools, rgb(167, 139, 250))',
      messages: 'var(--dsw-alias-chart-messages, rgb(96, 165, 250))',
    };

    /** 口径说明：每个数字都能查到「怎么算的」。 */
    var CAL = {
      counts: '口径：进程内累计——自会话进入干预台账起计，宿主重启即归零；恢复的会话从恢复点起计。',
      scopeCwd: '工作区口径：该目录下全部已知会话的合计（面板未绑定会话，或当前会话尚未进入台账）。',
      toolCalls: '口径：路由判定次数——落盘点在模型校验与派发之前，含之后校验失败的派发；只统计 events.jsonl 尾部 64 KiB 窗口。',
      pressure: '口径：宿主官方会话投影 contextPressure——最近一次请求由提供商上报的用量，加上此后增减的启发式补价；与聊天输入框的环形计量器同源，是参考值，不是账单。',
      breakdown: '口径：宿主官方会话投影 contextBreakdown——系统提示、工具定义、消息三类各自的启发式估算（会低估中文与 JSON schema）；三类不求和、不代表总量，只看相对占比。',
      fixed: '口径：omd 注册期静态面——协议段与技能目录的字符数（不是 token）；逐请求的装配实测用 omd_context_audit。',
    };

    /** 「?」口径标记：title 原生气泡（零依赖、可聚焦）。 */
    function tip(text, key) {
      return e('span', {
        key: key || 'q', title: text, 'aria-label': '口径说明', tabIndex: 0,
        style: { display: 'inline-block', marginLeft: 4, width: 13, height: 13, lineHeight: '13px', textAlign: 'center', fontSize: 10, fontWeight: 700, borderRadius: 7, border: '1px solid ' + T.line2, color: T.ink2, cursor: 'help', verticalAlign: 'super', flex: '0 0 auto' },
      }, '?');
    }

    /** 统计瓦片：标签 11/600 次级色、值 14/600 tabular-nums、副注 11；title=口径；异常色只落在副注（负向量本身），值保持主文字色。 */
    function statTile(label, value, sub, title, key, subColor) {
      var vs = { fontSize: 14, fontWeight: 600, color: T.ink, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
      return e('div', { key: key, title: title, tabIndex: 0, style: { background: T.fill, border: '1px solid ' + T.line2, borderRadius: 6, padding: '6px 8px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2, flex: '1 1 72px' } }, [
        e('span', { style: { fontSize: 11, fontWeight: 600, color: T.ink2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, String(label)),
        e('span', { style: vs }, String(value)),
        sub ? e('span', { style: { fontSize: 11, color: subColor || T.ink2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, String(sub)) : null,
      ]);
    }

    /** 瓦片行：自适应换行。 */
    function tileRow(tiles, key) {
      return e('div', { key: key, style: { display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 } }, tiles);
    }

    /** 构成条：segments=[{pct,color,title,key}]；轨道 6px，段宽=百分比。 */
    function stackedBar(segments, key, ariaLabel) {
      return e('div', { key: key, role: 'img', 'aria-label': ariaLabel, style: { display: 'flex', height: 6, borderRadius: 3, background: T.line2, overflow: 'hidden', marginTop: 6 } },
        segments.filter(function (s) { return s.pct > 0; }).map(function (s) { // 舍入为 0% 的段不渲染（第一方同款）
          return e('div', { key: s.key, title: s.title, style: { width: s.pct + '%', minWidth: 2, background: s.color, borderRadius: 1, flex: 'none' } });
        }));
    }

    /** 图例：色块 + 标签 + 数字；每片带口径 title。 */
    function legend(items, key) {
      return e('div', { key: key, style: { display: 'flex', flexWrap: 'wrap', gap: '4px 14px', marginTop: 8 } },
        items.map(function (it) {
          return e('span', { key: it.key, title: it.title, tabIndex: 0, style: { display: 'inline-flex', alignItems: 'baseline', gap: 5, fontSize: 12, color: T.ink } }, [
            e('i', { 'aria-hidden': 'true', style: { width: 8, height: 8, borderRadius: 2, background: it.color, alignSelf: 'center', flex: '0 0 8px' } }),
            e('span', { style: { color: T.ink2 } }, it.label),
            e('span', { style: { fontVariantNumeric: 'tabular-nums' } }, it.value),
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

    /** tier 构成（full「工具调用」区）：四个 tier 按占比成条 + 图例；无派发 → null。色调=accent 的三档 + explicit 次级色。 */
    var TIER_SEG = [
      { key: 'low', color: 'color-mix(in srgb, ' + T.accent + ' 45%, transparent)' },
      { key: 'medium', color: 'color-mix(in srgb, ' + T.accent + ' 72%, transparent)' },
      { key: 'high', color: T.accent },
      { key: 'explicit', color: 'var(--dsw-alias-label-tertiary, rgb(173, 178, 184))' },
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
      return e('div', { key: 'tier-bar', style: { marginTop: 8 } }, [
        stackedBar(segs, 'tb', '档位构成'),
        legend(segs.map(function (s) { return { key: s.key, color: s.color, label: s.key, value: count(bt[s.key]), title: s.title }; }), 'tl'),
      ]);
    }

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
     * used = projectedTokens ?? pressureTokens；used 与 contextWindow 缺一即无占用率。
     * 一条条：总宽=占用率（占窗），内部按三类在「三类之和」里的占比切分——与第一方「一条按占用长度画、内部按构成切分」同形
 * （官方文档：三类是启发式估算、不求和、不代表总量）。窗口未知时只能是满宽构成条，并点明「相对占比，非占窗」。
     */
    function liveContextModel(live) {
      if (!live) return null;
      var p = live.pressure || {};
      var b = live.breakdown || {};
      var pos = function (v) { return v != null && isFinite(v) && Number(v) > 0 ? Number(v) : 0; };
      // 与第一方 contextOccupancy 同规则：projectedTokens ?? pressureTokens（null 视同缺席）；used 与 contextWindow 缺一即无占用率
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
        for (i = 0; i < segs.length; i++) {
          segs[i].share = (segs[i].tokens / sum);
          segs[i].title = segs[i].label + ' ≈ ' + fmtTokens(segs[i].tokens) + ' · ' + Math.round(segs[i].share * 100) + '% — ' + CAL.breakdown;
        }
      }
      var barSegs, note = null;
      if (pct != null) {
        barSegs = segs
          ? segs.map(function (s) { return { key: s.key, pct: pct2(s.share * pct), color: s.color, title: s.label + ' ≈ ' + fmtTokens(s.tokens) + ' · 占窗 ' + pct2(s.share * pct) + '% — ' + CAL.breakdown }; })
          : [{ key: 'used', pct: pct, color: T.accent, title: '已用 ' + pct + '% — ' + CAL.pressure }];
      } else {
        // 窗口未知：图例对象没有 pct，须另生成满宽构成段（否则条宽是 undefined%）
        barSegs = segs.map(function (s) { return { key: s.key, pct: pct2(s.share * 100), color: s.color, title: s.title }; });
        note = '相对占比，非占窗（窗口容量未上报）';
      }
      return {
        pct: pct, used: used, win: win, segs: segs, barSegs: barSegs, note: note,
        reading: pct != null
          ? pct + '%' + ' · ≈ ' + fmtTokens(used) + ' / ' + fmtTokens(win)
          : '占用未知',
        legend: segs ? segs.map(function (s) { return { key: s.key, color: s.color, label: s.label, value: '≈ ' + fmtTokens(s.tokens) + ' · ' + Math.round(s.share * 100) + '%', title: s.title }; }) : null,
      };
    }
    /** 标签 + 「?」口径标记。 */
    function labeled(text, calText, key) {
      return e('span', null, [text, tip(calText, key)]);
    }

    /**
     * 附加数据面（空闲态与活跃态共用）：上下文（实时官方投影优先，缺席退回 omd 静态字符面）/ 全程计数（瓦片）/ 推理档位（full）。
     * 数据缺席即不出（不画空壳）。
     */
    function extraFaces(snap, preset, live) {
      var out = [];
      var detail = snap.detail;
      if (!detail) return out;
      var model = liveContextModel(live);
      var cx = detail.context;
      var cxOk = !!(cx && isFinite(cx.protocolChars));
      // ---- 上下文：一条条（总宽=占窗，内部=三类构成）；无投影走下面的静态字符面 ----
      if (model) {
        var ctxLabel = model.win != null ? '上下文' : '构成';
        var ctxTip = model.win != null ? CAL.pressure : CAL.breakdown;
        var ctxRow = e('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 } }, [
          // full 的分区标题已带标签与口径标记，行内不重复（评审 LOW）
          e('span', { style: { fontSize: 12, color: T.ink2 } }, preset === 'full' ? null : labeled(ctxLabel, ctxTip, 'q-ctx')),
          e('span', { style: { fontSize: 13, color: T.ink, fontVariantNumeric: 'tabular-nums' } }, model.reading),
        ]);
        var ctxBar = stackedBar(model.barSegs, 'ctx-bar', model.win != null ? '窗口占用与构成' : '上下文构成（相对占比）');
        var ctxNote = model.note ? e('div', { key: 'note', style: { marginTop: 6, fontSize: 11, color: T.ink2 } }, model.note) : null;
        if (preset === 'full') {
          out.push(heading(labeled(ctxLabel, ctxTip, 'q-ctx'), 'h-context'));
          out.push(e('div', { key: 'ctx', style: { marginTop: 6 } }, [ctxRow, ctxBar, ctxNote]));
          if (model.legend) out.push(legend(model.legend, 'ctx-legend'));
        } else {
          out.push(e('div', { key: 'ctx', style: { marginTop: 10 } }, [ctxRow, ctxBar, ctxNote]));
        }
      }
      if (cxOk && !model) {
        // 静态字符面（无实时投影时的原行为）：full 分区 / focused 单行
        if (preset === 'full') {
          out.push(heading('上下文（固定负载）', 'h-context'));
          out.push(grid([
            field('协议段', count(cx.protocolChars) + ' 字符（已注入）', { span: true }),
            field('技能目录', count(cx.catalogChars) + ' 字符 · core ' + count(cx.core) + ' / ext ' + count(cx.extension) + '（共 ' + count(cx.skills) + '）', { span: true }),
          ], 'g-context'));
        } else {
          out.push(field('上下文', '协议段 ' + count(cx.protocolChars) + ' 字符 · 技能目录 ' + count(cx.catalogChars) + '（core ' + count(cx.core) + ' / ext ' + count(cx.extension) + '）', { span: true, key: 'ctx' }));
        }
      } else if (cxOk && model && preset === 'full') {
        // 有实时投影：omd 静态面降为明细（字符数不是 token，口径另注）
        out.push(e('div', { key: 'fixed', style: { marginTop: 10 } }, [
          e('div', { style: { fontSize: 12, color: T.ink2 } }, labeled('omd 固定负载', CAL.fixed, 'q-fixed')),
          e('div', { style: { fontSize: 12, color: T.ink, fontVariantNumeric: 'tabular-nums' } }, '协议段 ' + count(cx.protocolChars) + ' 字符 · 技能目录 ' + count(cx.catalogChars) + '（core ' + count(cx.core) + ' / ext ' + count(cx.extension) + '）'),
        ]));
      }
      // ---- 全程计数（两种预设都用瓦片）----
      var counts = detail.counts;
      var hasCounts = !!(counts && counts.scope && counts.scope !== 'none');
      if (hasCounts) {
        var scopeTitle = CAL.counts;
        var scopeLabel = '本会话计数';
        if (counts.scope !== 'session') {
          scopeTitle = CAL.counts + ' ' + CAL.scopeCwd;
          scopeLabel = '本工作区计数（' + count(counts.sessions) + ' 会话）';
        }
        var errs = Number(counts.toolErrors) || 0;
        if (preset === 'full') out.push(heading(labeled(scopeLabel, scopeTitle, 'q-cnt'), 'h-counts'));
        else out.push(e('div', { key: 'h-cnt', style: { marginTop: 12, fontSize: 12, fontWeight: 500, color: T.ink } }, labeled(scopeLabel, scopeTitle, 'q-cnt')));
        out.push(tileRow([
          // 口径只贴本量的规则：瓦片值是干预台账按宿主 tools/result 事件计的数，不是路由判定数（评审 M1）
          statTile('工具调用', count(counts.toolCalls), '错 ' + count(counts.toolErrors), CAL.counts, 't-tools', errs > 0 ? TIER_COLOR.danger : null),
          statTile('子代理', count(counts.subagents), '含已结束', CAL.counts, 't-sub'),
          statTile('技能加载', count(counts.skillLoads), 'skill 工具', CAL.counts, 't-skill'),
        ], 'tiles-counts'));
      }
      // ---- 推理档位（full）----
      if (preset !== 'full') return out;
      var eff = detail.effort;
      if (eff) {
        var effPairs = Object.keys(eff.map || {}).map(function (k) { return k + '=' + eff.map[k]; }).join(' · ');
        out.push(heading('推理档位（tierEffort）', 'h-effort'));
        out.push(grid([
          field('档位映射', effPairs || '未配置', { span: true }),
          field('最近下发', eff.last ? (eff.last.tier ? eff.last.tier + ' → ' : '') + eff.last.effort : '—', { span: true }),
        ], 'g-effort'));
      }
      return out;
    }
    function isIdle(snap) {
      var s = snap.summary || {};
      if (s.mode === 'idle') return true;
      var d = snap.detail;
      return !!(d && Array.isArray(d.modes) && d.modes.length === 0);
    }

    /** 面板根：状态色轨 + 正文。轨色：活跃=tier 色；空态=idle 色（「没在跑」不能读成「运行健康」）；
     *  tier 为空（加载/错误/未绑定）也用 idle 色。data-tier 仍按 tier 落（测试/样式钩子）。 */
    function panel(children, tier, railColor) {
      var color = railColor || (tier ? TIER_COLOR[tier] : IDLE_COLOR);
      var props = { className: PANEL_CLASS, role: 'status', style: { display: 'flex', height: '100%', minHeight: 0, fontSize: 13, lineHeight: 1.45, color: T.ink, fontFamily: 'inherit' } };
      if (tier) props['data-tier'] = tier;
      return e('div', props, [
        e('div', { key: 'rail', 'aria-hidden': 'true', style: { flex: '0 0 3px', background: color, borderRadius: 2 } }),
        e('div', { key: 'body', style: { flex: '1 1 auto', minWidth: 0, padding: '14px 16px 16px', overflow: 'auto' } }, children),
      ]);
    }

    /** <pre> 卡（minimal 预设与 detail 缺席回退；与 MCP 卡同源的至多 8 行中文卡）。 */
    function preCard(text) {
      return e('pre', {
        key: 'card',
        style: {
          margin: 0, padding: 12, borderRadius: 6, fontSize: 12, lineHeight: 1.6,
          background: T.fill, border: '1px solid ' + T.line2, color: T.ink,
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
      var children = [];
      if (st.noCwd) {
        children.push(statusRow(TIER_COLOR.danger, '未绑定会话工作区', null, null, null, 'nc'));
        children.push(e('div', { key: 'ncb', style: { fontSize: 12, color: T.ink2, lineHeight: 1.6 } },
          'HUD 需要当前会话的项目目录才能取数（已拒绝回落到 dsh 启动目录）。请确认本面板挂在已打开工作区的会话页内。'));
        return panel(children, null);
      }
      if (st.err) {
        children.push(statusRow(TIER_COLOR.danger, '数据面不可用', null, null, null, 'err'));
        children.push(e('div', { key: 'errb', style: { fontSize: 12, color: T.ink2, lineHeight: 1.6 } },
          String(st.err) + '（确认 dsh web 宿主已加载 omd 插件；或经 omd_hud_render 获取同款摘要）'));
        return panel(children, null);
      }
      if (!st.snap) {
        children.push(statusRow(IDLE_COLOR, 'omd 编排状态', '加载中', null, null, 'l'));
        return panel(children, null);
      }
      var snap = st.snap;
      var preset = PRESETS.indexOf(snap.preset) >= 0 ? snap.preset : DEFAULT_PRESET;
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
        return panel(children, tier, idleMin ? IDLE_COLOR : undefined);
      }

      if (isIdle(snap)) {
        children = children.concat(idleView(snap));
        children.push(field('记忆', memoryBrief(todo), { span: true, key: 'mem' }));
        children = children.concat(extraFaces(snap, preset, live)); // 空闲态也显示：全程计数 / 推理档位 / 上下文
        children.push(footnote(['正在监测目录：', mono(snap.cwd || '未知')], 'fn'));
        return panel(children, tier, IDLE_COLOR);
      }

      // 活跃态
      children.push(statusRow(TIER_COLOR[tier], mm.label != null ? mm.label : mm.mode, String(mm.mode != null ? mm.mode : ''), TIER_TEXT[tier], tierTextColor(tier), 'st'));
      if (typeof mm.prompt_echo === 'string' && mm.prompt_echo)
        children.push(e('div', { key: 'task', style: { fontSize: 13, lineHeight: 1.5, marginBottom: 4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, mm.prompt_echo));
      children.push(heading('主模式', 'h-p'));
      children.push(modeFields(mm, snap.at, 'f-p'));
      var sl = staleLine(mm, 'stale');
      if (sl) children.push(sl);
      if (detail.prd && typeof detail.prd.total === 'number') children.push(prdProgress(detail.prd));
      var minors = (detail.modes || []).slice(1);
      if (minors.length && preset === 'full') {
        children.push(heading('其他模式', 'h-m'));
        for (var i = 0; i < minors.length; i++) children.push(minorCard(minors[i], 'm' + i, snap.at, i > 0));
      } else if (minors.length) {
        children.push(e('div', { key: 'more', style: { marginTop: 10, fontSize: 12, color: T.ink2 } },
          '另有 ' + minors.length + ' 个模式：' + modeNames(minors).join('、')));
      }
      if (preset === 'full') {
        // 两列只给短核心字段（阶段/轮次/代理/故事）；full 预设的长标签行一律通栏——
        // 133px 单元格放不下「工作区（working）」+「0 条 · 7 天过期」（评审回归：竖排成单字碎片）
        children.push(heading('记忆（notepad 三区）', 'h-mem'));
        children.push(grid([
          field('工作区（working）', count(todo.working) + ' 条 · 7 天过期', { span: true }),
          field('优先区（priority）', count(todo.priority) + ' 条 · 永久保留', { span: true }),
          field('手动区（manual）', count(todo.manual) + ' 条 · 手动维护', { span: true }),
        ], 'g-mem'));
        var toolCalls = snap.toolCalls;
        if (toolCalls && typeof toolCalls === 'object') {
          var byTier = toolCalls.byTier || {};
          var fb = toolCalls.fallbackCount != null ? toolCalls.fallbackCount : 0;
          children.push(heading(labeled('工具调用', CAL.toolCalls, 'q-tc'), 'h-tools'));
          children.push(grid([
            field('路由判定', count(toolCalls.total) + ' 次', { span: true }),
            field('fallback 异常', fb + ' 次', { span: true, bold: fb > 0 }),
          ], 'g-tools'));
          var tb = tierBar(byTier); // tier 分布：文本 → 构成条 + 图例（无派发不画）
          if (tb) children.push(tb);
        }
        children = children.concat(extraFaces(snap, 'full', live));
        children.push(heading('数据面', 'h-meta'));
        children.push(grid([
          field('cwd', snap.cwd || '-', { mono: true, span: true }),
          field('最近取数', clock(snap.at), { span: true }),
        ], 'g-meta'));
      } else {
        children.push(field('记忆', memoryBrief(todo), { span: true, key: 'mem', mt: 10 }));
        children = children.concat(extraFaces(snap, 'focused', live));
        children.push(footnote(['最近取数 ', clock(snap.at), ' · ', mono(snap.cwd || '-')], 'fn'));
      }
      return panel(children, tier);
    }

    /** 一次性注入极小作用域样式（浏览器面：选区色/细滚动条/焦点环跟随宿主 token）；
     *  无 document（沙箱）跳过；按 id 幂等。 */
    function ensureStyle() {
      if (typeof document === 'undefined' || !document.getElementById || !document.head) return;
      var id = 'omd-hud-style';
      if (document.getElementById(id)) return;
      var s = document.createElement('style');
      s.id = id;
      s.textContent = '.' + PANEL_CLASS + ' ::selection{background:var(--dsw-alias-bg-document-selection,rgba(59,130,246,.35))}'
        + '.' + PANEL_CLASS + ' *{scrollbar-width:thin;scrollbar-color:var(--dsw-alias-scrollbar-hover-l1,var(--dsw-alias-border-l2,rgba(127,127,127,.4))) transparent}';
      document.head.appendChild(s);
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
      function registerAll() {
        var disposeTab = ctx.sidebarRightTabs.register({
          id: TAB_ID,
          kind: TAB_KIND,
          title: function () { return 'omd HUD'; },
          guide: [{
            order: 50,
            title: function () { return 'omd HUD'; },
            description: function () { return 'omd 编排状态五要素摘要卡（mode/round/story/agents/todo）'; },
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
    exports.HudPanel = HudPanel;
    exports.HUD_ROUTE = HUD_ROUTE;
    return module.exports;
  }
});
