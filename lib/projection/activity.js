// lib/projection/activity.js
// omdActivity 会话投影的纯折叠（hud-cockpit P3.1）：把宿主会话事件流折成「活动时间线」的状态。
//
// 契约（@deepseek-ai/dsh-session-projection lib/types/index.d.ts:62-112）：apply 必须同步、纯；不关心的事件必须原样返回
// 同一个 state 引用（Object.is 相同 → 零下游开销）；state 必须是纯 JSON（落盘缓存的前提）。
// 事件信封（dsh-session lib/types/types.d.ts:501-530）：{ type, seq, time: Unix 毫秒, data }。
// 各事件载荷的出处见 .omd/plans/hud-cockpit-data.md §2。
//
// 本模块零依赖、不碰宿主对象：schema 与投影定义分别住在 schema.js / definition.js，折叠可以单独做性质测试。
export const LIMITS = Object.freeze({ turns: 24, recent: 64, skills: 32, pending: 64 });

/** 调用种类（堆叠柱的五段）。omd 的工具没有「每工具档位」——档位只作用于委派，所以柱按种类着色，委派单独成旗标并带档位。 */
export const CALL_KINDS = Object.freeze(['files', 'shell', 'omd', 'web', 'other']);

const ABNORMAL_END = new Set(['aborted', 'blocked', 'error', 'max-tokens', 'interrupted']); // dsh-session types.d.ts:170-216
const FILE_TOOLS = new Set(['read', 'write', 'edit', 'glob', 'grep', 'read_image', 'file_mount_forget', 'present', 'sidebar_open', 'view', 'find', 'ls', 'notebook_edit']);
const SHELL_TOOLS = new Set(['pwsh', 'bash', 'run_code', 'job_output', 'job_kill', 'job_list']);

export function initialState() {
  return { v: 1, turns: [], recent: [], skills: [], pending: [], totals: { calls: 0, errors: 0, dispatches: 0 } };
}

export function classifyTool(name) {
  const n = typeof name === 'string' ? name : '';
  if (n === 'omd_delegate') return 'delegate';
  if (n === 'skill') return 'skill';
  if (n.startsWith('omd_')) return 'omd';
  if (FILE_TOOLS.has(n)) return 'files';
  if (SHELL_TOOLS.has(n) || /^(ssh_|remote_ssh_|sftp_|tunnel_|db_)/.test(n)) return 'shell';
  if (/^(web_|x_search$|read_page$|mcp__)/.test(n)) return 'web';
  return 'other';
}

function emptyCalls() { return { files: 0, shell: 0, omd: 0, web: 0, other: 0 }; }

function newTurn(turn, time) {
  return { turn, start: time, end: null, endKind: null, steps: 0, calls: emptyCalls(), errors: 0, dispatches: 0, compactions: 0, approvals: 0, retries: 0, skills: 0 };
}

function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
/** 字符串字段截到 120 字：事件落在模型校验之前，超长的 name/role/label 会原样进状态（状态要落盘、要下发客户端）——条数有界不等于字节有界。 */
export const STR_MAX = 120;
function str(v) { return typeof v === 'string' && v ? (v.length > STR_MAX ? v.slice(0, STR_MAX) : v) : null; }
function parseArgs(s) {
  if (typeof s !== 'string' || !s) return null;
  try { const v = JSON.parse(s); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; }
}

function pushBounded(arr, item, max) {
  const out = arr.length >= max ? arr.slice(arr.length - max + 1) : arr.slice();
  out.push(item);
  return out;
}

function lastTurn(state) {
  const t = state.turns;
  return t.length ? t[t.length - 1].turn : 0;
}

/** 找到或新建该轮的桶并替换；fn(bucket) 返回新桶（或原桶表示不变）。其余桶保持引用。 */
function withTurn(state, turn, time, fn) {
  const turns = state.turns;
  let idx = -1;
  for (let i = turns.length - 1; i >= 0; i--) if (turns[i].turn === turn) { idx = i; break; }
  let base = state;
  if (idx < 0) {
    const next = pushBounded(turns, newTurn(turn, time), LIMITS.turns);
    base = { ...state, turns: next };
    idx = next.length - 1;
  }
  const old = base.turns[idx];
  const bucket = fn(old, time); // time 必须透传给回调：轮次起止时间靠它
  if (bucket === old) return base;
  const turns2 = base.turns.slice();
  turns2[idx] = bucket;
  return { ...base, turns: turns2 };
}

/** recent 项统一成固定键集（schema 稳定、客户端不用判字段在不在）。 */
function note(state, item) {
  const full = { t: item.t, at: item.at ?? null, turn: item.turn ?? null, step: item.step ?? null, name: item.name ?? null, kind: item.kind ?? null, tier: item.tier ?? null, role: item.role ?? null, label: item.label ?? null, n: item.n ?? null };
  return { ...state, recent: pushBounded(state.recent, full, LIMITS.recent) };
}

function bumpTotals(state, key) {
  return { ...state, totals: { ...state.totals, [key]: state.totals[key] + 1 } };
}

function tallySkill(state, name, time) {
  const idx = state.skills.findIndex((s) => s.name === name);
  if (idx >= 0) {
    const skills = state.skills.slice();
    skills[idx] = { name, n: skills[idx].n + 1, lastAt: time };
    return { ...state, skills };
  }
  return { ...state, skills: pushBounded(state.skills, { name, n: 1, lastAt: time }, LIMITS.skills) };
}

function remember(state, callId, name) {
  return { ...state, pending: pushBounded(state.pending, [callId, name], LIMITS.pending) };
}

