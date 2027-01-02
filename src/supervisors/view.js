// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Supervisor panel, in VS Code's bottom panel, while Agent Tower keeps the supervisors.
 * It is about the conversation in front (the one the Work plan view shows), of any agent, or the
 * supervisor chosen in the Supervisor box at its top, which offers the others that can be one once there are any: a heading
 * "<title> manages N conversations" with the two switches, Select all and Clear, and Archive closed plan rows, which archives
 * the closed rows of the plans of the conversations on the list (src/plan-archive.js), then the other conversations that
 * are open (a window shows them or their agent goes on in the conversation host), the Claude Code ones a VS Code window
 * shows grouped by that window, the one that shows the conversation in front first, the others by agent; each group with
 * a box that ticks it whole and how many of it are ticked. A ticked row says what its plan has in progress and how many questions it
 * asks the user, and its role, Lead or Observer; the ticked conversations that are not open are counted, with a button
 * that unticks them. Each row says how long ago it was active, with an envelope when it has a reply the user has not
 * seen, an eye listing the other supervisors that manage it, two sheets of paper with a count where its changes overlap
 * another conversation's (src/supervisors/overlap-marks.js), and its title a link that opens it. It shows what the
 * supervisors service has (src/supervisors/service.js) and hands it what the user does. Everything it draws comes from
 * model(), which the tests read too.
 *
 * A conversation can be a supervisor when its source gives it the supervisor's tools (`supervises` in the core's list);
 * one that a supervisor manages cannot until every supervisor that manages it unticks it, and its panel shows the list
 * greyed out with who leads and observes it.
 */
const crypto = require('crypto');
const keys = require('./keys');
const leads = require('./leads');
const table = require('./table');
const titleMarks = require('../title-marks');
const processLines = require('../process-lines');
const path = require('path');
const fs = require('fs');
const notices = require('./notices');
const windowEntries = require('../../chat/src/shared/window-entries');
const noticeTime = require('../notice-time');
const longDialog = require('../long-dialog');
const { ownDomain } = require('../../chat/src/claude-workplan/pythons');
const processStop = require('./process-stop');
const engineRegistry = require('../engines/registry');
const logo = require('../../chat/src/host/logo');
const overlapMarks = require('./overlap-marks');
const overlapText = require('./overlap-text');
const graphCards = require('../../chat/media/graph-cards');

const VIEW = 'agentTower.supervisor';
const MAX_ROWS = 500;
/* The most conversations the core's unreadOf() answers for in one call (src/host.js ARCHIVE_MAX). */
const UNREAD_ASK = 50;
/* What the panel calls a conversation in front that has no title yet, inside a sentence and at the start of the heading. */
const UNTITLED = 'this new conversation';
const UNTITLED_HEAD = 'This new conversation';