function onCall(state, d, time) {
  const name = str(d.name) || '?';
  const kind = classifyTool(name);
  const turn = num(d.turn);
  let s = withTurn(state, turn == null ? lastTurn(state) : turn, time, (b) => {
    if (kind === 'delegate') return { ...b, dispatches: b.dispatches + 1 };
    if (kind === 'skill') return { ...b, skills: b.skills + 1 };
    const calls = { ...b.calls };
    calls[kind] += 1;
    return { ...b, calls };
  });
  if (kind === 'delegate') {
    s = bumpTotals(s, 'dispatches');
    const a = parseArgs(d.arguments) || {};
    s = note(s, { t: 'dispatch', at: time, turn: turn == null ? lastTurn(s) : turn, step: num(d.step), role: str(a.role), tier: str(a.tier), label: str(a.name) });
  } else if (kind === 'skill') {
    s = bumpTotals(s, 'calls');
    const skill = str((parseArgs(d.arguments) || {}).name) || '?';
    s = tallySkill(s, skill, time);
    s = note(s, { t: 'skill', at: time, turn: turn == null ? lastTurn(s) : turn, step: num(d.step), name: skill });
  } else {
    s = bumpTotals(s, 'calls');
  }
  const cid = str(d.callId); // callId 同样截到 120 字：条数有界不等于字节有界（独立评审 2026-12-14 LOW）
  if (cid) s = remember(s, cid, name);
  return s;
}

function onResult(state, d, time) {
  const id = str(d.message && d.message.toolCallId);
  const failed = d.error != null || !!(d.message && d.message.isError === true); // 两处错误标识都算（types.d.ts:382-395；dsh-llm message.d.ts）
  let s = state;
  let name = null;
  if (id) {
    const i = s.pending.findIndex((p) => p[0] === id);
    if (i >= 0) {
      name = s.pending[i][1];
      const pending = s.pending.slice();
      pending.splice(i, 1);
      s = { ...s, pending };
    }
  }
  if (!failed) return s;
  const turn = num(d.turn);
  const bucketTurn = turn == null ? lastTurn(s) : turn;
  s = withTurn(s, bucketTurn, time, (b) => ({ ...b, errors: b.errors + 1 }));
  s = bumpTotals(s, 'errors');
  return note(s, { t: 'error', at: time, turn: bucketTurn, step: num(d.step), name });
}

/** 纯转移：上一个状态 + 一个已提交的会话事件 → 下一个状态。不是本单元关心的事件 → 返回同一个引用。 */
export function apply(state, event) {
  if (!state || !event || typeof event.type !== 'string' || !Array.isArray(state.turns)) return state;
  const d = event.data && typeof event.data === 'object' ? event.data : {};
  const time = num(event.time);
  switch (event.type) {
    case 'turn/start': {
      const turn = num(d.turn);
      if (turn == null) return state;
      return withTurn(state, turn, time, (b, ts) => (b.start == null ? { ...b, start: ts } : b));
    }
    case 'turn/end': {
      const turn = num(d.turn);
      if (turn == null) return state;
      const kind = str(d.reason && d.reason.kind) || 'completed';
      let s = withTurn(state, turn, time, (b, ts) => ({ ...b, end: ts, endKind: kind }));
      if (ABNORMAL_END.has(kind)) s = note(s, { t: 'end', at: time, turn, kind });
      return s;
    }
    case 'step/start': {
      const turn = num(d.turn);
      return turn == null ? state : withTurn(state, turn, time, (b) => ({ ...b, steps: b.steps + 1 }));
    }
    case 'tool/call':
      return onCall(state, d, time);
    case 'tool/result':
      return onResult(state, d, time);
    case 'compaction/start': {
      const turn = num(d.turn) == null ? lastTurn(state) : num(d.turn);
      let s = withTurn(state, turn, time, (b) => ({ ...b, compactions: b.compactions + 1 }));
      return note(s, { t: 'compaction', at: time, turn });
    }
    case 'approval/asked': {
      let s = withTurn(state, lastTurn(state), time, (b) => ({ ...b, approvals: b.approvals + 1 }));
      return note(s, { t: 'approval', at: time, turn: lastTurn(s), name: str(d.toolName) });
    }
    case 'llm/retry': {
      const turn = num(d.turn) == null ? lastTurn(state) : num(d.turn);
      let s = withTurn(state, turn, time, (b) => ({ ...b, retries: b.retries + 1 }));
      return note(s, { t: 'retry', at: time, turn, step: num(d.step), n: num(d.retry) });
    }
    case 'command/run':
      return note(state, { t: 'cmd', at: time, turn: lastTurn(state), name: str(d.name) });
    default:
      return state; // 不是本单元的事件：同一个引用（契约：Object.is 相同 → 零下游开销）
  }
}

const EMPTY_VIEW = Object.freeze({ turns: Object.freeze([]), recent: Object.freeze([]), skills: Object.freeze([]), totals: Object.freeze({ calls: 0, errors: 0, dispatches: 0 }) });

// 注册表只在状态引用变化时调 view，再用 Object.is 比较本单元上一次发布的视图来决定是否发布。
// 所以记忆化要按四个数组的引用来：只动了 pending（成功的 tool/result）时四个数组都没变，
// 必须返回上一个视图对象，否则会把同样的内容再发一次（独立评审 2026-12-14 LOW）。
let lastView = null;
export function view(state) {
  if (!state || !Array.isArray(state.turns)) return EMPTY_VIEW;
  const { turns, recent, skills, totals } = state;
  if (lastView && lastView.turns === turns && lastView.recent === recent && lastView.skills === skills && lastView.totals === totals) return lastView;
  lastView = { turns, recent, skills, totals };
  return lastView;
}