/* How long ago a row's conversation was active: '' when its time is not known. */
function agoOf(ms, at) {
  if (!at) return '';
  const m = Math.floor(Math.max(0, ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
}

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plain = (t) => titleMarks.withoutMarks(String(t || '')).trim();
/* The placeholder title the Claude Code and OpenCode sources give an untitled conversation
   (chat/src/host/engine-source.js untitledOf, chat/src/host/agenttower-source.js toConversation). The panel's heading
   treats a conversation with this title as untitled and calls it "this new conversation". Codex's untitled one is
   '(untitled)' (engine-source.js UNTITLED), which counts as no title the same way. */
const PLACEHOLDER = 'New conversation';
const PLACEHOLDERS = new Set([PLACEHOLDER, '(untitled)']);
const titled = (t) => { const s = plain(t); return PLACEHOLDERS.has(s) ? '' : s; };
/* What a listed conversation `c` is called on its row and in the Supervisor box, as the session list calls it, the
   first of: its title, one the supervisors' table keeps for it, its placeholder title, and, for one with no message
   yet, New conversation (the session table's `empty`, src/supervisors/window.js). '' when none applies, and each place
   then falls back to an id of its own. */
const listedName = (svc, c) => titled(c.title) || titled(svc.titleOf(c.key))
  || (PLACEHOLDERS.has(plain(c.title)) ? plain(c.title) : '') || (c.empty === true ? PLACEHOLDER : '');
const DOT = { working: 'working', background: 'background', waiting: 'waiting' };
const DOT_TEXT = { working: 'working', background: 'turn ended; background work still running', waiting: 'waiting for you' };
/* What a managed conversation is doing. */
const STATE = { working: 'working', background: 'running background work', waiting: 'waiting for you' };
const stateOf = (c) => STATE[c.activity] || (c.unseen ? 'finished, not read yet' : 'idle');
const ENVELOPE_TEXT = 'Reply not read yet';
/* A process's start, as the session list's hover writes it. */
const stampOf = (ms) => { const d = new Date(ms), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };

/* The hover words of the panel's controls. */
const quoted = (name, id) => (name && name !== id ? `"${name}"` : id);
const LEAD_WHY = 'This supervisor leads it: only the lead acts on a conversation, and the other supervisors that manage it observe it';
/* Archive closed plan rows: what it does, and why it is greyed out (src/plan-archive.js). */
const ARCHIVE_WHY = 'Moves the closed rows of the plans of the conversations on this list, open or not, into the archive beside each '
  + 'plan now, rather than a day after they closed. The Work plan view still lists them.';
const ARCHIVE_NONE = 'No conversation is on this list, so there is no plan to archive closed rows of';
/* Why Select all and Clear are greyed out when they would change nothing. */
const SELECT_NONE = 'Every conversation listed below is ticked already or is a supervisor';
const CLEAR_NONE = 'No conversation is on this list, so there is nothing to untick';
/* What the name of a window's group is. */
const WINDOW_KIND = 'VS Code window, Claude Code only';
function observerWhy(r) {
  const lead = r.lead ? quoted(r.lead.name, r.lead.key) : '';
  if (r.pending && r.pending.mine) return `Being handed over to this supervisor; it leads it once ${lead || 'the lead'} has sent its hand-over note`;
  if (r.pending) return `Led by ${lead}, which is handing it over to ${quoted(r.pending.name, r.pending.to)}; this supervisor only observes it`;
  return lead ? `Led by ${lead}; this supervisor only observes it and does not act on it` : 'No supervisor leads it now; this supervisor only observes it';
}
function takeWhy(r) {
  if (r.pending) return r.pending.mine ? observerWhy(r) : `It is being handed over to ${quoted(r.pending.name, r.pending.to)}`;
  return r.lead ? `Makes this supervisor its lead once you confirm; ${quoted(r.lead.name, r.lead.key)} then observes it` : 'Makes this supervisor its lead once you confirm';
}
const STALE_WHY = 'Reload the window first: it runs an earlier build of Agent Tower than the one that wrote the supervisors\' list, so a change made here would not be saved';
const MANAGED_WHY = 'Another supervisor manages this conversation, so it cannot be a supervisor until it leaves that supervisor\'s list';
const SUPERVISOR_WHY = 'This conversation is a supervisor, and a supervisor is not managed by another';
/* What makes a conversation on a list active (src/supervisors/service.js isActive), for the hovers of the heading's
   count and of a list that has the most active ones it can have. */
const ACTIVE_WHAT = 'open, at work, waiting for you, asking you a question in its plan, running background work it started, put on the list '
  + 'in the last hour, or active in the last hour';
const FULL_WHY = `Active: ${ACTIVE_WHAT}. A conversation that is none of these doesn't count toward the limit, whichever agent it is.`;
const ALL_WHY = 'Ticks every conversation listed and every one opened later. Supervisors are never ticked.';
const NEW_WHY = 'Ticks every conversation that starts from now on, except supervisors. Conversations open now keep their ticks.';
/* Why a box is greyed out while All, including new ones is on. */
const ALL_ON_WHY = 'All, including new ones is on, so every conversation that is not a supervisor is ticked. Turn it off to tick them one by one.';
/* An eye at the row's text size, in the colour of the text around it (.eyes sets a fainter one). */
const EYE = '<svg viewBox="0 0 16 16" width="1.1em" height="1.1em" aria-hidden="true"><path fill="none" stroke="currentColor" '
  + 'stroke-width="1.3" d="M1.5 8C3.2 5 5.4 3.5 8 3.5S12.8 5 14.5 8C12.8 11 10.6 12.5 8 12.5S3.2 11 1.5 8Z"/>'
  + '<circle cx="8" cy="8" r="2.2" fill="currentColor"/></svg>';
/* The bell of a reply not read yet, drawn as the session list draws it (src/page/session-list-page.js) rather than as
   the emoji, which a machine without a colour emoji font shows as a box; it takes the colour of the row's text. */
const ENVELOPE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 11.5V7a4 4 0 0 1 8 0v4.5l1.5 1h-11z"/>'
  + '<path d="M6.5 12.5a1.5 1.5 0 0 0 3 0"/><path d="M8 1.5V3"/></svg>';
/* The agent whose letter icon a conversation's key names (chat/src/host/logo.js TAB_BLOCKS): the engine of the key's
   source (src/engines/registry.js), '' for a source of none. */
function engineOfKey(key) {
  const p = keys.parse(key);
  return p ? engineRegistry.engineOfSource(p.sourceId) : '';
}
/* A supervisor's gold icon (chat/src/host/logo.js), the one its chat tab has while no dot is on it, drawn in the page:
   filled while its program `runs` (stewardStopped), framed once it does not (stewardClosed); the panel loads no image.
   Each agent's is read once; '' for a key of an agent with none. */
const stewardDrawings = new Map();
function stewardIcon(key, runs = true) {
  const engine = engineOfKey(key);
  if (!engine) return '';
  const kept = `${engine}\n${runs ? 'runs' : 'stopped'}`;
  if (!stewardDrawings.has(kept)) {
    let drawn = null;
    try { drawn = logo.tabDrawings(path.join(__dirname, '..', '..', 'chat'), engine); } catch (_) { drawn = null; }
    const icon = drawn && drawn[logo.stewardOf(runs ? 'stopped' : 'closed')];
    /* Where both themes draw it alike it is put in the page once; otherwise once for each, with a class that shows only
       the theme's. */
    stewardDrawings.set(kept, !icon ? '' : icon.light === icon.dark ? icon.dark
      : `<span class="lt">${icon.light}</span><span class="dk">${icon.dark}</span>`);
  }
  const svg = stewardDrawings.get(kept);
  return svg ? `<span class="steward" role="img" aria-label="supervisor">${svg}</span>` : '';
}
/* Whether a conversation's program runs, as its supervisor icon shows it: open in a window or run by the conversation
   host, and not one whose page is open with its program stopped (`programStopped`, window.js); one not listed counts as
   running. */
const runsOf = (c) => !c || (c.open !== false && c.programStopped !== true);
const eyesText = (n) => `Also managed by ${n} other supervisor${n === 1 ? '' : 's'}`;
/* Two sheets of paper, one over the other, at the eye's size and in its colour: the changes of the row's conversation
   overlap another's. */
const SHEETS = '<svg viewBox="0 0 16 16" width="1.1em" height="1.1em" aria-hidden="true"><path fill="none" stroke="currentColor" '
  + 'stroke-width="1.3" stroke-linejoin="round" d="M6 2.5h4.8l2.7 2.7v6.3H6Z"/><path fill="none" stroke="currentColor" stroke-width="1.3" '
  + 'stroke-linejoin="round" d="M3.8 5v8.5h6.7"/></svg>';

/* A window's name without the " [SSH: host]" VS Code adds for a remote one, else its first folder's name. */
const windowLabel = (w) => String((w && w.name) || '').replace(/\s*\[[^\]]*\]\s*$/, '')
  || (w && Array.isArray(w.folders) && w.folders[0] ? path.basename(String(w.folders[0])) : 'Window with no folder');

/* The agent a conversation's key names, for the panel's words. */
const agentOf = (k, c) => (c && c.label) || (keys.isClaude(k) ? 'Claude Code' : keys.labelOf(k));

/*
 * What Supervisor at the top of the panel offers: the open conversations that can
 * supervise (opts.isOpen, `supervises`) and every supervisor in the table, less a conversation another supervisor
 * manages, since it cannot be one. Supervisors first, then by when each was last active, at most MAX_SUBJECTS.
 * [{ key, name, agent, at }].
 */
const MAX_SUBJECTS = 50;
function subjectsOf(svc, list, t, isOpen) {
  const out = [], seen = new Set();
  for (const c of list) {
    if (seen.has(c.key) || !(t[c.key] || (c.supervises === true && isOpen(c)))) continue;
    seen.add(c.key);
    out.push({ key: c.key, name: listedName(svc, c) || c.key, agent: agentOf(c.key, c), at: Number(c.lastActiveAt) || 0 });
  }
  for (const k of Object.keys(t)) if (!seen.has(k) && keys.parse(k)) out.push({ key: k, name: titled(svc.titleOf(k)) || k, agent: agentOf(k, null), at: 0 });
  return out.filter((o) => t[o.key] || !table.stewardsOf(t, o.key).length)
    .sort((a, b) => (!!t[b.key] - !!t[a.key]) || (b.at - a.at) || (a.key < b.key ? -1 : 1)).slice(0, MAX_SUBJECTS);
}

/*
 * What the panel shows for the conversation `front` ({ sourceId, sessionId } or null), from the service `svc`:
 *   { front: { key, title, agent, manageable } | null, why: '' | 'none' | 'cannot' | 'managed', ledBy: { lead, observers } | null,
 *     choose: { subject, list } | null, all, newer, count, active, closed, observed, full, stale, groups: [{ key, name, rows: [row] }] }
 * The panel is about the supervisor chosen under Supervisor at its top (opts.subject, a key) while that one is still
 * offered there (subjectsOf), otherwise about the conversation in front. `choose` is what that box offers and which of
 * it is chosen ('' for "The conversation in front"); null, and no box, while nothing but the conversation in front
 * could be chosen and nothing is.
 * `active` counts the active conversations on the list (svc.activeOf), null from a service without it; the heading
 * shows it only while some on the list are not active, so that a list of active ones keeps its heading as short as
 * before. `full` is set while the list takes no more conversations (svc.fullFor).
 * Only the conversations open are listed (opts.isOpen, a window shows it or its agent
 * goes on in the conversation host), and the ticked ones that are not are counted (`closed`). The rows go in groups: the
 * Claude Code conversations a VS Code window shows by that window (opts.windows, the window entries beside the table),
 * the one that shows the conversation in front first, then the others by agent; in each group the ticked ones first,
 * then the last active. For a conversation another supervisor manages (`why` 'managed') the list is drawn with every
 * control greyed out, and `ledBy` names its lead and observers.
 * A row: { key, title, dot, ticked, role, lead: { key, name } | null, pending: { to, name, mine } | null, supervisor,
 * unseen, state, doing, questions, at, ago, eyes: [{ key, name, lead }], overlaps: [{ key, name, kind, files, n, both,
 * root, branch }], processes, processesText, old, stoppable }; `doing` and `questions` are what a ticked one's plan has
 * in progress and asks the user (opts.planOf), `at` when it was last active, `overlaps` the conversations whose changes
 * overlap its own now (opts.overlaps, overlap-marks.js read(), whatever row is ticked), `old` the process Stop the old
 * process stops and `stoppable` whether this window can stop it now (opts.canStop(sourceId), or true for every row).
 * `lang` is the language of the overlap mark's words (opts.lang, overlap-text.js).
 */
function model(svc, front, opts = {}) {
  const out = { front: null, why: 'none', ledBy: null, choose: null, all: false, newer: false, count: 0, active: null, closed: 0, observed: 0, full: false, stale: false, groups: [],
    lang: opts.lang === 'zh-cn' || opts.lang === 'zh-tw' ? opts.lang : 'en' };
  if (!svc) return out;
  const canStop = (sourceId) => { try { return typeof opts.canStop === 'function' ? opts.canStop(sourceId) === true : opts.canStop === true; } catch (_) { return false; } };
  const list = svc.sessions();
  const st = svc.state(), t = st.table;
  /* Listed: as the session table's `onPanel` says (window.js), else, for a table without it, `open`. */
  const isOpen = typeof opts.isOpen === 'function' ? opts.isOpen : (c) => (typeof c.onPanel === 'boolean' ? c.onPanel : c.open === true);
  const subjects = subjectsOf(svc, list, t, isOpen);
  const asked = typeof opts.subject === 'string' ? keys.managedId(opts.subject) : '';
  const chosen = asked && subjects.some((c) => c.key === asked) ? asked : '';
  const given = front && front.sourceId && front.sessionId ? keys.keyOf(front.sourceId, front.sessionId) : '';
  if (asked || subjects.some((c) => c.key !== given)) out.choose = { subject: chosen, list: subjects };
  const key = chosen || given;
  if (!key) return out;
  const me = list.find((c) => c.key === key);
  out.front = { key, title: titled((me && me.title) || svc.titleOf(key)), agent: agentOf(key, me), manageable: keys.isClaude(key) || keys.allowed(key), runs: runsOf(me) };
  const mine = t[key];
  const nameOf = (k) => plain(svc.titleOf(k)) || k;
  const managers = table.stewardsOf(t, key);
  try { out.stale = !!svc.dir && table.newer(svc.dir) > 0; } catch (_) { out.stale = false; }
  if (!mine && managers.length) {
    out.why = 'managed';
    const lead = leads.leadNow(t, st.leads, key, managers);
    out.ledBy = { lead: lead ? { key: lead, name: nameOf(lead) } : null, observers: managers.filter((s) => s !== lead).map((s) => ({ key: s, name: nameOf(s) })) };
  } else if (!mine && !(me && me.supervises)) { out.why = 'cannot'; return out; } else out.why = '';
  out.all = !!(mine && mine.all);
  out.newer = !!(mine && mine.newSince);
  out.count = mine ? mine.manages.length : 0;
  const open = new Set(list.filter((c) => isOpen(c)).map((c) => c.key));
  out.closed = mine ? mine.manages.filter((k) => !open.has(k)).length : 0;
  out.observed = mine ? mine.manages.filter((k) => leads.roleOf(t, st.leads, key, k) === 'observer').length : 0;
  out.active = mine && typeof svc.activeOf === 'function' ? svc.activeOf(key).length : null;
  out.full = !!mine && typeof svc.fullFor === 'function' && !!svc.fullFor(key);
  const nowMs = typeof svc.now === 'function' ? svc.now() : Date.now();
  const activeAt = (c) => Number(c.lastActiveAt) || 0;
  const planOf = typeof opts.planOf === 'function' ? opts.planOf : () => null;
  const overlapsNow = opts.overlaps && typeof opts.overlaps === 'object' ? opts.overlaps : {};
  /* The other conversation of a mark, named as a row names it, else by the title the marks' file has. */
  const overlapsOf = (k) => (Array.isArray(overlapsNow[k]) ? overlapsNow[k] : []).filter((m) => m && typeof m.key === 'string' && Array.isArray(m.files))
    .map((m) => ({ key: m.key, name: titled(svc.titleOf(m.key)) || titled(m.title), kind: m.kind === 'tree' ? 'tree' : 'branch', files: m.files.slice(),
      n: Number(m.n) || m.files.length, both: m.both !== false, root: String(m.root || ''), branch: String(m.branch || '') }));
  const rows = [];
  /* Past MAX_ROWS, the ticked ones and then the last active are drawn, as each group orders them; a ticked one left out
     counts with those not open. */
  const candidates = list.filter((x) => x.key !== key && open.has(x.key));
  const drawn = candidates.length <= MAX_ROWS ? candidates : candidates.slice().sort((a, b) => (!!mine && table.manages(t, key, b.key)) - (!!mine && table.manages(t, key, a.key))
    || activeAt(b) - activeAt(a) || (a.key < b.key ? -1 : 1)).slice(0, MAX_ROWS);
  if (mine && drawn.length < candidates.length) {
    const kept = new Set(drawn.map((x) => x.key));
    out.closed += mine.manages.filter((k) => open.has(k) && k !== key && !kept.has(k)).length;
  }
  /* The keys of those the session list shows unread (opts.unreadOf), so that the envelope here is the one on its rows:
     a conversation the user marked unread, or one whose reply nobody has seen, wherever it was shown. */
  let listed = null;
  try { listed = typeof opts.unreadOf === 'function' ? opts.unreadOf(drawn) : null; } catch (_) { listed = null; }
  for (const x of drawn) {
    const c = listed && listed.has(x.key) ? Object.assign({}, x, { unseen: true }) : x;
    const ticked = !!mine && table.manages(t, key, c.key);
    const role = ticked ? leads.roleOf(t, st.leads, key, c.key) || (out.all ? (leads.leadNow(t, st.leads, c.key, table.stewardsOf(t, c.key)) === key ? 'lead' : 'observer') : '') : '';
    const lead = leads.leadNow(t, st.leads, c.key, table.stewardsOf(t, c.key));
    const e = st.leads[c.key];
    const pending = e && e.pending && e.pending.to ? { to: e.pending.to, name: nameOf(e.pending.to), mine: e.pending.to === key } : null;
    const label = c.label || keys.labelOf(c.key) || c.sourceId;
    const procs = processLines.processLines(label, c.procs, stampOf);
    const plan = ticked ? planOf(c.plan) : null;
    const old = procs.length ? processStop.oldOne(c.procs, opts.windows, c.key) : null;
    /* Named as the Supervisor box names it (listedName), falling back to its session id. */
    rows.push({ key: c.key, title: listedName(svc, c) || c.sessionId, label, dot: DOT[c.activity] || '', ticked, role, supervisor: !!t[c.key], runs: runsOf(c),
      lead: lead && lead !== key ? { key: lead, name: nameOf(lead) } : null, pending,
      eyes: table.stewardsOf(t, c.key).filter((s) => s !== key).map((s) => ({ key: s, name: nameOf(s), lead: s === lead })), overlaps: overlapsOf(c.key),
      at: activeAt(c), ago: agoOf(nowMs - activeAt(c), activeAt(c)), unseen: c.unseen === true, state: ticked ? stateOf(c) : '',
      doing: plan && Array.isArray(plan.doing) ? plan.doing.slice() : [], questions: plan && Array.isArray(plan.asks) ? plan.asks.length : 0,
      processes: procs.length ? procs.length - 1 : 0, processesText: procs.join('\n'),
      old, stoppable: !!old && canStop(c.sourceId), ...(c.empty === true ? { empty: true, cwd: String(c.cwd || '') } : {}) });
  }
  /* The windows' entries, by the conversations they show; the one that shows the conversation in front first. A Claude
     Code conversation goes in the group of the window that shows it, another agent's in the group of its agent. */
  const wins = (Array.isArray(opts.windows) ? opts.windows : []).filter((w) => w && Array.isArray(w.sessions));
  const frontWin = wins.find((w) => w.sessions.includes(key));
  const groups = new Map();
  /* A new conversation no window's entry names yet, as one whose window has not written its entry since: the window
     whose first folder is its folder. */
  const firstIn = (cwd) => (cwd ? wins.find((x) => Array.isArray(x.folders) && x.folders[0] && path.resolve(String(x.folders[0])) === path.resolve(cwd)) : null);
  for (const r of rows) {
    const w = keys.isClaude(r.key) ? wins.find((x) => x.sessions.includes(r.key)) || (r.empty ? firstIn(r.cwd) : null) : null;
    const gk = w ? `w:${w.pid}` : `s:${r.label}`;
    if (!groups.has(gk)) groups.set(gk, { key: gk, name: w ? windowLabel(w) : r.label, rank: w ? (w === frontWin ? 0 : 1) : 2, rows: [] });
    groups.get(gk).rows.push(r);
  }
  for (const g of groups.values()) {
    g.rows.sort((a, b) => (b.ticked - a.ticked) || (b.at - a.at) || a.key.localeCompare(b.key));
    out.groups.push(g);
  }
  out.groups.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
  for (const g of out.groups) { delete g.rank; for (const r of g.rows) delete r.cwd; }
  return out;
}

/* The panel's body for `m`, a model(). While this window may not write the supervisors' list (`stale`), or the
   conversation in front is managed by another supervisor, every control that would change its list is greyed out
   with the reason on its hover. A disabled control gets no pointer events, so the hover is on a wrapper. */
function body(m) {
  /* The conversation whose list the panel shows: the one in front, or a supervisor of any agent chosen here. */
  const pick = m.choose ? '<div class="pick"><label>Supervisor <select data-subject title="The conversation whose list this is">'
    + `<option value=""${m.choose.subject ? '' : ' selected'}>The conversation in front</option>`
    + m.choose.list.map((c) => `<option value="${esc(c.key)}"${c.key === m.choose.subject ? ' selected' : ''}>${esc(c.name)} (${esc(c.agent)})</option>`).join('')
    + '</select></label></div>' : '';
  if (m.why === 'none') return `${pick}<p class="empty">Open a conversation. The conversations ticked here are the ones it manages.</p>`;
  if (m.why === 'cannot') {
    const name = m.front.title ? `"${esc(m.front.title)}"` : 'The tab in front';
    const kind = `${/^[AEIOU]/i.test(m.front.agent) ? 'an' : 'a'} ${esc(m.front.agent)} conversation`;
    return pick + (m.front.manageable
      ? `<p class="empty">${name} is ${kind}, which cannot be a supervisor. To have it managed, bring a conversation that can be a supervisor to the front and tick it there.</p>`
      : `<p class="empty">${name} is ${kind}, which can neither be a supervisor nor be managed.</p>`);
  }
  const lockWhy = m.stale ? STALE_WHY : m.why === 'managed' ? MANAGED_WHY : '';
  const locked = !!lockWhy;
  const wrap = (why, html) => (why ? `<span class="box" data-why="${esc(why)}">${html}</span>` : html);
  const named = (e) => `<a href="#" data-open="${esc(e.key)}">${esc(e.name)}</a>`;
  const role = (r) => (r.role ? `<span class="role ${r.role}" data-why="${esc(r.role === 'lead' ? LEAD_WHY : observerWhy(r))}">${r.role === 'lead' ? 'Lead' : 'Observer'}</span>`
    : '<span class="role"></span>');
  const take = (r) => `<span class="take" data-why="${esc(locked ? lockWhy : takeWhy(r))}"><button data-lead="${esc(r.key)}"${r.pending || locked ? ' disabled' : ''}>Lead it from here</button></span>`;
  const eyeList = (eyes) => {
    const lead = eyes.find((e) => e.lead), rest = eyes.filter((e) => !e.lead);
    return (lead ? `<span class="poplead">${named(lead)}<span class="tag">lead</span></span>` : '')
      + (rest.length ? `<span class="popsub">also observing</span>${rest.map(named).join('')}` : '');
  };
  /* The overlap mark: the count of other conversations, and in its box what the count counts, then each of them (at
     most graph-cards.js OVERLAP_CONVS) with where it is and its paths (at most OVERLAP_FILES, then how many more), as the
     graphs' hover says it (overlapLines()). */
  const ow = overlapText.textFor(m.lang);
  const overlapMark = (list) => {
    const head = list.length === 1 ? ow.overlapHeadOne : overlapText.fill(ow.overlapHead, list.length);
    const name = (o) => o.name || ow.overlapUntitled;
    const max = graphCards.OVERLAP_FILES, most = graphCards.OVERLAP_CONVS;
    const one = (o) => `<span class="popconv">${named({ key: o.key, name: name(o) })}</span><span class="popsub">${esc(graphCards.overlapWhere(o, ow))}</span>`
      + `<span class="popsub">${esc(o.both ? ow.overlapBoth : ow.overlapTheirs)}</span>`
      + o.files.slice(0, max).map((f) => `<span class="file">${esc(f)}</span>`).join('')
      + (o.n > max ? `<span class="file more">${esc(overlapText.fill(ow.overlapMore, o.n - max))}</span>` : '');
    const rest = list.length > most ? `<span class="popsub">${esc(overlapText.fill(ow.overlapMoreConvs, list.length - most))}</span>` : '';
    return `<span class="ovl" tabindex="0" aria-label="${esc(`${head}: ${list.map(name).join(', ')}`)}">${SHEETS}<span class="n">${list.length}</span>`
      + `<span class="pop"><span class="pophead">${esc(head)}</span>${list.slice(0, most).map(one).join('')}${rest}</span></span>`;
  };
  const row = (r) => {
    const why = r.supervisor ? SUPERVISOR_WHY : lockWhy || (m.all ? ALL_ON_WHY : '');
    const box = `<input type="checkbox" data-key="${esc(r.key)}"${r.ticked ? ' checked' : ''}${m.all || r.supervisor || locked ? ' disabled' : ''}${why ? ` aria-label="${esc(why)}"` : ' title="Managed by this conversation"'}>`;
    const env = r.unseen ? `<span class="env" title="${ENVELOPE_TEXT}" aria-label="${ENVELOPE_TEXT}">${ENVELOPE}</span>` : '';
    const twice = r.processes ? `<span class="twice" title="${esc(r.processesText)}">${r.processes} processes</span>` : '';
    const stopOld = r.processes && r.old && r.stoppable ? `<button class="stop-old" data-stop-old="${esc(r.key)}" title="${esc(`Stops pid ${r.old.pid}${r.old.startedAt ? `, started ${stampOf(r.old.startedAt)}` : ''}, in ${r.old.where || r.old.label || 'another program'}; the conversation itself does not stop`)}">Stop the old process</button>` : '';
    const when = `<span class="when">${esc(r.ago)}</span>`;
    const eyes = r.eyes.length ? `<span class="eyes" tabindex="0" aria-label="${esc(`${eyesText(r.eyes.length)}: ${r.eyes.map((e) => e.name + (e.lead ? ' (lead)' : '')).join(', ')}`)}">${EYE}<span class="n">${r.eyes.length}</span>`
      + `<span class="pop"><span class="pophead">${esc(eyesText(r.eyes.length))}</span>${eyeList(r.eyes)}</span></span>` : '';
    const sheets = r.overlaps && r.overlaps.length ? overlapMark(r.overlaps) : '';
    const managed = r.ticked ? `<span class="doing">${esc(r.doing.join(' · ') || r.state)}</span>`
      + `${r.questions ? `<span class="questions">${r.questions} question${r.questions === 1 ? '' : 's'} for you</span>` : ''}${r.role === 'observer' ? take(r) : ''}` : '';
    return `<li class="row${r.ticked ? ' managed' : ''}">${wrap(why, box)}${role(r)}<span class="dot ${r.dot}"${r.dot ? ` title="${esc(DOT_TEXT[r.dot])}"` : ''}></span>`
      + `<a href="#" class="name${r.supervisor ? ' sup' : ''}" data-open="${esc(r.key)}" title="Go to the conversation">${esc(titleMarks.withoutMarks(r.title))}${r.supervisor ? stewardIcon(r.key, r.runs !== false) : ''}</a>`
      + `${r.supervisor ? `<span class="by" data-why="${esc(SUPERVISOR_WHY)}">a supervisor</span>` : ''}${env}${twice}${stopOld}${managed}${when}${sheets}${eyes}</li>`;
  };
  /* A group of a VS Code window (its key `w:<pid>`, model()) is named by that window, with what it is after the name:
     beside the groups of agents, a window's name alone does not say that it is a window, nor that only Claude Code
     conversations are grouped by window. */
  const group = (g) => {
    const on = g.rows.filter((r) => r.ticked).length, free = g.rows.filter((r) => !r.supervisor).length;
    const isWindow = String(g.key).startsWith('w:');
    const why = !free ? 'Every conversation here is a supervisor' : lockWhy || (m.all ? ALL_ON_WHY : '');
    const every = isWindow ? `Every Claude Code conversation that the VS Code window ${g.name} shows, except supervisors` : `Every conversation in ${g.name} that is not a supervisor`;
    const box = `<input type="checkbox" data-group="${esc(g.key)}"${on && on === free ? ' checked' : ''}${m.all || !free || locked ? ' disabled' : ''}${on && on < free ? ' data-mixed="1"' : ''}`
      + `${why ? '' : ` title="${esc(every)}"`}>`;
    return `<div class="group"><label class="ghead"${why ? ` data-why="${esc(why)}"` : ''}>${box}<span class="gname">${esc(g.name)}</span>`
      + `${isWindow ? `<span class="gkind">${WINDOW_KIND}</span>` : ''}<span class="count">${on}/${g.rows.length}</span></label><ul>${g.rows.map(row).join('')}</ul></div>`;
  };
  const lines = pick ? [pick] : [];
  if (m.ledBy) {
    lines.push(`<p class="led">${m.ledBy.lead ? `Led by ${named(m.ledBy.lead)}` : 'No supervisor leads it now'}${m.ledBy.observers.length ? `; observed by ${m.ledBy.observers.map(named).join(', ')}` : ''}</p>`);
  }
  const notOpen = m.closed ? `, <span class="not-open" data-why="${esc(`${m.closed} of the ${m.count} conversations on this list ${m.closed === 1 ? 'is' : 'are'} not open and not listed below. `
    + `One that isn't open counts toward the list's limit of ${table.MAX_ACTIVE} active conversations only while it is active otherwise.`)}">${m.closed} not open</span>` : '';
  const active = m.count && typeof m.active === 'number' && m.active < m.count ? `, <span class="active" data-why="${esc(`${m.active} of the ${m.count} conversations on this list ${m.active === 1 ? 'is' : 'are'} active: `
    + `${ACTIVE_WHAT}. Once the list has ${table.MAX_ACTIVE} active conversations, no conversation can join it; one already on it stays when it becomes active again, so this count can exceed ${table.MAX_ACTIVE} for a while. The others don't count toward the limit.`)}">${m.active} active</span>` : '';
  const steward = m.count || m.all || m.newer ? stewardIcon(m.front.key, m.front.runs !== false) : '';
  const sw = (which, on, label, why) => `<label class="every" ${locked ? `data-why="${esc(lockWhy)}"` : `title="${esc(why)}"`}><input type="checkbox" data-switch="${which}"${on ? ' checked' : ''}${locked ? ' disabled' : ''}> ${esc(label)}</label>`;
  /* Archive closed plan rows changes the managed conversations' plans and nothing of this list, so a list this window cannot
     save does not grey it out; one with no conversation on it does. */
  const managed = m.count > 0 || m.groups.some((g) => g.rows.some((r) => r.ticked));
  const archive = `<span class="acts"${managed ? '' : ` data-why="${esc(ARCHIVE_NONE)}"`}><button data-act="archivePlans"${managed ? ` title="${esc(ARCHIVE_WHY)}"` : ' disabled'}>`
    + 'Archive closed plan rows</button></span>';
  /* The heading says that the conversation named manages the list, and what each count counts: how many are on it,
     then, while it observes some, how many it leads and observes, the words of the rows' Lead and Observer. */
  const leading = m.count - m.observed;
  const roles = m.observed ? `: ${leading > 0 ? `leads ${leading}, ` : ''}observes ${m.observed}` : '';
  const counted = m.count ? `manages ${m.count} conversation${m.count === 1 ? '' : 's'}${active}${notOpen}${roles}` : 'manages no conversations';
  /* Select all greys out while no row it would tick is listed, and Clear while the list is empty: neither would change
     anything then. */
  const canTick = m.groups.some((g) => g.rows.some((r) => !r.supervisor && !r.ticked));
  const selectWhy = lockWhy || (m.all ? '' : canTick ? '' : SELECT_NONE);
  const clearWhy = lockWhy || (m.all ? '' : m.count ? '' : CLEAR_NONE);
  lines.push(`<div class="head"><span class="who"><b><span class="t">${esc(m.front.title || UNTITLED_HEAD)}</span>${steward}</b> <span class="said">${counted}</span></span>`
    + `<span class="ctl">${sw('all', m.all, 'All, including new ones', ALL_WHY)}${sw('new', m.newer, 'New conversations', NEW_WHY)}`
    + `<span class="acts"${locked ? ` data-why="${esc(lockWhy)}"` : ''}>${wrap(locked ? '' : selectWhy, `<button data-act="selectAll"${m.all || selectWhy ? ' disabled' : ''}>Select all</button>`)}`
    + `${wrap(locked ? '' : clearWhy, `<button data-act="clear"${m.all || clearWhy ? ' disabled' : ''}>Clear</button>`)}</span>${archive}</span></div>`);
  /* The first tick makes the conversation named a supervisor, which nothing else in the panel says. */
  if (!m.count && !m.all && !m.newer && !locked && canTick) {
    lines.push(`<p class="hint">Tick a conversation below to make ${m.front.title ? `"${esc(m.front.title)}"` : esc(UNTITLED)} its supervisor.</p>`);
  }
  if (m.stale) {
    lines.push('<p class="stale">This window runs an earlier build of Agent Tower than the one that wrote the supervisors\' list, so ticks made here cannot be saved '
      + `and the boxes are greyed out${m.all ? '; new conversations are not added to this supervisor either' : ''}. <button data-act="reload">Reload Window</button></p>`);
  }
  if (m.ledBy) {
    const by = [m.ledBy.lead].concat(m.ledBy.observers).filter(Boolean);
    lines.push(`<p class="stale">This conversation is managed by ${by.map(named).join(', ') || 'another supervisor'}, so it cannot be a supervisor and the boxes here are `
      + `greyed out. To make it one, untick it in the Supervisor panel of ${by.length > 1 ? 'each of them' : 'that supervisor'}, or ask a supervisor, in its own `
      + 'conversation, to move conversations to it.</p>');
  }
  if (m.full) lines.push(`<p class="full" data-why="${esc(FULL_WHY)}">This list has ${table.MAX_ACTIVE} active conversations, the most it can have; untick one, or wait until one is no longer active.</p>`);
  if (m.closed) {
    lines.push(`<p class="away">${m.closed} ticked conversation${m.closed === 1 ? ' is' : 's are'} not open, so ${m.closed === 1 ? 'it is' : 'they are'} not listed below. `
      + wrap(lockWhy, `<button data-act="untickClosed"${locked ? ' disabled' : ''}>Untick ${m.closed === 1 ? 'it' : 'them'}</button>`) + '</p>');
  }
  lines.push(m.groups.length ? m.groups.map(group).join('') : '<p class="empty">No other conversation is open in a VS Code window or running in the background.</p>');
  return lines.join('\n');
}

/* The panel's boxes are drawn as VS Code draws the checkbox of its Settings editor: 18px with its 1px border, the theme's
   checkbox colours, and when ticked the check of VS Code's icon font at 16px, inside the border, in the checkbox's
   foreground; a group with a part of it ticked has the dash of that font. The two are the icons' own outlines, since the
   panel loads no font. */
const CHECK = 'M13.6572 3.13573C13.8583 2.9465 14.175 2.95614 14.3643 3.15722C14.5535 3.35831 14.5438 3.675 14.3428 3.86425L5.84277 11.8642C5.64597 12.0494 5.33756 12.0446 5.14648 11.8535L1.64648 8.35351C1.45121 8.15824 1.45121 7.84174 1.64648 7.64647C1.84174 7.45121 2.15825 7.45121 2.35351 7.64647L5.50976 10.8027L13.6572 3.13573Z';
const DASH = 'M5 8.5C5 8.22386 5.22386 8 5.5 8H10.5C10.7761 8 11 8.22386 11 8.5C11 8.77614 10.7761 9 10.5 9H5.5C5.22386 9 5 8.77614 5 8.5Z';
/* The heading's words take their whole width on their line, at most the panel's. The two switches and the three buttons
   after them go together, beside the words where the line has room for all five and on the next line where it has not,
   where they wrap among themselves. In the words, what the counts say goes on the line under the title where the two do
   not fit on one, and wraps there in lines of about one length, so that no count is left alone on a line of its own;
   so the title is cut only where the panel is narrower than the title alone.
   A row's title is always on one line: one with no room is cut with an ellipsis, and its hover is then the whole title
   (fitNames() in the page). It keeps at least 8em, or a quarter of the panel's width where that is less, so that it is
   not squeezed to a few letters, and never more than its own width, so that a short title leaves no gap before what
   follows it; the second min-width is that, and an engine without calc-size() keeps the first. A ticked row's state
   or plan, and a supervisor's "a supervisor", give way before the title: each takes the room the line leaves after the
   title's whole width (a flex basis of 0, grown up to its own width) and keeps at least 4em, or its own width where
   that is less, so the title is shrunk only once the words after it are down to that. The title is the only item that
   shrinks; the words after it have a basis of 0 and nothing to give back, and the boxes, buttons, counts and the time
   keep their width. A supervisor's gold icon is in the title's room at its right (.name.sup), its 16px and the 6px
   before it, placed against the end of that room rather than after the words, so that the ellipsis cuts the words and
   never the icon, and the icon never goes onto a line of its own. Where the panel is 420px or narrower, a row's state
   or "a supervisor", its questions and Lead it from here go on a line of their own under the row, starting below its
   title: the indent is the box, the role (its 4.6em in its .85em font), the dot and the gaps between them, so that
   they get the panel's width less that indent; beside the title they would be squeezed to a letter or two. On that
   line the state has a basis of 0 and no least width: it grows up to its own width, and where the line has no room
   for it whole beside the questions and Lead it from here, it is the one cut, so that those stay on its line rather
   than going onto a third one with no indent. A row with questions or Lead it from here does the same up to 40em: on
   one line those leave less than the title's 8em and the state's 4em below about that width, and in em the width
   scales with the panel's font as theirs do. So does an unticked row that runs in more than one process, whose count
   and Stop the old process take as much room: they go on the line under it, and the count is the one cut there. A
   ticked one does the same up to 60em, its count and Stop the old process on a third line under its state's (a second
   break, ::after, before them), indented as the state is; on one line with its state, and Lead it from here for one it
   observes, they would leave the title less than its 8em below about that width. The title then takes what its first
   line leaves, up to its own width, so that the row's time stays at the end of it. Where the panel is 30em or narrower,
   the state and the count each take their indented line, and the questions, Lead it from here and Stop the old process
   go on the line under theirs, at the same indent: beside them the state or the count would be cut to a few letters.
   Those rules name the row as the ones they follow do (.row.managed:has(.twice) .doing), so that they win by coming
   after them.
   A row's dot is in the fixed colours of the chat tabs' dots (chat/src/host/logo.js DOTS) and of the session list's,
   the same in every theme, and at full strength in an unticked row too. The buttons have the border VS Code draws
   round its own, with the padding a pixel smaller for it: Dark Modern gives a secondary button no background of its
   own, only that border, and a high-contrast theme marks a button only with its contrast border. */
const STYLE = `body{font-family:var(--vscode-font-family);font-size:var(--vscode-font-size);color:var(--vscode-foreground);padding:4px 8px;container-type:inline-size}
p{margin:.3em 0}ul{list-style:none;margin:0;padding:0}
.head{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;margin-bottom:6px}
.pick{margin-bottom:6px}.pick label{display:flex;align-items:center;gap:6px;opacity:.85}
.pick select{flex:0 1 auto;min-width:0;max-width:100%;background:var(--vscode-dropdown-background);color:var(--vscode-dropdown-foreground);border:1px solid var(--vscode-dropdown-border,transparent)}
.who{display:flex;flex-wrap:wrap;align-items:baseline;column-gap:.3em;flex:1 1 auto;min-width:0;max-width:100%;white-space:nowrap;opacity:.85}.who .said{white-space:normal;text-wrap:balance}
.who b{display:inline-flex;min-width:0}.who .t{overflow:hidden;text-overflow:ellipsis;min-width:0}.who .t.cut{text-overflow:clip}.who .steward{flex:0 0 auto;align-self:center}
.steward{display:inline-flex;margin-left:6px;vertical-align:-.2em}.steward svg{width:16px;height:16px}
.steward .lt,body.vscode-light .steward .dk,body.vscode-high-contrast-light .steward .dk{display:none}body.vscode-light .steward .lt,body.vscode-high-contrast-light .steward .lt{display:inline-flex}
.ctl{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;flex:0 1 auto;min-width:0;max-width:100%}.acts{display:inline-flex;gap:8px;flex:0 0 auto}.head button{flex:0 0 auto;white-space:nowrap}
button{font:inherit;color:var(--vscode-button-secondaryForeground);background:var(--vscode-button-secondaryBackground);border:1px solid var(--vscode-button-secondaryBorder,var(--vscode-button-border,transparent));padding:1px 7px;cursor:pointer}
button:hover{background:var(--vscode-button-secondaryHoverBackground)}button:disabled{opacity:.5;cursor:default}
.every{display:flex;align-items:center;gap:4px;white-space:nowrap}.every:has(input:disabled){opacity:.6}input:disabled{pointer-events:none}
input[type=checkbox]{appearance:none;box-sizing:border-box;position:relative;flex:0 0 auto;width:18px;height:18px;margin:0;border:1px solid var(--vscode-checkbox-border);border-radius:3px;
background:var(--vscode-checkbox-background);color:var(--vscode-checkbox-foreground);cursor:pointer}
input[type=checkbox]:disabled{background:var(--vscode-checkbox-disabled-background,var(--vscode-checkbox-background));border-color:var(--vscode-checkbox-disabled-background,var(--vscode-checkbox-border));
color:var(--vscode-checkbox-disabled-foreground,var(--vscode-checkbox-foreground));cursor:default}
input[type=checkbox]:checked:not(:indeterminate)::before,input[type=checkbox]:indeterminate::before{content:'';position:absolute;left:0;top:0;width:16px;height:16px;background:currentColor}
input[type=checkbox]:checked:not(:indeterminate)::before{clip-path:path('${CHECK}')}input[type=checkbox]:indeterminate::before{clip-path:path('${DASH}')}
input[type=checkbox]:focus{outline:none}input[type=checkbox]:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:-1px}
.box{display:inline-flex}.box input:disabled,.ghead[data-why] input:disabled{opacity:.4}
.role{flex:0 0 4.6em;font-size:.85em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.role.lead{font-weight:600;color:var(--vscode-charts-orange,#d18616)}.role.observer{color:var(--vscode-charts-green,#89d185)}
body.vscode-light .role.lead,body.vscode-high-contrast-light .role.lead{color:color-mix(in srgb,var(--vscode-charts-orange,#d18616) 70%,#000)}
.take{flex:0 0 auto;display:inline-flex}.take button{padding:0 6px;border:1px solid color-mix(in srgb,var(--vscode-foreground) 30%,transparent)}.take button:disabled{pointer-events:none}
.led{margin:0 0 6px;opacity:.85;overflow-wrap:anywhere}.led a,.stale a,:is(.eyes,.ovl) .pop a{color:var(--vscode-textLink-foreground);text-decoration:none}
:is(.eyes,.ovl){position:relative;flex:0 0 auto;display:inline-flex;align-items:center;gap:2px;color:color-mix(in srgb,var(--vscode-foreground) 60%,transparent);cursor:default}
:is(.eyes,.ovl) .pop{display:none;position:absolute;right:0;top:100%;z-index:10;flex-direction:column;gap:2px;padding:6px 8px;border-radius:4px;width:max-content;max-width:calc(100cqw - 16px);white-space:normal;
background:var(--vscode-editorHoverWidget-background,var(--vscode-editorWidget-background,#252526));border:1px solid var(--vscode-editorHoverWidget-border,var(--vscode-widget-border,#454545));color:var(--vscode-editorHoverWidget-foreground,var(--vscode-foreground,#ccc))}
:is(.eyes,.ovl):hover .pop,:is(.eyes,.ovl):focus-within .pop{display:flex}.eyes .pop .tag{margin-left:6px;font-size:.85em;font-weight:600}:is(.eyes,.ovl) .pop .popsub{margin-top:4px;opacity:.75;font-size:.85em}
.ovl:focus{outline:none}.ovl:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:1px}.ovl .pop .popconv{margin-top:6px;font-weight:600}
.ovl .pop .file{padding-left:8px;font-family:var(--vscode-editor-font-family,monospace);font-size:.9em;overflow-wrap:anywhere}.ovl .pop .file.more{font-family:inherit;opacity:.75}
.row{display:flex;align-items:center;gap:6px;padding:2px 0;white-space:nowrap}.row:not(.managed)>:not(input):not(.box):not(.dot){opacity:.7}
.name{color:var(--vscode-textLink-foreground);text-decoration:none;flex:0 1 auto;min-width:min(8em,25cqw);min-width:calc-size(max-content,min(size,8em,25cqw));max-width:max-content;
overflow:hidden;text-overflow:ellipsis}
.name.sup{position:relative;padding-right:22px}.name .steward{position:absolute;right:0;top:50%;margin:0;transform:translateY(-50%)}
.by{flex:1 1 0;min-width:4em;max-width:max-content;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.8}
.doing{overflow:hidden;text-overflow:ellipsis;flex:1 1 0;min-width:4em;min-width:calc-size(max-content,min(size,4em));max-width:max-content;opacity:.85}.questions{color:var(--vscode-editorWarning-foreground,#cca700)}
.twice{color:var(--vscode-errorForeground,#f14c4c)}.stop-old{padding:0 6px;flex:0 0 auto}.when{opacity:.6;margin-left:auto;flex:0 0 auto}
.dot{box-sizing:border-box;display:inline-block;width:8px;height:8px;border-radius:50%;flex:0 0 auto}.dot.working{background:#22c55e}
.dot.background{border:2px solid #22c55e}.dot.waiting{background:#ef4444}
.env{flex:0 0 auto;display:inline-flex;line-height:1}.env svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.3;stroke-linejoin:round}.empty,.away,.stale,.full,.hint{opacity:.7}.hint{margin:0 0 6px}.away button,.stale button{margin-left:6px}
.group{margin-bottom:6px}.ghead{display:flex;align-items:center;gap:6px;padding:2px 0;font-weight:600}.ghead .count{opacity:.6;font-weight:normal;flex:0 0 auto}
.ghead .gname{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ghead .gkind{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.6;font-weight:normal}.group ul{padding-left:18px}
@container (max-width:420px){.row:has(.doing),.row:has(.by){flex-wrap:wrap;row-gap:2px}.row:has(.doing)::before,.row:has(.by)::before{content:'';order:1;flex-basis:100%;height:0}
.row:has(.doing) .name,.row:has(.by) .name{flex:1 1 0}.row .doing,.row .by{order:2;flex:1 1 0;min-width:0;margin-left:calc(18px + 6px + 4.6em * .85 + 6px + 8px + 6px)}.row .questions,.row .take{order:2}}
@container (max-width:40em){.row:has(.take,.questions),.row:not(.managed):has(.twice){flex-wrap:wrap;row-gap:2px}
.row:has(.take,.questions)::before,.row:not(.managed):has(.twice)::before{content:'';order:1;flex-basis:100%;height:0}
.row:has(.take,.questions) .name,.row:not(.managed):has(.twice) .name{flex:1 1 0}.row:has(.take,.questions) .doing{order:2;flex:1 1 0;min-width:0;margin-left:calc(18px + 6px + 4.6em * .85 + 6px + 8px + 6px)}
.row:has(.take,.questions) :is(.questions,.take){order:2}
.row:not(.managed) .twice{order:2;flex:1 1 0;min-width:0;max-width:max-content;overflow:hidden;text-overflow:ellipsis;margin-left:calc(18px + 6px + 4.6em * .85 + 6px + 8px + 6px)}.row:not(.managed) .stop-old{order:2}}
@container (max-width:60em){.row.managed:has(.twice){flex-wrap:wrap;row-gap:2px}.row.managed:has(.twice)::before,.row.managed:has(.twice)::after{content:'';flex-basis:100%;height:0}
.row.managed:has(.twice)::before{order:1}.row.managed:has(.twice)::after{order:3}.row.managed:has(.twice) .name{flex:1 1 0}
.row.managed:has(.twice) .doing{order:2;flex:1 1 0;min-width:0;margin-left:calc(18px + 6px + 4.6em * .85 + 6px + 8px + 6px)}.row.managed:has(.twice) :is(.questions,.take){order:2}
.row.managed .twice{order:4;flex:1 1 0;min-width:0;max-width:max-content;overflow:hidden;text-overflow:ellipsis;margin-left:calc(18px + 6px + 4.6em * .85 + 6px + 8px + 6px)}.row.managed .stop-old{order:4}}
@container (max-width:30em){.row:has(.doing) .doing:has(~ .questions,~ .take),.row:has(.twice) .twice:has(~ .stop-old){flex:1 0 calc(100% - (18px + 6px + 4.6em * .85 + 6px + 8px + 6px));max-width:calc(100% - (18px + 6px + 4.6em * .85 + 6px + 8px + 6px))}
.row .doing ~ :is(.questions,.take),.row .twice ~ .stop-old{margin-left:calc(18px + 6px + 4.6em * .85 + 6px + 8px + 6px)}.row .questions ~ .take{margin-left:0}}`;

/* The page kit the chat page runs (chat/media/kit.js), whose labels() draws a hover label in the page for the
   explanations the panel puts on data-why. */
let kit = null;
const kitScript = () => {
  if (kit === null) {
    try { kit = fs.readFileSync(path.join(__dirname, '..', '..', 'chat', 'media', 'kit.js'), 'utf8').replace(/<\/script/gi, '<\\/script'); } catch (_) { kit = ''; }
  }
  return kit;
};

function shell(content, nonce, cspSource) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>${STYLE}</style></head><body><div id="body">${content}</div>
<script nonce="${nonce}">${kitScript()}</script>
<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
/* The explanation on data-why shows in a box of VS Code's hover colours over the control the pointer is on;
   a list drawn anew takes it away. So does the title of anything else, such as the envelope, the dot and a box's
   tick, which is moved to data-why as the pointer comes onto it, since the browser does not show a webview's title in
   every VS Code. */
const tips = typeof agentTowerKit === 'object' && agentTowerKit ? agentTowerKit.labels({ mark: ['data-sup-why', '1'],
  css: 'z-index:10;padding:6px 8px;border-radius:4px;font-size:.92em;'
    + 'background:var(--vscode-editorHoverWidget-background, var(--vscode-editorWidget-background, #252526));'
    + 'border:1px solid var(--vscode-editorHoverWidget-border, var(--vscode-widget-border, #454545));'
    + 'color:var(--vscode-editorHoverWidget-foreground, var(--vscode-foreground, #ccc));' }) : { show() {}, hide() {} };
let under = null;
document.addEventListener('mouseover', (e) => {
  const t = e.target && e.target.closest ? e.target.closest('[data-why], [title]') : null;
  if (t && t.getAttribute('title') !== null) { if (t.title) t.dataset.why = t.title; t.removeAttribute('title'); }
  if (t === under) return;
  under = t;
  if (t) tips.show(t, t.dataset.why); else tips.hide();
});
const away = () => { under = null; tips.hide(); };
document.addEventListener('mouseout', (e) => { if (!e.relatedTarget) away(); });
window.addEventListener('blur', away);
/* A group's box shows a part of its conversations ticked as neither ticked nor clear, which only a property can say. */
const mixed = () => { for (const b of document.querySelectorAll('input[data-mixed]')) b.indeterminate = true; };
/* The heading's title, cut short where the line has no room for it: the letters that fit and an ellipsis, the colon
   and count right after them, as a VS Code label cut with its count after it reads. Cut by the style alone, the title's
   box keeps the room of the letters it hides, a gap before the colon; so it is cut here, and the whole title is its
   hover. What fits is measured with the whole title in place first, the room its line leaves it. */
const fitTitle = () => {
  const t = document.querySelector('.who .t');
  if (!t) return;
  if (t.dataset.full === undefined) t.dataset.full = t.textContent;
  const full = Array.from(t.dataset.full);
  t.textContent = t.dataset.full;
  t.classList.remove('cut');
  t.removeAttribute('title');
  if (t.scrollWidth <= t.clientWidth) return;
  t.classList.add('cut');
  let lo = 0, hi = full.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    t.textContent = full.slice(0, mid).join('') + '\\u2026';
    if (t.scrollWidth <= t.clientWidth) lo = mid; else hi = mid - 1;
  }
  t.textContent = full.slice(0, lo).join('').trimEnd() + '\\u2026';
  t.title = t.dataset.full;
};
/* A row's title cut short on its line has the whole title as its hover, before what a click does, which is the hover of
   one that is whole. The style cuts it, so the title is cut where its words are wider than its box. All are read before
   any hover is set, one layout however many rows there are. Run after fitScroll(), as the scroll bar that settles
   changes the titles' room. */
const fitNames = () => {
  const names = Array.from(document.querySelectorAll('li.row a.name'));
  const cut = names.map((a) => a.scrollWidth > a.clientWidth);
  names.forEach((a, i) => {
    if (a.dataset.go === undefined) a.dataset.go = a.title;
    const hover = cut[i] ? a.textContent + '\\n' + a.dataset.go : a.dataset.go;
    if (a.title !== hover) a.title = hover;
  });
};
/* The tick, box or button that has the focus is found again in a new list by what it is for, and given the focus back,
   so that a list drawn while one goes through them with the keyboard does not send the focus to the page. */
const FOCUS_KEYS = ['data-key', 'data-group', 'data-switch', 'data-lead', 'data-stop-old', 'data-act', 'data-open'];
const focusOf = () => { const a = document.activeElement, b = document.getElementById('body'); if (!a || !b || a === b || !b.contains(a)) return null; for (const k of FOCUS_KEYS) if (a.hasAttribute(k)) return [a.tagName.toLowerCase(), k, a.getAttribute(k)]; return null; };
const refocus = (f) => { if (!f) return; for (const n of document.getElementById('body').querySelectorAll(f[0] + '[' + f[1] + ']')) if (n.getAttribute(f[1]) === f[2]) { n.focus({ preventScroll: true }); return; } };
const apply = (html) => { away(); const f = focusOf(); document.getElementById('body').innerHTML = html; refocus(f); mixed(); fitTitle(); fitScroll(); fitNames(); };
window.addEventListener('resize', fitTitle);
/* No scroll bar while the list fits without one. The bar takes its width from the list, whose titles then wrap onto
   more lines, so a list that fits only without the bar would keep it once it had it (after the panel was shorter for a
   moment, say) and be drawn narrower than the same list drawn afresh at that size. So whether it fits is measured with
   the bar hidden, when a list is drawn and each time the page or its content changes size, after the size observer's
   callback has returned, so that the change this makes is not reported to the observer as another. */
const root = document.documentElement;
const fitScroll = () => {
  root.style.overflowY = 'hidden';
  root.style.overflowY = root.scrollHeight <= root.clientHeight ? 'hidden' : '';
};
let fitDue = false;
const fitSoon = () => { if (fitDue) return; fitDue = true; setTimeout(() => { fitDue = false; fitScroll(); fitNames(); }, 0); };
if (typeof ResizeObserver === 'function') new ResizeObserver(fitSoon).observe(document.body);
window.addEventListener('resize', fitSoon);
/* A list that arrives while one is picking waits until one is done: while the Supervisor box has the focus, as
   replacing the box would close it under the pointer (a choice there blurs it, so the list for the choice is drawn at
   once), and while a press on the list is under way, as a tick or a button replaced between its press and its release
   gets no click. The waiting list is drawn once the box loses the focus, or once the press ends, after its click. */
let held = null, pressing = false;
const picking = () => { const a = document.activeElement; return pressing || (!!a && !!a.matches && a.matches('select[data-subject]')); };
const release = () => { if (held !== null && !picking()) { const h = held; held = null; apply(h); } };
window.addEventListener('message', (e) => { if (e.data && e.data.type === 'body') { if (picking()) held = e.data.html; else apply(e.data.html); } });
document.addEventListener('focusout', (e) => { if (e.target.matches && e.target.matches('select[data-subject]')) setTimeout(release, 0); });
document.addEventListener('pointerdown', (e) => { if (e.target && e.target.closest && e.target.closest('#body')) pressing = true; }, true);
const unpress = () => { if (!pressing) return; pressing = false; setTimeout(release, 0); };
document.addEventListener('pointerup', unpress, true);
document.addEventListener('pointercancel', unpress, true);
window.addEventListener('blur', unpress);
mixed();
fitTitle();
fitScroll();
fitNames();
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.matches('select[data-subject]')) { held = null; vscode.postMessage({ type: 'subject', key: t.value }); t.blur(); return; }
  if (t.dataset.key) vscode.postMessage({ type: 'tick', key: t.dataset.key, on: t.checked });
  else if (t.dataset.group) vscode.postMessage({ type: 'group', key: t.dataset.group, on: t.checked });
  else if (t.dataset.switch) vscode.postMessage({ type: 'switch', which: t.dataset.switch, on: t.checked });
});
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-open]');
  if (a) { e.preventDefault(); vscode.postMessage({ type: 'open', key: a.dataset.open }); return; }
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.lead) vscode.postMessage({ type: 'lead', key: t.dataset.lead });
  else if (t.dataset.stopOld) vscode.postMessage({ type: 'stopOld', key: t.dataset.stopOld });
  else if (t.dataset.act) vscode.postMessage({ type: t.dataset.act });
});
</script></body></html>`;
}

/* deps: vscode, host, front() -> { sourceId, sessionId }, service() -> the supervisors service or null, say(line),
   isOpen(row) (optional: whether a row of the session table is open, src/host.js openAnywhere; its `open` otherwise).
   host.api is the core's interface, whose unreadOf() says which conversations the session list shows unread. */
function create({ vscode, host, front, service, say = () => {}, isOpen }) {
  let view = null, shown = null;
  /* The supervisor chosen under Supervisor at the top of the panel, or '' for the conversation in front. */
  let subject = '';
  const svcDir = () => { const s = service(); return s && s.dir ? s.dir : ''; };
  /* This machine's windows: the conversations another machine's window shows, and the extension hosts it names by pid, are
     not this machine's. */
  const windows = () => {
    const own = ownDomain();
    try { return svcDir() ? windowEntries.others(svcDir(), { self: -1, domain: own }).filter((w) => w.drawn !== false && windowEntries.checkable(w.domain, own)) : []; } catch (_) { return []; }
  };
  /* Which of `rows` the session list shows unread, through the core's unreadOf(), which takes one source and at most
     UNREAD_ASK of its conversations at a time. */
  const unreadOf = (rows) => {
    const api = host && host.api;
    const out = new Set();
    if (!api || typeof api.unreadOf !== 'function') return out;
    const bySource = new Map();
    for (const c of rows) if (c && c.sourceId && c.sessionId) (bySource.get(c.sourceId) || bySource.set(c.sourceId, []).get(c.sourceId)).push(c.sessionId);
    for (const [sourceId, ids] of bySource) {
      for (let i = 0; i < ids.length; i += UNREAD_ASK) {
        let got = [];
        try { got = api.unreadOf(sourceId, ids.slice(i, i + UNREAD_ASK)) || []; } catch (_) { got = []; }
        for (const id of got) { const k = keys.keyOf(sourceId, id); if (k) out.add(k); }
      }
    }
    return out;
  };
  /* The marks of the conversations whose changes overlap now, read at each drawing from the files beside the table
     (overlap-marks.js), read again only when one changed. */
  const overlaps = () => { try { return svcDir() ? overlapMarks.read(svcDir()) : {}; } catch (_) { return {}; } };
  const lang = () => { try { return overlapText.langOf(vscode.env && vscode.env.language); } catch (_) { return 'en'; } };
  const m = () => model(service(), front(), { windows: windows(), isOpen, planOf: (file) => (file ? notices.planOf(file) : null),
    canStop: (sourceId) => processStop.available(sourceId), subject, unreadOf, overlaps: overlaps(), lang: lang() });
  const paint = () => {
    if (!view || !view.visible) return;
    const html = body(m());
    if (shown === null) {
      view.webview.html = shell(html, crypto.randomBytes(16).toString('hex'), view.webview.cspSource);
      shown = html;
    } else if (html !== shown) {
      shown = html;
      view.webview.postMessage({ type: 'body', html });
    }
  };
  const act = async (msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'subject') {
      subject = typeof msg.key === 'string' ? keys.managedId(msg.key) : '';
      shown = shown === null ? null : '';
      paint();
      return;
    }
    const svc = service();
    if (!svc) return;
    /* What the panel shows, and the supervisor its ticks go to: the one chosen under Supervisor or the one in front. */
    const cur = m();
    const me = cur.front ? cur.front.key : '';
    if (!me || cur.why === 'none' || cur.why === 'cannot') return;
    const rows = cur.groups.flatMap((g) => g.rows);
    if (msg.type === 'open' && typeof msg.key === 'string') {
      /* A row, a supervisor its eye lists, a conversation its overlap mark names, or one that manages the conversation in
         front. */
      const named = rows.find((r) => r.key === msg.key) || rows.flatMap((r) => r.eyes).find((e) => e.key === msg.key)
        || rows.flatMap((r) => r.overlaps || []).find((e) => e.key === msg.key)
        || (cur.ledBy ? [cur.ledBy.lead].concat(cur.ledBy.observers).filter(Boolean).find((e) => e.key === msg.key) : null);
      const p = keys.parse(msg.key);
      if (p && named) await Promise.resolve(vscode.commands.executeCommand('agentTower.openConversation', { sourceId: p.sourceId, sessionId: p.sessionId, title: named.title || named.name || '' })).catch(() => {});
      return;
    }
    if (msg.type === 'reload') { await Promise.resolve(vscode.commands.executeCommand('workbench.action.reloadWindow')).catch(() => {}); return; }
    /* Stop the old process of a conversation two or more processes run. */
    if (msg.type === 'stopOld' && typeof msg.key === 'string') {
      const row = rows.find((r) => r.key === msg.key), p = keys.parse(msg.key);
      if (!row || !row.old || !row.stoppable || !p) return;
      const r = await processStop.stop(p.sessionId, row.old, p.sourceId);
      if (!r.stopped) noticeTime.warning(vscode, `The old process of "${row.title}" was not stopped: ${r.reason}.`);
      else if (svc && typeof svc.leadOf === 'function') await processStop.tellAbout('button', { key: row.key, title: row.title, proc: row.old,
        windows: windows(), work: r.work, inbox: r.inbox, leadOf: svc.leadOf, tell: svc.tell, send: svc.send });
      shown = shown === null ? null : '';
      paint();
      return;
    }
    /* Archive closed plan rows: the core's agentTower.archiveClosedRows on the plans of every conversation on the list, those
       it names and, with All on, those ticked here, and it says what came of them. Nothing of the list changes, so
       this goes on where the list cannot be saved. */
    if (msg.type === 'archivePlans') {
      const t = svc.state().table[me];
      const named = [...new Set((t && Array.isArray(t.manages) ? t.manages : []).concat(rows.filter((r) => r.ticked).map((r) => r.key)))];
      const list = named.map((k) => keys.parse(k)).filter(Boolean).map((p) => ({ sourceId: p.sourceId, sessionId: p.sessionId }));
      if (list.length) {
        await Promise.resolve(vscode.commands.executeCommand('agentTower.archiveClosedRows', { conversations: list }))
          .catch((e) => say(`supervisor panel: archive closed rows: ${(e && e.message) || e}`));
      }
      return;
    }
    /* Nothing changes the list of a conversation another supervisor manages, nor one this window cannot save. */
    if (cur.why === 'managed' || cur.stale) return;
    /* The service's panel calls answer at once in a window that keeps the supervisors, and as a promise when the
       conversation host keeps them (src/supervisors/window.js). */
    if (msg.type === 'tick' && typeof msg.key === 'string') {
      const r = await svc.panel.tick(me, msg.key, msg.on === true);
      if (r && (r.outcome === 'full' || r.outcome === 'failed')) noticeTime.info(vscode, `Not ticked: ${r.reason}.`);
    } else if (msg.type === 'group' && typeof msg.key === 'string') {
      const g = cur.groups.find((x) => x.key === msg.key);
      const free = g ? g.rows.filter((r) => !r.supervisor) : [];
      if (msg.on === true) await svc.panel.selectAll(me, free.filter((r) => !r.ticked).map((r) => r.key));
      else for (const r of free.filter((x) => x.ticked)) await svc.panel.tick(me, r.key, false);
    } else if (msg.type === 'switch' && (msg.which === 'all' || msg.which === 'new')) await svc.panel.setSwitch(me, msg.which, msg.on === true);
    /* Select all ticks the rows listed, which are the open ones. */
    else if (msg.type === 'selectAll') {
      const r = await svc.panel.selectAll(me, rows.filter((x) => !x.supervisor).map((x) => x.key));
      if (r && r.outcome === 'full') noticeTime.info(vscode, `${r.left} not ticked: ${r.reason}.`);
    }
    else if (msg.type === 'clear') await svc.panel.clear(me);
    else if (msg.type === 'untickClosed') await svc.panel.untickClosed(me);
    else if (msg.type === 'lead' && typeof msg.key === 'string') {
      const row = rows.find((r) => r.key === msg.key);
      if (!row || row.pending) return;
      const front2 = cur.front.title || UNTITLED, title = row.title;
      const take = 'Take over';
      /* Titles of any length: the dialog keeps what fits on the screen (src/long-dialog.js). */
      const pick = await longDialog.ask(vscode, { message: `Have "${front2}" lead "${title}"? `
        + (row.lead ? `It is led by "${row.lead.name}" now; that one becomes an observer.` : 'No supervisor leads it now.'), buttons: [take] });
      if (pick === take) {
        const r = await svc.panel.leadFromHere(me, msg.key);
        if (r && r.outcome === 'pending') noticeTime.info(vscode, `"${row.lead ? row.lead.name : 'Its lead'}" hands "${title}" over first; the lead changes once its note is sent, or in 10 minutes.`);
        else if (r && r.outcome === 'refused') noticeTime.warning(vscode, `"${front2}" was not made the lead of "${title}": ${r.reason}.`);
      }
    }
    shown = shown === null ? null : '';
    paint();
  };
  const provider = {
    resolveWebviewView(v) {
      view = v;
      shown = null;
      v.webview.options = { enableScripts: true };
      v.webview.onDidReceiveMessage((msg) => { act(msg).catch((e) => say(`supervisor panel: ${(e && e.message) || e}`)); });
      v.onDidChangeVisibility(() => { shown = null; paint(); });
      v.onDidDispose(() => { view = null; });
      paint();
    },
  };
  let reg = null;
  try { reg = vscode.window.registerWebviewViewProvider(VIEW, provider, { webviewOptions: { retainContextWhenHidden: false } }); } catch (e) { say(`supervisor panel: ${(e && e.message) || e}`); }
  let tabs = null;
  try { tabs = vscode.window.tabGroups.onDidChangeTabs(() => paint()); } catch (_) { tabs = null; }
  return {
    paint, model: m, act,
    dispose() { if (reg) reg.dispose(); if (tabs) tabs.dispose(); view = null; },
  };
}

module.exports = { create, model, body, shell, VIEW, MAX_SUBJECTS, PLACEHOLDER };
