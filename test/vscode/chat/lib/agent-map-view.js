// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map as a view in the conversation's place (chat/media/agent-map-view.js), for test/vscode/chat/run.js on
 * the fake backend, on a Claude Code page (the stand-in claude program), a Codex page (the stand-in app-server) and an
 * OpenCode page. Each page is given a view of its own with a permission request waiting in it, an agent map (two
 * subagents of one title, a background command, a scheduled prompt) and links to other conversations (a lead
 * supervisor that relays, an observer, a conversation that waits on this one and one it waits on in turn, three rows
 * waiting on the user, one on a conversation the plan does not name, one on another row, one on someone else and one on
 * CI, each of the last two with a note). On the Claude Code page the chips of those two waits list on hover the row that
 * waits on each, with its note, in the page's own tip, which the picture of that hover shows.
 *
 * On each page: the tool bar has no agent map button of its own (no #mapBtn), as the Claude Code panel's has none; the
 * pill under the box shows the view and, clicked again, the conversation; Back to conversation and Esc out of the box
 * show the conversation again too. While the view shows, the pill says it is pressed and looks it: it looks otherwise
 * than it does back on the conversation (its colour), with the pointer off it; not pressed, it is framed as a
 * button. The view's buttons, Back to conversation, the switch between the picture and the tables (two cells in one
 * frame, the one showing pressed) and Dependencies, are a column where the conversation's rail stands, at the left of
 * the scroll bar that runs down the view's right edge as the log's does, its middle and its right edge the rail's within
 * 1 px as the page turns from the conversation to the view, evenly spaced, clear of every card, line, bar and the
 * legend, at the page's width, about a side bar's width, 262px and
 * beside the details of an item; Dependencies opens the dependency graph's tab, with this conversation's card
 * selected where the graph draws it, and with that tab closed the conversation's tab shows the view again. While the view shows, the
 * log is covered, the message box stays, and the line at the top counts the request waiting; its Answer shows the
 * conversation at the request, whose card takes an answer. A Codex page puts a waiting request in the message box's
 * place, with the box's buttons and the pill: there the view keeps Back to conversation and the line leading to the
 * request, and the pill is tried with the turn ended. The view is read for being laid out cleanly, not for
 * pixels: every card's and chip's words inside its frame, no two frames overlapping, the cards of a column at one left
 * edge and one width, no line running over a card or chip it does not join; the switch's Table shows the map's tables in
 * the picture's place and its Graph the picture again; and
 * view, a click on a subagent's card its details beside the picture. Read in a dark and a light theme, and with the
 * page about as narrow as a side bar. Graph and Table switched back and forth leave the column's buttons where they
 * were, to within 1 px: at the page's width, about a side bar's width and 262px, with many of everything and with
 * nothing to list, without links (Dependencies hidden), with the dependency graph's tab open, and entered by the pill
 * again.
 *
 * On the Claude Code page also: a map and links with more of everything than the picture once drew of each (MANY: more
 * than six conversations in a section, twelve rows, ten pieces of work started here): every conversation, row, piece of
 * work and timer is drawn, every section has its heading and no chip counts what is not drawn, laid out as cleanly;
 * as tables, nine of them with a row for each item, a subagent's row with its Stop agent and its details shown beside
 * the tables on a click.
 *
 * On the OpenCode page also: the view kept for the conversation, shown again when its tab is closed and the
 * conversation opened again, and after a reload of the window, the pill pressed then too. The theme,
 * the editor layout and the tabs are put back.
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const MV = require(path.join(ROOT, 'chat', 'media', 'agent-map-view.js'));
const common = require('./t3-replies-common');
const CTR = require('./cx-timeline-rows');
const { widthTo } = require('./editor-room');
const { ownTabsClosed } = require('./own-tabs');

const EDITOR = '#workbench\\.parts\\.editor';
const AUX = '#workbench\\.parts\\.auxiliarybar';
/* The engine of each agent's page, by the name the page's body carries (data-agent). */
const ENGINE_OF = { 'Claude Code': 'claude', Codex: 'codex', OpenCode: 'opencode', Antigravity: 'antigravity' };
const DG_TAB = 'Conversation dependencies';
/* The pill under the message box, the way into the view. */
const PILL = '#background > summary';
const THEMES = [['Default Dark Modern', 'dark'], ['Default Light Modern', 'light']];
/* About a side bar's width. */
const NARROW = 420;
/* The narrowest page the column of the view's buttons is read at. */
const TIGHT = 262;

/* Requests given so far: each view with one names a new one, which no earlier answer has settled. */
let asked = 0;
/* A view whose last turn waits for a permission to run a command, or with `ask` false, whose turn ran it and ended. */
function viewWithRequest(engine, ask = true) {
  const now = Date.now();
  const bash = engine === 'claude' ? 'Bash' : 'bash';
  const n = ++asked;
  const ev = [
    { type: 'userMessage', text: 'Run the tests and tell me what failed.', at: now - 60000 },
    { type: 'turnStart', turnId: `am-${n}`, at: now - 60000 },
    { type: 'toolCall', id: `am-call-${n}`, name: bash, input: { command: 'npm test', description: 'Run the tests' }, at: now - 59000 },
    ...(ask ? [{ type: 'permission', requestId: `am-req-${n}`, toolId: `am-call-${n}`, at: now - 58000, request: { kind: 'command', tool: bash, command: 'npm test', summary: 'Run the tests' } }]
      : [{ type: 'toolResult', id: `am-call-${n}`, content: 'All tests passed.', isError: false, at: now - 58000 }, { type: 'turnEnd', turnId: `am-${n}`, reason: 'endTurn', at: now - 57000 }]),
  ];
  return vm.toView(vm.reduceAll(ev, vm.reduce(vm.initialState(), { type: 'ui.agent', engine }), now));
}
/* The map and the links each page is given. */
function mapOf(engine) {
  const now = Date.now();
  const sub = (i, title) => (engine === 'codex'
    ? { key: `subagent:0:t-sub${i}`, kind: 'subagent', id: `t-sub${i}`, title, dot: 'working', source: 'codex', lastActiveMs: now, startMs: now - 120000 }
    : { key: `subagent:0:sub${i}`, kind: 'subagent', id: `sub${i}`, pid: 0, command: '', title, startMs: now - 120000, stop: 'engine' });
  return { type: 'agentMap', shown: true, me: { title: 'Agent map view', dot: 'waiting' }, subagents: [sub(1, 'Explore the parser'), sub(2, 'Explore the parser')],
    background: [{ key: 'command:0:am-bg', kind: 'command', id: 'am-bg', pid: 0, command: 'npm run watch', title: '', startMs: now - 300000, stop: '' }],
    detached: [], runs: [], scheduled: engine === 'claude' ? [{ key: 'scheduled:0:am-cron', kind: 'scheduled', id: 'am-cron', prompt: 'Look at the CI run again', cron: '*/20 * * * *', recurring: true, armed: true }] : [],
    now };
}
/* How many of each the map and links of manyMap() and manyLinks() hold. */
const MANY = { supervisors: 3, waiting: 8, messages: 3, manages: 9, rows: 16, subagents: 12, background: 4, timers: 11 };
function manyMap() {
  const now = Date.now();
  return { type: 'agentMap', shown: true, me: { title: 'Agent map view', dot: 'working' },
    subagents: Array.from({ length: MANY.subagents }, (_, i) => ({ key: `subagent:0:many${i}`, kind: 'subagent', id: `many${i}`, pid: 0, command: '', title: `Survey part ${i + 1}`, startMs: now - (i + 1) * 60000, stop: 'engine' })),
    background: Array.from({ length: MANY.background }, (_, i) => ({ key: `command:0:many-bg${i}`, kind: 'command', id: `many-bg${i}`, pid: 0, command: `npm run watch:${i + 1}`, title: '', startMs: now - 300000, stop: '' })),
    detached: [], runs: [],
    scheduled: Array.from({ length: MANY.timers }, (_, i) => ({ key: `scheduled:0:many-cron${i}`, kind: 'scheduled', id: `many-cron${i}`, prompt: `Check build ${i + 1}`, cron: '*/20 * * * *', recurring: true, armed: true })),
    now };
}
function manyLinks() {
  const conv = (tag, i, title) => ({ key: `codex:many-${tag}${i}`, sourceId: 'codex', sessionId: `many-${tag}${i}`, title, where: { kind: 'background' } });
  const managed = (i) => conv('man', i, `Managed ${i + 1}`);
  return {
    key: 'test:agent-map-view', title: 'Agent map view',
    supervisors: Array.from({ length: MANY.supervisors }, (_, i) => ({ ...conv('sup', i, `Supervisor ${i + 1}`), lead: i === 0 })),
    manages: Array.from({ length: MANY.manages }, (_, i) => ({ ...managed(i), lead: true })),
    /* A row in four is doing, one waits on the user, two on a conversation it manages. */
    rows: Array.from({ length: MANY.rows }, (_, i) => {
      const row = { number: String(i + 1), title: `Row ${i + 1} of the plan` };
      if (i % 4 === 0) return { ...row, state: 'doing' };
      if (i % 4 === 1) return { ...row, state: 'waiting', waitingOn: 'user', question: `Question ${i + 1}?` };
      return { ...row, state: 'waiting', waitingOn: 'session', awaits: { kind: 'session', ...managed(i % MANY.manages) } };
    }),
    waitedBy: Array.from({ length: MANY.waiting }, (_, i) => ({ ...conv('wait', i, `Waiting ${i + 1}`), rows: [{ number: '1', title: 'Take the map' }] })),
    relays: Array.from({ length: MANY.messages }, (_, i) => ({ ...conv('msg', i, `Peer ${i + 1}`), direction: i % 2 ? 'out' : 'in', count: i + 2 })),
    talks: [],
  };
}

const LINKS = {
  key: 'test:agent-map-view', title: 'Agent map view',
  supervisors: [
    { key: 'claude-code:aaaa0001-0000-4000-8000-000000000001', sourceId: 'claude-code', sessionId: 'aaaa0001-0000-4000-8000-000000000001', title: 'Plugin supervisor', lead: true, where: { kind: 'window', label: 'tower [SSH: dev]' } },
    { key: 'codex:t-observer', sourceId: 'codex', sessionId: 't-observer', title: 'Release watcher', lead: false, where: { kind: 'background' } },
  ],
  manages: [],
  rows: [
    { number: '1', title: 'Lay out the cards', state: 'doing' },
    { number: '2', title: 'Pick the colour of a mutual wait', state: 'waiting', waitingOn: 'user', question: 'Red or orange?' },
    { number: '3', title: 'Merge the page half', state: 'waiting', waitingOn: 'session',
      awaits: { kind: 'session', key: 'opencode:ses_amint', sourceId: 'opencode', sessionId: 'ses_amint', title: 'Integration', where: { kind: 'background' }, mutual: true } },
    { number: '4', title: 'Name the map button', state: 'waiting', waitingOn: 'user', question: 'Agent map or Map?' },
    { number: '5', title: 'Wait for a reviewer', state: 'waiting', waitingOn: 'session' },
    { number: '6', title: 'Keep the legend short', state: 'waiting', waitingOn: 'user', question: 'One line or two?' },
    { number: '7', title: 'Shots after the layout', state: 'waiting', waitingOn: 'other', awaits: { kind: 'row', row: '1', title: 'Lay out the cards', state: '' } },
    { number: '8', title: 'Review the docs', state: 'waiting', waitingOn: 'someone', note: 'the docs owner' },
    { number: '9', title: 'Wait for the nightly build', state: 'waiting', waitingOn: 'build', note: 'the nightly run' },
  ],
  waitedBy: [{ key: 'opencode:ses_amint', sourceId: 'opencode', sessionId: 'ses_amint', title: 'Integration', where: { kind: 'background' }, rows: [{ number: '4', title: 'Take the map' }, { number: '5', title: 'Pack the trial' }] }],
  relays: [{ key: 'claude-code:aaaa0001-0000-4000-8000-000000000001', sourceId: 'claude-code', sessionId: 'aaaa0001-0000-4000-8000-000000000001', title: 'Plugin supervisor', direction: 'in', count: 3 }],
  talks: [],
};

/* The hovers of the chips of rows 8 and 9, which wait on no conversation (agent-map-graph.js). */
const WAIT_SOMEONE = '8. Review the docs · the docs owner';
const WAIT_BUILD = '9. Wait for the nightly build · the nightly run';

/* Gives page `f` its view, map and links; the view's turn waits for a request unless `ask` is false. */
async function feed(f, engine, ask = true) {
  const v = viewWithRequest(engine, ask);
  await f.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
  await f.evaluate((m) => window.postMessage(m, '*'), mapOf(engine));
  await f.evaluate((l) => window.postMessage({ type: 'agentLinks', links: l, off: false, now: Date.now() }, '*'), LINKS);
}

/* Gives the page its view, map and links until the view draws them, with the request counted at its top (or its card
   over the message box) or, with `ask` false, none: the extension sends a page its own map and links as they change,
   which can come after ours, and a reading taken as soon as they are posted may still be the page before them.
   Resolves to the view's reading, or null. */
async function fed(f, engine, when, ask = true) {
  const asking = (x) => (ask ? /1 request waits/.test(x.asks) || (!!x.request && x.request.docked) : !x.request);
  for (let i = 0; i < 5; i++) {
    await feed(f, engine, ask);
    const r = await when((x) => x.on && x.view && !x.log && x.things.length >= 10 && asking(x), 4000);
    if (r) return r;
  }
  return null;
}

/* In the page: whether the view shows, and how its picture is laid out. */
function readView() {
  const R = (n) => { const r = n.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
  const view = document.getElementById('mapView');
  /* Shown to the user: laid out, and not covered by the view, which makes what it covers inert. */
  const shown = (n) => !!n && !n.hidden && !n.inert && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
  const svg = view ? view.querySelector('.mv-canvas > svg') : null;
  const things = svg ? [...svg.querySelectorAll('[data-key]')].map((g) => {
    const frame = g.querySelector('.gc-frame');
    const words = [...g.querySelectorAll('text')].filter((t) => !t.closest('title')).map((t) => ({ text: t.textContent, box: R(t) }));
    return { key: g.dataset.key, kind: g.classList.contains('gc-chip') ? 'chip' : 'card', frame: frame ? R(frame) : null, words };
  }) : [];
  /* Each line as points along it, in the page's pixels. */
  const lines = svg ? [...svg.querySelectorAll('.am-lines path.gc-edge')].map((p) => {
    const len = p.getTotalLength();
    const m = p.getScreenCTM();
    const pts = [];
    const n = Math.max(8, Math.ceil(len / 4));
    for (let i = 0; i <= n; i++) { const q = p.getPointAtLength((len * i) / n); const s = new DOMPoint(q.x, q.y).matrixTransform(m); pts.push([s.x, s.y]); }
    return { from: p.dataset.from || '', to: p.dataset.to || '', pts };
  }) : [];
  const asks = view ? view.querySelector('.mv-asks') : null;
  const b = document.querySelector('#background > summary');
  return {
    mapBtn: !!document.getElementById('mapBtn'),
    on: document.body.classList.contains('map-view'), view: shown(view), log: shown(document.getElementById('log')), box: shown(document.getElementById('input')),
    pressed: b ? b.getAttribute('aria-pressed') : null, things, lines, heads: svg ? [...svg.querySelectorAll('.am-head')].map((t) => t.textContent) : [],
    asks: asks && !asks.hidden ? asks.textContent : '',
    /* The tables while they show in the picture's place: each one's key, heading, columns and rows (their words), its
       narrowest column's width, and whether the picture is out of sight meanwhile. */
    tables: shown(view && view.querySelector('.mv-tables')) ? [...view.querySelectorAll('.mv-table-sec')].map((sec) => ({ key: sec.dataset.table,
      head: (sec.querySelector('.mv-table-head') || {}).textContent || '', cols: [...sec.querySelectorAll('thead th')].map((th) => th.textContent),
      narrow: Math.min(...[...sec.querySelectorAll('thead th')].map((th) => Math.round(th.getBoundingClientRect().width))),
      rows: [...sec.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent)), box: R(sec) })) : null,
    canvas: shown(view && view.querySelector('.mv-canvas')),
    back: shown(view && view.querySelector('.mv-side .mv-back')), legend: view ? view.querySelectorAll('.gc-legend-item').length : 0,
    dialog: (() => { const bg = document.getElementById('background'); const d = bg && bg.querySelector('.map-dialog'); return bg && bg.open && d ? { box: R(d), pane: document.body.classList.contains('map-pane') } : null; })(),
    vw: document.documentElement.clientWidth, theme: (document.body.className.match(/vscode-(dark|light)/) || [])[1] || '',
    /* The request's card: in the log, or over the message box where a page docks it; whether it is in sight, and
       whether it took an answer (its buttons then disabled). */
    request: (() => { const c = document.querySelector('#log > .permission:not(.settled)') || [...document.querySelectorAll('.permission:not(.settled)')].find((x) => !x.closest('#log'));
      if (!c) return null; const r = R(c); const btn = c.querySelector('button[data-decision]');
      const top = btn ? document.elementFromPoint(R(btn).left + R(btn).width / 2, R(btn).top + R(btn).height / 2) : null;
      return { docked: !c.closest('#log'), inView: r.top >= 0 && r.bottom <= innerHeight + 1 && r.height > 0, answered: !!btn && btn.disabled, reachable: !!top && (top === btn || btn.contains(top)) }; })(),
  };
}

/* In the page: the way into the view, whether it says it is pressed and how it looks: its fill, ink and opacity. The
   pill's look is the pill's own (#background), its words and its pressed state on the summary it holds. `mapBtn`:
   whether the page has an agent map button of its own, which it should not. */
function readEntries() {
  const look = (n) => { const cs = getComputedStyle(n); const mark = n.querySelector('.codicon');
    return { bg: cs.backgroundColor, color: cs.color, opacity: cs.opacity, mark: mark ? getComputedStyle(mark).opacity : '', edge: parseFloat(cs.borderTopWidth) > 0 ? cs.borderTopColor : '' }; };
  const bg = document.getElementById('background');
  const sum = bg && bg.querySelector(':scope > summary');
  return {
    mapBtn: !!document.getElementById('mapBtn'),
    pill: bg && sum ? Object.assign(look(bg), { pressed: sum.getAttribute('aria-pressed'), role: sum.getAttribute('role'), shown: !bg.hidden && bg.getClientRects().length > 0 }) : null,
  };
}
/* Whether a reading of the pill is framed: a fill or an edge that is not transparent. */
const CLEAR = /^(rgba\(0, 0, 0, 0\)|transparent|)$/;
const framed = (x) => !!x && (!CLEAR.test(x.bg) || !CLEAR.test(x.edge));
/* Whether two readings of the way into the view look different. */
const differs = (a, b) => !!a && !!b && (a.bg !== b.bg || a.color !== b.color || a.opacity !== b.opacity || a.mark !== b.mark);
/* In the page: the column of the view's buttons at the right of the picture, each button's kind, name, hover, mark and
   box (null while it does not show), and the boxes it keeps clear of: the view's, the canvas's, the bar at the top,
   the line of the requests, the legend, the bar of the message box and the details beside the picture. */
function readSide() {
  const R = (n) => { if (!n || n.hidden || !n.getClientRects().length) return null; const r = n.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
  const view = document.getElementById('mapView');
  const side = view && view.querySelector('.mv-side');
  if (!side) return null;
  const bg = document.getElementById('background');
  const dialog = bg && bg.open ? bg.querySelector('.map-dialog') : null;
  /* The canvas or the tables, whichever shows: its box, the width of its scroll bar's room down its right side, and the
     room it keeps for the picture or the rows, its box less that and its own right padding. */
  const scrollerOf = (n) => {
    const box = R(n);
    if (!box) return null;
    const gutter = n.offsetWidth - n.clientWidth - (parseFloat(getComputedStyle(n).borderLeftWidth) || 0) - (parseFloat(getComputedStyle(n).borderRightWidth) || 0);
    const room = { ...box, right: box.right - gutter - (parseFloat(getComputedStyle(n).paddingRight) || 0) };
    room.width = room.right - room.left;
    return { box, gutter, room };
  };
  /* The conversation's rail, hidden but laid out while the view shows (agent-map-view.css), or null where the page
     does not draw it at rest: a page that has none, a rail hidden for want of room over an open request (rail-over.js
     rail-by), and a page of the panel's look 400px wide or narrower, which draws it only while it is in use
     (claude-row-look.css). */
  const railEl = document.getElementById('rail');
  const peeks = document.body.dataset.look === 'panel' && window.matchMedia('(max-width: 400px)').matches;
  const rail = railEl && !railEl.hidden && railEl.getClientRects().length && !railEl.classList.contains('rail-by') && !peeks ? railEl.getBoundingClientRect() : null;
  return {
    log: R(document.getElementById('log')),
    scroller: scrollerOf(view.querySelector('.mv-canvas')) || scrollerOf(view.querySelector('.mv-tables')),
    rail: rail ? { left: rail.left, right: rail.right, top: rail.top, bottom: rail.bottom, mid: rail.top + rail.height / 2 } : null,
    /* A Claude Code or OpenCode page draws a button's tip itself while the pointer or a click holds it, its title
       kept in data-tip meanwhile (chat/media/claude-page-tip.js): the hover is either. */
    buttons: [...side.querySelectorAll('button')].map((b) => ({ kind: [...b.classList].filter((c) => c !== 'mv-side-btn' && c !== 'mv-mode-cell').pop() || '', name: b.getAttribute('aria-label') || '', tip: b.title || b.getAttribute('data-tip') || '',
      mark: !!b.querySelector('.codicon'), box: R(b), pressed: b.getAttribute('aria-pressed'), ground: getComputedStyle(b).backgroundColor })),
    modes: R(view.querySelector('.mv-side .mv-mode')),
    modesGround: (() => { const m = view.querySelector('.mv-side .mv-mode'); return m ? getComputedStyle(m).backgroundColor : ''; })(),
    up: side.classList.contains('mv-side-up'), over: view.classList.contains('mv-side-over'), title: R(view.querySelector('.mv-title')), all: R(view.querySelector('.mv-all')),
    side: R(side), view: R(view), canvas: R(view.querySelector('.mv-canvas')), head: R(view.querySelector('.mv-head')), asks: R(view.querySelector('.mv-asks')),
    legend: R(view.querySelector('.mv-legend')), bottom: R(document.getElementById('bottom')), pane: document.body.classList.contains('map-pane') ? R(dialog) : null,
  };
}
/* In the page, with the conversation showing: the rail's middle and its right edge, whether it is drawn (shown, not
   faded out as a narrow page's rail is at rest, not hidden for want of room), and the log's right edge and the width of
   its scroll bar's room; null on a page that draws no rail. */
function readRail() {
  const rail = document.getElementById('rail');
  if (!rail || rail.hidden || !rail.getClientRects().length) return null;
  const r = rail.getBoundingClientRect();
  const log = document.getElementById('log');
  const l = log ? log.getBoundingClientRect() : null;
  const cs = getComputedStyle(rail);
  return { mid: r.top + r.height / 2, right: r.right, drawn: cs.visibility === 'visible' && parseFloat(cs.opacity) > 0 && !rail.classList.contains('rail-by')
    && document.body.classList.contains('map-view') === false,
    log: l ? { right: l.right, gutter: log.offsetWidth - log.clientWidth } : null };
}
/* Where the column and the rail were read, for the window's results (map-side-align.json): each reading's page, what
   showed, the view's width and the column's, the rail's and the scroll area's edges and middles. */
const ALIGN = [];
const alignRow = (label, at, s) => {
  if (!s || !s.side || !s.view) return;
  const shown = s.buttons.filter((b) => b.box);
  const mid = shown.length ? (Math.min(...shown.map((b) => b.box.top)) + Math.max(...shown.map((b) => b.box.bottom))) / 2 : null;
  const r1 = (v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v);
  ALIGN.push({ page: label, at, up: s.up, view: { width: r1(s.view.width), right: r1(s.view.right) }, column: { right: r1(s.side.right), mid: r1(mid) },
    rail: s.rail ? { right: r1(s.rail.right), mid: r1(s.rail.mid) } : null, scroll: s.scroller ? { right: r1(s.scroller.box.right), gutter: r1(s.scroller.gutter) } : null });
};

/* What is wrong with the view's buttons `s` (readSide) over the view `r` (readView), as sentences: Back to
   conversation, the switch's Graph and Table and Dependencies shown in that order, each with its mark, name and hover,
   one of the switch's two cells pressed, Back to conversation, the switch's frame and Dependencies one gap apart. In a
   view SIDE_MIN wide or wider, a column of 32px buttons where the conversation's rail stands: the canvas or the
   tables running to the view's right edge, where their scroll bar is, as the log's is; the column at that scroll bar's
   left, ending where the rail ends where the view reaches the log's right edge, its middle at the rail's kept 4px clear
   of the bar at the top and of the view's foot (halfway down the view under that bar on a page showing no rail), clear
   of that bar, the switch's cells one over the other in a frame as wide as a button; narrower,
   26px buttons at the right end of that bar, clear of its title and Show ended, the cells side by side in a frame as
   high as one, and the canvas or the tables still running to the view's right edge. Clear, either way, of the room the
   canvas keeps for the picture, every card and line, the line of the requests, the legend, the message box's bar and
   the details beside the picture; a column at the rail's place in a view narrower than SIDE_MIN stands over the
   picture's right edge instead, which keeps no room for it, and is checked clear of the rest. */
/* Whether the view of reading `s` (readSide) ends at the log's right edge, where the rail stands. */
const reachesLog = (s) => !!s.log && Math.abs(s.view.right - s.log.right) <= 1;
/* What the column keeps clear of the bar at the top and of the view's foot: the 4px the rail keeps clear of the log's
   top. */
const SIDE_EDGE = 4;
/* Where the column's middle should be in the view of reading `s`: the rail's, kept SIDE_EDGE clear of the bar at the
   top and of the view's foot; halfway down the room under that bar on a page showing no rail, or where that room is too
   low for the column and those edges. */
function middleWanted(s) {
  const centre = (s.head.bottom + s.view.bottom) / 2;
  if (!s.rail) return centre;
  const half = s.side.height / 2;
  const lo = s.head.bottom + SIDE_EDGE + half, hi = s.view.bottom - SIDE_EDGE - half;
  return lo > hi ? centre : Math.min(Math.max(s.rail.mid, lo), hi);
}
function sideFaults(s, r) {
  if (!s || !s.side || !s.view) return ['the view has no column of buttons'];
  const out = [];
  /* Up in the bar only in a view narrower than SIDE_MIN of a page that draws no rail at rest. */
  const up = s.view.width < MV.SIDE_MIN && !s.rail;
  const size = up ? 26 : 32;
  if (s.up !== up) out.push(`in a view ${s.view.width}px wide of a page that draws ${s.rail ? 'its rail' : 'no rail'} at rest, the buttons are not ${up ? 'in the bar at the top' : 'beside the picture'}`);
  /* Narrower than SIDE_MIN, a column at the rail's place stands over the picture's right edge, the canvas keeping no
     room for it: cards and lines may pass under it there, as they do under the rail in the conversation. */
  const over = !up && s.view.width < MV.SIDE_MIN;
  if (!up && !!s.over !== over) out.push(`in a view ${s.view.width}px wide the column ${over ? 'does not stand' : 'stands'} over the picture's right edge`);
  const overPicture = over && !!s.canvas;
  /* Over the picture, nothing of it shows through the buttons: Back to conversation, Dependencies and the switch's frame
     are each on a ground with no transparency. */
  const opaque = (c) => { const m = /^rgba?\(([^)]*)\)$/.exec(String(c || '').trim()); if (!m) return false; const p = m[1].split(/[\s,/]+/).filter(Boolean); return p.length < 4 || Number(p[3]) >= 1; };
  if (overPicture) {
    for (const b of s.buttons.filter((x) => x.box && (x.kind === 'mv-back' || x.kind === 'mv-graph'))) if (!opaque(b.ground)) out.push(`over the picture, ${b.kind}'s ground is ${b.ground}, which the picture shows through`);
    if (s.modes && !opaque(s.modesGround)) out.push(`over the picture, the switch's frame's ground is ${s.modesGround}, which the picture shows through`);
  }
  const shown = s.buttons.filter((b) => b.box);
  const kinds = shown.map((b) => b.kind).join(', ');
  if (kinds !== 'mv-back, mv-mode-graph, mv-mode-table, mv-graph') out.push(`the column shows ${kinds || 'nothing'}, not Back to conversation, Graph and Table, and Dependencies`);
  const cells = shown.filter((b) => /^mv-mode-/.test(b.kind));
  if (cells.filter((b) => b.pressed === 'true').length !== 1) out.push(`not one of the switch's cells is pressed: ${cells.map((b) => `${b.kind} ${b.pressed}`).join(', ')}`);
  if (cells.length === 2 && s.modes) {
    const [a, b] = cells.map((c) => c.box);
    const inFrame = cells.every((c) => c.box.left >= s.modes.left - 0.5 && c.box.right <= s.modes.right + 0.5 && c.box.top >= s.modes.top - 0.5 && c.box.bottom <= s.modes.bottom + 0.5);
    if (!inFrame) out.push('the switch\'s cells are not inside its frame');
    if (up ? !(Math.abs(a.top - b.top) < 1 && b.left >= a.right - 0.5) : !(Math.abs(a.left - b.left) < 1 && b.top >= a.bottom - 0.5)) out.push(`the switch's cells are not ${up ? 'side by side' : 'one over the other'}`);
    if (Math.abs((up ? s.modes.height : s.modes.width) - size) > 0.6) out.push(`the switch's frame is ${up ? s.modes.height : s.modes.width}px ${up ? 'high' : 'wide'}, not ${size}px as a button`);
  } else if (!s.modes) out.push('the switch has no frame');
  const meets = (a, b) => !!a && !!b && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
  const inside = (a, b) => !!a && !!b && a.left >= b.left - 0.5 && a.right <= b.right + 0.5 && a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5;
  const sc = s.scroller;
  if (sc && Math.abs(sc.box.right - s.view.right) > 1) out.push(`the picture's or the tables' scroll area ends at ${sc.box.right}, not at the view's right edge, ${s.view.right}, where its scroll bar runs as the log's does`);
  if (up) {
    if (!inside(s.side, s.head)) out.push('the buttons run out of the bar at the top');
    if (s.head && Math.abs(s.side.right - (s.head.right - 12)) > 1) out.push(`the buttons end at ${s.side.right}, not at the bar's right end, ${s.head.right - 12}`);
  } else {
    const barLeft = sc ? sc.box.right - sc.gutter : s.view.right;
    if (Math.abs(s.side.right - barLeft) > 1) out.push(`the column ends at ${s.side.right}, not at the left of the scroll bar, ${barLeft}`);
    /* Where the view reaches the log's right edge, as the rail does: beside the details of an item it ends at the pane. */
    if (s.rail && reachesLog(s) && Math.abs(s.side.right - s.rail.right) > 1) out.push(`the column ends at ${s.side.right}, not where the conversation's rail ends, ${s.rail.right}`);
    if (shown.length && s.head) {
      const mid = (Math.min(...shown.map((b) => b.box.top)) + Math.max(...shown.map((b) => b.box.bottom))) / 2;
      const want = middleWanted(s);
      if (Math.abs(mid - want) > 1) out.push(`the buttons' middle is at ${mid}, not ${s.rail ? 'the rail\'s, kept 4px clear of the bar at the top and of the view\'s foot' : 'halfway down the view under its bar'}, ${want}`);
    }
  }
  /* Back to conversation, the switch's frame and Dependencies (where it shows), in their order down the column or
     along the bar: one gap between each two. */
  const parts = [(shown.find((b) => b.kind === 'mv-back') || {}).box, s.modes, (shown.find((b) => b.kind === 'mv-graph') || {}).box].filter(Boolean);
  const gaps = parts.slice(1).map((b, i) => Math.round((up ? b.left - parts[i].right : b.top - parts[i].bottom) * 10) / 10);
  if (gaps.some((g) => g < 2)) out.push(`the column's buttons touch or overlap: gaps ${gaps.join(', ')}px`);
  if (gaps.length > 1 && Math.max(...gaps) - Math.min(...gaps) > 1) out.push(`the gaps between the column's buttons are ${gaps.join(', ')}px, not one size`);
  for (const b of shown) {
    const box = b.box;
    /* A cell of the switch is a button's size within the frame's 1px edge. */
    const want = /^mv-mode-/.test(b.kind) ? size - 2 : size;
    if (Math.abs(box.width - want) > 0.6 || Math.abs(box.height - want) > 0.6) out.push(`${b.kind} is ${box.width} by ${box.height}, not ${want}px square`);
    if (!b.mark || !b.name || !b.tip) out.push(`${b.kind} has no mark, name or hover`);
    if (box.left < s.view.left - 0.5 || box.right > s.view.right + 0.5) out.push(`${b.kind} runs out of the view`);
    for (const [what, other] of [['the room the canvas or the tables keep for the picture or the rows', sc && !overPicture ? sc.room : null], ['the bar at the top', up ? null : s.head], ['the title', up ? s.title : null], ['Show ended', up ? s.all : null],
      ['the line of the requests', s.asks], ['the legend', s.legend], ['the message box\'s bar', s.bottom], ['the details beside the picture', s.pane]]) if (meets(box, other)) out.push(`${b.kind} overlaps ${what}`);
    if (overPicture) continue;
    for (const t of (r && r.things) || []) if (t.frame && meets(box, t.frame)) out.push(`${b.kind} overlaps the card ${t.key}`);
    for (const l of (r && r.lines) || []) if (l.pts.some(([x, y]) => x > box.left && x < box.right && y > box.top && y < box.bottom)) out.push(`a line ${l.from}>${l.to} runs under ${b.kind}`);
  }
  return out;
}

/* What is wrong with how the view is laid out, as sentences; none when it is clean. */
function faults(s) {
  const out = [];
  const inside = (a, f, by = 0.5) => a.left >= f.left - by && a.right <= f.right + by && a.top >= f.top - by && a.bottom <= f.bottom + by;
  const things = s.things.filter((t) => t.frame && t.frame.width > 0);
  for (const t of things) for (const w of t.words) if (w.text && !inside(w.box, t.frame)) out.push(`the words "${w.text}" of ${t.key} run out of its frame`);
  for (let i = 0; i < things.length; i++) for (let j = i + 1; j < things.length; j++) {
    const a = things[i].frame, b = things[j].frame;
    if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) out.push(`${things[i].key} and ${things[j].key} overlap`);
  }
  const cols = new Map();
  for (const t of things.filter((x) => x.kind === 'card')) {
    const k = Math.round(t.frame.left / 4);
    if (!cols.has(k)) cols.set(k, []);
    cols.get(k).push(t.frame);
  }
  for (const list of cols.values()) if (list.some((f) => Math.abs(f.left - list[0].left) > 0.5 || Math.abs(f.width - list[0].width) > 0.5)) out.push('the cards of a column are not at one left edge and one width');
  for (const line of s.lines) {
    for (const t of things) {
      if (t.key === line.from || t.key === line.to) continue;
      const f = t.frame;
      const hit = line.pts.find(([x, y]) => x > f.left + 1.5 && x < f.right - 1.5 && y > f.top + 1.5 && y < f.bottom - 1.5);
      if (hit) { out.push(`a line ${line.from}>${line.to} runs over ${t.key}`); break; }
    }
  }
  return out;
}

/* The pictures of the view, each named where it is taken so that the feature lists find them. */
function pictureOf(shot, name, opts) {
  switch (name) {
    case 'agent-map-view-01-claude-dark': return shot('agent-map-view-01-claude-dark', opts);
    case 'agent-map-view-02-claude-light': return shot('agent-map-view-02-claude-light', opts);
    case 'agent-map-view-03-codex-dark': return shot('agent-map-view-03-codex-dark', opts);
    case 'agent-map-view-04-codex-light': return shot('agent-map-view-04-codex-light', opts);
    case 'agent-map-view-05-opencode-dark': return shot('agent-map-view-05-opencode-dark', opts);
    case 'agent-map-view-06-opencode-light': return shot('agent-map-view-06-opencode-light', opts);
    case 'agent-map-view-07-claude-narrow': return shot('agent-map-view-07-claude-narrow', opts);
    case 'agent-map-view-08-codex-narrow': return shot('agent-map-view-08-codex-narrow', opts);
    case 'agent-map-view-09-opencode-narrow': return shot('agent-map-view-09-opencode-narrow', opts);
    case 'agent-map-view-12-claude-many': return shot('agent-map-view-12-claude-many', opts);
    case 'agent-map-view-13-claude-many-table': return shot('agent-map-view-13-claude-many-table', opts);
    default: throw new Error(`no such picture: ${name}`);
  }
}

/* One page: `p` { f, engine, label, reopen?, reload? }. t: the step's names. */
async function onePage(t, p, theme) {
  const { page, call, check, shot, until, sleep } = t;
  const { f, engine, label } = p;
  const read = () => f.evaluate(readView);
  const when = (ok, ms = 15000) => until(async () => { const r = await read().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  const layout = (share) => call(share ? 'await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;'
    : 'await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;', share || 0);
  /* The page's turn ended, no request waiting: the message box and its buttons are shown again. */
  const calm = async () => {
    for (let i = 0; i < 5; i++) {
      await feed(f, engine, false);
      if (await when((r) => r.box && !r.request, 4000)) return true;
    }
    return check(false, `agent map view, ${label}: with the turn ended the message box shows again`, await read());
  };
  const off = async () => { const r = await read().catch(() => null); if (r && r.on) await f.evaluate(() => { const b = document.querySelector('#mapView .mv-side .mv-back'); if (b) b.click(); }).catch(() => {}); return when((x) => !x.on, 10000); };
  const entries = () => f.evaluate(readEntries).catch(() => null);
  /* The view's buttons where the view stands now, read with the pointer off them. A view that has just changed its width
     (the details pane opened beside it) moves its buttons in the next frame and lays the picture out again for the
     narrower canvas a moment later (agent-map-view.js placeSide, PAINT_MS), so the reading is the first clean one within
     3 s, or the last one. */
  const sideCheck = async (at) => {
    await page.mouse.move(2, 2);
    let r = null;
    let s = null;
    let bad = [];
    await until(async () => {
      r = await read();
      s = await f.evaluate(readSide).catch(() => null);
      bad = sideFaults(s, r);
      return !bad.length;
    }, 3000, 150).catch(() => {});
    alignRow(label, at, s);
    check(!bad.length, `agent map view, ${label}, ${at}: Back to conversation, the switch and Dependencies stand in a column where the conversation's rail stands, at the left of the scroll bar, evenly spaced, or in a view narrower than ${MV.SIDE_MIN}px at the right end of the bar at the top, clear of every card, line, bar and the legend`,
      { faults: bad.slice(0, 8), view: s && s.view && s.view.width, up: s && s.up, buttons: s && s.buttons });
    return s;
  };
  /* Where the column's shown buttons stand: each one's kind and box, its top from the view's top; the view's height, and
     `centre`, the middle of the room the column is centred in (under the bar at the top), from the view's top too. The
     view ends at the message box's top, so it is shorter or taller as the box is: a Codex page puts a waiting request in
     the box's place, and the view is then of another height than with the box. */
  const spotOf = (s) => {
    if (!s || !s.view) return null;
    const top = s.view.top;
    return { up: s.up, view: s.view.height, centre: !s.up && s.head && s.side ? middleWanted(s) - top : s.head ? (s.head.bottom + s.view.bottom) / 2 - top : NaN,
      buttons: s.buttons.filter((b) => b.box).map((b) => ({ kind: b.kind, left: b.box.left, top: b.box.top - top, width: b.box.width, height: b.box.height })) };
  };
  /* How spot `b` stands off spot `a`, as sentences: other buttons shown, or one moved or resized by more than 1 px. With
     `inRoom` the tops are read from the middle of the room the column is centred in: where the view itself is of
     another height in the two (the message box under it other), the buttons are where they should be when they stand
     as far from that middle; that the middle is where the column's middle is, sideFaults reads each time. */
  const apart = (a, b, only, inRoom) => {
    if (!a || !b) return ['no reading of the column'];
    if (a.up !== b.up) return [`the buttons ${b.up ? 'went up into' : 'came down out of'} the bar at the top`];
    const pick = (x) => x.buttons.filter((y) => !only || only.includes(y.kind));
    const [pa, pb] = [pick(a), pick(b)];
    if (pa.map((x) => x.kind).join() !== pb.map((x) => x.kind).join()) return [`the column shows ${pb.map((x) => x.kind).join(', ')}, not ${pa.map((x) => x.kind).join(', ')}`];
    const out = [];
    const at = (x, y, k) => (k === 'top' && inRoom ? y.top - x.centre : y[k]);
    pa.forEach((x, i) => { for (const k of ['left', 'top', 'width', 'height']) {
      const [was, now] = [at(a, x, k), at(b, pb[i], k)];
      if (!(Math.abs(was - now) <= 1)) out.push(`${x.kind} ${k}${inRoom && k === 'top' ? ' from the room\'s middle' : ''} ${now.toFixed(1)}, not ${was.toFixed(1)}`);
    } });
    return out;
  };
  /* The middle of the column of spot `x` from the middle of the room it is centred in: halfway between its first
     button's top and its last one's bottom. */
  const middleOf = (x) => (x && x.buttons.length ? (Math.min(...x.buttons.map((b) => b.top)) + Math.max(...x.buttons.map((b) => b.top + b.height))) / 2 - x.centre : NaN);
  /* The column's spot now, with the pointer off it, once the view has drawn what it was just given. */
  const spotNow = async () => { await page.mouse.move(2, 2); await sleep(MV.PAINT_MS + 250); return spotOf(await f.evaluate(readSide).catch(() => null)); };
  /* Graph and Table switched back and forth, twice: the column's buttons where they were, to within 1 px, each time.
     `refeed` gives the page again what the state needs before each reading, as the extension sends the page its own map
     and links as they change. Resolves to the first spot. */
  const steady = async (at, refeed) => {
    const seen = [];
    for (const m of ['graph', 'table', 'graph', 'table', 'graph']) {
      if (refeed) await refeed();
      await f.evaluate((sel) => { const b = document.querySelector(sel); if (b) b.click(); }, `#mapView .mv-side .mv-mode-${m}`).catch(() => {});
      await when((r) => r.on && (m === 'table' ? !!r.tables && !r.canvas : r.canvas && !r.tables), 5000);
      seen.push({ m, spot: await spotNow() });
    }
    const bad = seen.slice(1).flatMap((x, i) => apart(seen[0].spot, x.spot).map((w) => `${x.m} (${i + 2}): ${w}`));
    check(!bad.length, `agent map view, ${label}, ${at}: Graph and Table switched back and forth leave the column's buttons in one place, within 1 px`,
      { faults: bad.slice(0, 8), first: seen[0].spot });
    return seen[0].spot;
  };
  const entriesWhen = (ok, ms = 5000) => until(async () => { const e = await entries(); return e && ok(e) ? e : null; }, ms, 200);
  /* Clicks `sel` as a person would, after checking that it is shown and nothing covers it, which a click from the page
     itself would not need; one that is not reachable fails its own check and is clicked from the page all the same,
     so that the rest of the step still runs. */
  const press = async (fr, sel, what) => {
    const at = await fr.evaluate((s) => {
      const b = document.querySelector(s);
      if (!b) return { found: false };
      const r = b.getBoundingClientRect();
      const top = r.width && r.height ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
      return { found: true, shown: r.width > 0 && r.height > 0, reachable: !!top && (top === b || b.contains(top) || top.contains(b)), over: top && top !== b ? `${top.tagName}#${top.id}.${String(top.className).slice(0, 40)}` : '' };
    }, sel).catch(() => ({ found: false }));
    check(at.found && at.shown && at.reachable, `agent map view, ${what} is shown and takes a click`, { sel, ...at });
    if (at.found && at.shown && at.reachable) await fr.click(sel, { timeout: 5000 }).catch(() => fr.evaluate((s) => document.querySelector(s).click(), sel).catch(() => {}));
    else await fr.evaluate((s) => { const b = document.querySelector(s); if (b) b.click(); }, sel).catch(() => {});
  };
  /* The column where the rail was, as the page turned to the view: its middle and its right edge those of the rail
     `before` (readRail, read just before the turn) within 1 px, and the scroll bar at the page's edge in both, the column
     and the rail at its left; `sided` is the view's reading (readSide) once it shows. */
  const turnCheck = (before, sided, at) => {
    if (!sided || !sided.side) return check(false, `agent map view, ${label}, ${at}: the view has its buttons`, sided);
    const shownNow = sided.buttons.filter((b) => b.box);
    const midNow = shownNow.length ? (Math.min(...shownNow.map((b) => b.box.top)) + Math.max(...shownNow.map((b) => b.box.bottom))) / 2 : NaN;
    const turned = { rail: before, column: { up: sided.up, mid: midNow, right: sided.side.right }, scroll: sided.scroller && { right: sided.scroller.box.right, gutter: sided.scroller.gutter } };
    ALIGN.push({ page: label, at, ...turned });
    return check(!!before && before.drawn && !sided.up && Math.abs(midNow - before.mid) <= 1 && Math.abs(sided.side.right - before.right) <= 1
      && !!before.log && Math.abs(before.right - (before.log.right - before.log.gutter)) <= 1,
      `agent map view, ${label}, ${at}: the view's column of buttons has its middle and its right edge where the conversation's rail had them, within 1 px, at the left of the scroll bar as the rail is`, turned);
  };
  const clean = (r, at) => {
    const bad = faults(r);
    check(r.things.length >= 10 && r.lines.length >= 6 && !bad.length, `agent map view, ${label}, ${at}: every card's words inside it, nothing overlapping, the cards of each column in line, no line over a card`,
      { things: r.things.length, lines: r.lines.length, faults: bad.slice(0, 8) });
  };
  try {
    const first = await when((r) => !!r, 10000);
    check(!!first && !first.on, `agent map view, ${label}: a page of a conversation the view was never turned on in shows the conversation, not the view`, first);
    check(!!first && !first.mapBtn, `agent map view, ${label}: the page's tool bar has no agent map button of its own, as the Claude Code panel's has none`, first);
    // The pill: the view in the conversation's place, the box kept, the request counted; again: the conversation.
    /* The pill shows once the page has a map. A Codex page puts a waiting request, and the pill with the message box, out
       of sight: there the view is entered with the turn ended, and the request given while it shows. */
    await feed(f, engine, engine !== 'codex');
    await entriesWhen((e) => !!e.pill && e.pill.shown, 10000);
    /* The rail as the conversation shows it, before the view: the view's column takes its place. */
    await page.mouse.move(2, 2);
    const railBefore = await f.evaluate(readRail).catch(() => null);
    await press(f, PILL, `${label}: the pill`);
    const on = await fed(f, engine, when);
    /* A Codex page puts a waiting request in the message box's place at the foot of the log, which the view covers: there
       the line at the top that leads to it stands for it. */
    const boxOrAsk = (r) => r.box || (!!r.request && r.request.docked) || (engine === 'codex' && /1 request waits/.test(r.asks));
    const held = on && (boxOrAsk(on) ? on : await when((r) => r.on && boxOrAsk(r), 5000));
    if (!check(!!held && held.pressed === 'true',
      `agent map view, ${label}: the pill shows the view in the conversation's place, the message box (or the request standing in its place) still under it`, on || await read())) return;
    const counted = await when((r) => /1 request waits/.test(r.asks) || (!!r.request && r.request.docked), 5000);
    check(!!counted, `agent map view, ${label}: its top line counts the request waiting in the conversation, unless the card stands over the message box`, counted || await read());
    check(on.heads.includes('Supervised by') && on.heads.includes('Under way') && on.heads.includes('Waits on') && on.legend >= 4,
      `agent map view, ${label}: the picture has its sections and a legend of the lines on it`, { heads: on.heads, legend: on.legend });
    clean(on, 'dark');
    const sided = await sideCheck('dark');
    /* A Codex page is given its request while the view shows, which puts it in the message box's place and moves the
       rail with it: the page it turned from is not the one the view covers, and the turn is read on its second entry. */
    if (engine !== 'codex') turnCheck(railBefore, sided, 'turning from the conversation to the view');
    const wide = await steady('at the page\'s width');
    const named = (kind) => (sided && sided.buttons.find((b) => b.kind === kind)) || {};
    check(named('mv-back').name === 'Back to conversation' && named('mv-back').tip === 'Back to conversation'
      && named('mv-mode-graph').name === 'Graph' && named('mv-mode-graph').tip === 'Graph' && named('mv-mode-graph').pressed === 'true'
      && named('mv-mode-table').name === 'Table' && named('mv-mode-table').tip === 'Table' && named('mv-mode-table').pressed === 'false'
      && named('mv-graph').name === 'Dependencies' && /dependency graph/i.test(named('mv-graph').tip || ''),
    `agent map view, ${label}: the column's buttons are named Back to conversation, Graph, Table and Dependencies, each with a hover that says it, Graph pressed`, sided && sided.buttons);
    /* A Codex page puts a waiting request in the message box's place, its own buttons and the pill under the box with
       it, as the Codex panel does: the view's Back to conversation and Answer lead out of the view meanwhile. The pill
       is tried on it with its turn ended. */
    if (engine === 'codex') {
      const gone = await read();
      check(gone.on && !gone.box && gone.back && /1 request waits/.test(gone.asks),
        `agent map view, ${label}: while a request stands in the message box's place, the view keeps its own way out and the line leading to the request`, gone);
      await calm();
    }
    /* The pill pressed while the view shows, read with the pointer off it, which lights a hovered button. */
    await page.mouse.move(2, 2);
    const pressedNow = await entriesWhen((e) => !!e.pill && e.pill.shown && e.pill.pressed === 'true' && e.pill.role === 'button');
    check(!!pressedNow, `agent map view, ${label}: while the view shows, the pill under the box (a button) says it is pressed`, pressedNow || await entries());
    await press(f, PILL, `${label}: the pill`);
    check(!!(await when((r) => !r.on && r.log && r.pressed === 'false')), `agent map view, ${label}: the pill again shows the conversation`, await read());
    await page.mouse.move(2, 2);
    const released = pressedNow ? await entriesWhen((e) => !!e.pill && e.pill.pressed === 'false' && differs(e.pill, pressedNow.pill)) : null;
    check(!!released, `agent map view, ${label}: back on the conversation the pill does not say it is pressed, and looked otherwise while it was (its colour)`,
      { pressed: pressedNow, now: released || await entries() });
    check(!!released && framed(released.pill), `agent map view, ${label}: not pressed, the pill under the box is framed as a button, its fill or its edge not transparent`, released && released.pill);

    // The pill: the view; Back to conversation: the conversation. The pill, then Esc out of the box: the conversation.
    await page.mouse.move(2, 2);
    const railAgain = await f.evaluate(readRail).catch(() => null);
    await press(f, PILL, `${label}: the pill`);
    check(!!(await when((r) => r.on && r.view)), `agent map view, ${label}: the pill under the box shows the view`, await read());
    turnCheck(railAgain, await sideCheck('entered by the pill again'), 'turning from the conversation to the view again');
    const pilled = await spotNow();
    const byPill = apart(wide, pilled, null, true);
    check(!byPill.length, `agent map view, ${label}: entered by the pill again, the column's buttons stand where they stood the first time in the room under the bar, within 1 px`,
      { faults: byPill.slice(0, 8), view: [wide && wide.view, pilled && pilled.view] });
    check(!!(await entriesWhen((e) => !!e.pill && e.pill.pressed === 'true')), `agent map view, ${label}: the view shown by the pill again has the pill pressed`, await entries());
    await press(f, '#mapView .mv-side .mv-back', `${label}: Back to conversation`);
    check(!!(await when((r) => !r.on && r.log)), `agent map view, ${label}: Back to conversation shows the conversation`, await read());
    await press(f, PILL, `${label}: the pill`);
    await when((r) => r.on);
    await f.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
    await page.keyboard.press('Escape');
    check(!!(await when((r) => !r.on && r.log)), `agent map view, ${label}: Esc out of the box shows the conversation`, await read());

    // Table: the map's tables in the picture's place, no dialog; Graph: the picture again. A subagent's card: its
    // details beside the picture.
    await press(f, PILL, `${label}: the pill`);
    /* The view asks the extension for the conversation's own map as it shows, whose answer can come after the step's
       map and links: they are given again until the view draws them (a Codex page's turn kept ended). */
    await fed(f, engine, when, engine !== 'codex');
    await press(f, '#mapView .mv-side .mv-mode-table', `${label}: Table`);
    const tabled = await when((r) => r.on && !!r.tables && r.tables.length >= 4 && !r.canvas);
    const keys = tabled ? tabled.tables.map((t) => t.key).join(',') : '';
    check(!!tabled && !tabled.dialog && keys === `supervisedBy,rows,subagents,work,${engine === 'claude' ? 'timers,' : ''}waitsOn`,
      `agent map view, ${label}: Table shows the map's tables in the picture's place, in the picture's order, the picture out of sight, no dialog`, tabled ? { keys, dialog: tabled.dialog } : await read());
    if (tabled) await sideCheck('with the tables');
    await press(f, '#mapView .mv-side .mv-mode-graph', `${label}: Graph`);
    check(!!(await when((r) => r.on && r.canvas && !r.tables && r.things.length >= 10)), `agent map view, ${label}: Graph shows the picture again`, await read());
    if (engine !== 'codex') {
      await f.evaluate(() => { const g = [...document.querySelectorAll('#mapView [data-key]')].find((x) => x.textContent.includes('Explore the parser'));
        if (g) g.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
      const pane = await when((r) => !!r.dialog && r.dialog.pane);
      check(!!pane && pane.dialog.box.right >= pane.vw - 2 && pane.view, `agent map view, ${label}: a click on a subagent's card shows its details beside the picture, which stays`, pane || await read());
      if (pane) await sideCheck('beside the details of an item');
      if (engine === 'claude') await shot('agent-map-view-10-claude-details', { features: ['agent-map-view'], part: EDITOR,
        expect: 'A Claude Code chat tab showing the agent map view with a subagent\'s details in a pane at the right: the picture at the left keeps its compact cards and thin lines, smaller to fit, the card "Explore the parser" outlined in the focus colour; the pane holds the subagent\'s title, its state and a Stop agent button, with a close cross. The message box stays at the bottom. Not: a dark shade over the page, the pane over the message box, cards cut off at the left.' });
      await page.keyboard.press('Escape');
      await when((r) => !r.dialog);
    }

    // A wait on no conversation: its chip's hover lists the rows that wait on it, each with its note.
    if (engine === 'claude') {
      const CHIPS = '#mapView .gc-chip';
      /* Its hover is the page's own tip: the chip's title, in data-tip while the pointer is on it (claude-page-tip.js). */
      const chips = await f.evaluate((s) => [...document.querySelectorAll(s)].map((g) => ({
        text: (g.querySelector('.gc-chip-text') || {}).textContent || '', tip: g.getAttribute('data-tip') || g.getAttribute('title') || '' })), CHIPS).catch(() => []);
      const someone = chips.find((x) => x.text === 'someone else');
      const build = chips.find((x) => x.text === 'CI or a build');
      check(!!someone && someone.tip === WAIT_SOMEONE && !!build && build.tip === WAIT_BUILD,
        `agent map view, ${label}: a wait on someone else and one on CI each have a chip whose hover lists the row that waits on it, with its note`, { someone, build });
      /* Where the chip is once the picture has settled: the details beside it just closed, and the view, wider, lays the
         picture out again a moment later. */
      const chipNow = async () => {
        const h = await f.evaluateHandle((s) => [...document.querySelectorAll(s)].find((g) => ((g.querySelector('.gc-chip-text') || {}).textContent || '') === 'someone else') || null, CHIPS)
          .catch(() => null);
        const el = h && h.asElement();
        return el ? el.boundingBox().catch(() => null) : null;
      };
      let box = null;
      await until(async () => { const a = await chipNow(); await sleep(250); const b = await chipNow(); box = b; return a && b && a.x === b.x && a.y === b.y ? b : null; }, 5000, 100);
      if (check(!!box, `agent map view, ${label}: the chip of the wait on someone else is shown`, { chips })) {
        await page.mouse.move(box.x + box.width / 2 - 4, box.y + box.height / 2);
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        /* The page draws the tip itself, half a second after the pointer stops, later on a Windows machine. */
        const tipped = await until(async () => { const w = await f.evaluate(() => { const t = document.querySelector('.cc-page-tip'); return t && !t.hidden ? t.textContent : ''; }).catch(() => '');
          return w || null; }, 4000, 150);
        check(tipped === WAIT_SOMEONE, `agent map view, ${label}: the pointer on the chip of the wait on someone else shows the page's tip with the row that waits on it`, tipped);
        await shot('agent-map-view-11-claude-waits-hover', { features: ['agent-map-view'], part: EDITOR,
          expect: 'A Claude Code chat tab showing the agent map view, the pointer on the chip "someone else" under Waits on at the right, and next to it the page\'s own tip, on the raised surface with a thin edge, reading "8. Review the docs · the docs owner"; the chip "CI or a build" under it. Nothing else of the view changed by the hover.' });
        await page.mouse.move(2, 2);
      }
    }

    // The request: a card over the message box stays in sight and takes clicks while the view shows; one in the log is
    // counted at the view's top, whose Answer shows the conversation at the card. Either takes an answer.
    if (engine === 'codex' && !(await fed(f, engine, when))) check(false, `agent map view, ${label}: the view shows with the request waiting again`, await read());
    const now = await read();
    if (now.request && now.request.docked) {
      check(now.on && now.request.inView && now.request.reachable, `agent map view, ${label}: the request's card over the message box stays in sight and takes clicks while the view shows`, now.request);
      await f.evaluate(() => { const c = [...document.querySelectorAll('.permission:not(.settled)')].find((x) => !x.closest('#log')); if (c) c.id = 'amDocked'; });
      await press(f, '#amDocked button[data-decision]', `${label}: the card's first answer`);
      check(!!(await when((r) => !!r.request && r.request.answered, 5000)), `agent map view, ${label}: the card takes the answer while the view shows`, await read());
    } else {
      const asked = await when((r) => /1 request waits/.test(r.asks));
      if (check(!!asked, `agent map view, ${label}: the line at the top still counts the request`, await read())) {
        await press(f, '#mapView .mv-answer', `${label}: Answer`);
        const at = await when((r) => !r.on && !!r.request && r.request.inView);
        check(!!at, `agent map view, ${label}: Answer shows the conversation with the request's card in sight`, at || await read());
        await press(f, '#log > .permission:not(.settled) button[data-decision]', `${label}: the card's first answer`);
        check(!!(await when((r) => !!r.request && r.request.answered, 5000)), `agent map view, ${label}: the card takes the answer`, await read());
      }
    }

    // Dependencies, right after the switch in the column at the view's right: the dependency graph's tab, with this conversation's
    // card selected where the graph draws it (a conversation the session list does not list yet has no card); with that
    // tab closed, the conversation's tab shows the view again.
    if (engine === 'codex') await calm();
    if (!(await read()).on) await press(f, PILL, `${label}: the pill`);
    const inSide = await until(async () => { const r = await read(); const s = r && r.on ? await f.evaluate(readSide).catch(() => null) : null;
      const shown = s ? s.buttons.filter((b) => b.box).map((b) => b.kind) : [];
      return shown.indexOf('mv-graph') > 0 && shown[shown.indexOf('mv-graph') - 1] === 'mv-mode-table' ? s : null; }, 10000, 200);
    if (check(!!inSide, `agent map view, ${label}: Dependencies stands in the column at the view's right, right after the switch`, inSide || await f.evaluate(readSide).catch(() => null))) {
      const id = await f.evaluate(() => document.body.dataset.conversation || '').catch(() => '');
      const front = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t ? t.label : "";').catch(() => '');
      await press(f, '#mapView .mv-side .mv-graph', `${label}: Dependencies`);
      const opened = await until(async () => ((await front()) === DG_TAB ? true : null), 15000, 300);
      /* The graph's page once it has drawn a model, and its card of this conversation if it draws one: a conversation's
         key ends with its id. */
      const graphNow = async () => {
        for (const fr of page.frames()) {
          const g = await fr.evaluate((x) => {
            if (!document.getElementById('graph') || !document.getElementById('reset') || !document.getElementById('updated').textContent) return null;
            const mine = (k) => !!x && (k.toLowerCase() === x.toLowerCase() || k.endsWith(`:${x}`));
            const cards = [...document.querySelectorAll('#graph .gc-card')].map((c) => c.dataset.key || '');
            return { cards: cards.length, mine: cards.some(mine), selected: [...document.querySelectorAll('#graph .gc-card.gc-selected')].map((c) => mine(c.dataset.key || '')) };
          }, id).catch(() => null);
          if (g) return g;
        }
        return null;
      };
      const picked = (g) => !!g && (!g.mine || (g.selected.length === 1 && g.selected[0]));
      const graph = opened ? await until(async () => { const g = await graphNow(); return picked(g) ? g : null; }, 15000, 300) : null;
      check(!!opened && !!graph, `agent map view, ${label}: Dependencies opens the dependency graph's tab, with this conversation's card the one selected where the graph draws it`,
        { front: await front(), graph: graph || await graphNow() });
      /* Where the graph's tab opens beside the conversation's, the view still shows: its column as steady there. */
      if (opened && (await f.evaluate(() => document.visibilityState).catch(() => 'hidden')) === 'visible') await steady('with the dependency graph\'s tab open beside it');
      await call('for (const g of vscode.window.tabGroups.all) for (const t of g.tabs) if (t.label === arg) await vscode.window.tabGroups.close(t); return true;', DG_TAB).catch(() => false);
      check(!!(await when((r) => r.on && r.view, 10000)), `agent map view, ${label}: with the graph's tab closed, the conversation's tab shows the view again`, await read());
      const back = await spotNow();
      const afterGraph = apart(wide, back, null, true);
      check(!afterGraph.length, `agent map view, ${label}: back from the dependency graph's tab, the column's buttons stand where they stood before it opened in the room under the bar, within 1 px`,
        { faults: afterGraph.slice(0, 8), view: [wide && wide.view, back && back.view] });
    }
    await off();

    // Each theme, at the page's width and about a side bar's width: laid out cleanly, and its pictures.
    for (const [name, tag] of THEMES) {
      await theme(name);
      if (engine === 'codex') await calm();
      await press(f, PILL, `${label}: the pill`);
      const r = (await fed(f, engine, when)) ? await when((x) => x.on && x.theme === tag && x.things.length >= 10) : null;
      if (!check(!!r, `agent map view, ${label}, ${tag}: the view shows`, await read())) { await off(); continue; }
      clean(r, tag);
      const n = { claude: [1, 2, 7], codex: [3, 4, 8], opencode: [5, 6, 9] }[engine];
      await page.mouse.move(2, 2);
      await pictureOf(shot, `agent-map-view-0${tag === 'dark' ? n[0] : n[1]}-${engine}-${tag}`, { features: ['agent-map-view'], part: EDITOR,
        expect: `A ${label} chat tab in a ${tag} theme showing the agent map view in the conversation's place, ${engine === 'codex'
          ? 'and at the bottom only the row under the message box (Work locally): a Codex page puts a waiting request in the box\'s place, at the foot of the conversation, which the view covers'
          : 'the message box still at the bottom'}. A thin bar at the top: "Agent map" and Show ended; at the right, where the conversation's column of scroll buttons stood and at the left of the scroll bar that runs down the page's right edge, a column of three square buttons with an edge, their marks in the page's colour: a back arrow, a list and the dependency graph's mark, clear of every card and line; under it a faint amber line saying 1 request waits, with an Answer button. Then three columns of small rounded cards with small headings: Supervised by (Plugin supervisor with a crown, Release watcher dashed), Waiting on this (Integration); This conversation's card outlined in the focus colour with a small amber "waits on you 3" badge and "?: 1", under it the rows under way as thin pills with coloured dots; Started here (Explore the parser ×2, npm run watch${engine === 'claude' ? ', Look at the CI run again' : ''}) and Waits on (You, ?, Integration). Lines are 1 px with small heads: the three amber rows join one dashed line into You with a small "3"; one red line with heads at both ends to Integration; one lane each, none drawn over a card, crossings broken by a gap. A small legend at the bottom. Judge: not cruder than the official look of the page (no big blocks of colour, thick borders or large empty areas); no lines lying on each other or crossing where they need not; no words cut mid-word or running out of a card; ${tag === 'light' ? 'the light theme as clean as the dark one' : 'the dark theme with no glare'}.` });
      if (tag === 'dark') {
        const laid = await widthTo(t, f, NARROW);
        const nr = await fed(f, engine, when);
        if (check(!!laid.width && !!nr, `agent map view, ${label}: the page is laid out about a side bar wide with the view showing`, { laid, view: !!nr })) {
          clean(nr, `${laid.width}px wide`);
          await sideCheck(`${laid.width}px wide`);
          await steady(`${laid.width}px wide`);
        }
        await pictureOf(shot, `agent-map-view-0${n[2]}-${engine}-narrow`, { features: ['agent-map-view'], part: EDITOR,
          expect: `A ${label} chat page as narrow as a side bar showing the agent map view: two columns, this conversation's card and its rows at the left, every other section in one column at the right, all of it fitting the width without cards cut off, scrolled down if it is taller. ${engine === 'codex'
            ? 'The view\'s buttons at the right end of the bar at the top: a Codex page puts a waiting request in the message box\'s place, and the conversation\'s column of scroll buttons is hidden while it waits.'
            : 'At the right, at the left of the scroll bar down the page\'s right edge, where the conversation\'s column of scroll buttons stands, the column of the view\'s buttons over the picture\'s right edge, each button and the switch\'s frame on the page\'s ground, so that no card or line shows through them.'} Judge as the wide picture: compact cards, thin lines in lanes of their own, no words running out of a card, no line over a card.` });
        /* The page at this width turned from the conversation to the view: where the page draws its rail at rest, the
           column where the rail stood (on a Codex page with its turn ended, as a waiting request hides the rail); else
           the buttons up in the bar at the top. */
        const narrowTurn = async (w) => {
          await off();
          if (engine === 'codex') await calm();
          await page.mouse.move(2, 2);
          const before = await f.evaluate(readRail).catch(() => null);
          await press(f, PILL, `${label}: the pill, ${w}px wide`);
          await fed(f, engine, when, engine !== 'codex');
          const s = await sideCheck(`${w}px wide, entered by the pill`);
          if (before && before.drawn) turnCheck(before, s, `${w}px wide, turning from the conversation to the view`);
        };
        if (laid.width) await narrowTurn(laid.width);
        /* Narrower still, the column's buttons are the page's 26px ones where the page draws no rail at rest. */
        const tight = await widthTo(t, f, TIGHT);
        if (check(!!tight.width && !!(await fed(f, engine, when)), `agent map view, ${label}: the page is laid out ${TIGHT}px wide with the view showing`, tight)) {
          await sideCheck(`${tight.width}px wide`);
          await steady(`${tight.width}px wide`);
          await narrowTurn(tight.width);
        }
        await layout(0);
      }
      await off();
    }
    await theme(THEMES[0][0]);

    // More of everything than the picture once drew (MANY): all of it drawn, no chip counting more, laid out cleanly.
    if (engine === 'claude') {
      await press(f, PILL, `${label}: the pill`);
      const cards = 1 + MANY.supervisors + MANY.waiting + MANY.messages + MANY.manages + MANY.subagents + MANY.background + MANY.timers;
      const chips = MANY.rows + 1;
      const count = (x, kind) => x.things.filter((t) => t.kind === kind).length;
      let r = null;
      for (let i = 0; i < 5 && !r; i++) {
        await f.evaluate((m) => window.postMessage(m, '*'), manyMap());
        await f.evaluate((l) => window.postMessage({ type: 'agentLinks', links: l, off: false, now: Date.now() }, '*'), manyLinks());
        r = await when((x) => x.on && count(x, 'card') >= cards, 4000);
      }
      if (check(!!r, `agent map view, ${label}: the view shows a map with many of everything`, await read())) {
        const more = r.things.filter((t) => t.words.some((w) => /^\d+ more$/.test(w.text))).map((t) => t.key);
        const heads = ['Supervised by', 'Waiting on this', 'Messages', 'Under way', 'Started here', 'Manages', 'Waits on'];
        check(count(r, 'card') === cards && count(r, 'chip') === chips && !more.length && heads.every((h) => r.heads.includes(h)),
          `agent map view, ${label}: with many of everything, every conversation, row, piece of work and timer is drawn (${cards} cards, ${chips} chips), each section with its heading, no chip counting more`,
          { cards: count(r, 'card'), chips: count(r, 'chip'), more, heads: r.heads });
        clean(r, 'with many of everything');
        await page.mouse.move(2, 2);
        await pictureOf(shot, 'agent-map-view-12-claude-many', { features: ['agent-map-view'], part: EDITOR,
          expect: `A Claude Code chat tab in a dark theme showing the agent map view with many cards, the picture made smaller to fit the width and scrolled at its top: at the right, at the left of the scroll bar down the page's right edge, the column of three square buttons (a back arrow, a list, the dependency graph's mark), clear of every card and line. Columns of small rounded cards under small headings: Supervised by (Supervisor 1 with a crown, 2, 3), Waiting on this (Waiting 1 to 8), Messages (Peer 1 to 3); this conversation's card with the rows of its plan under it as thin pills, Row 1 to Row 16 as far as the view shows; Started here with the Survey part cards, the npm run watch ones and the Check build timers, then Manages (Managed 1 to 9) and Waits on (You and the Managed ones further down). Lines 1 px in lanes of their own, none over a card, no two lying on each other. Judge: every card's words inside it, no card cut or overlapping another, nothing reading "N more"; dense but tidy, as the official look would be with this many items.` });
        // The same as tables: one a section, each with a row for each of its items, the picture out of sight; a click
        // on a subagent's row shows its details beside them, as its card does; Graph shows the picture again.
        await press(f, '#mapView .mv-side .mv-mode-table', `${label}: Table`);
        const want = [['supervisedBy', MANY.supervisors], ['waitingOnThis', MANY.waiting], ['messages', MANY.messages], ['rows', MANY.rows], ['subagents', MANY.subagents],
          ['work', MANY.background], ['timers', MANY.timers], ['manages', MANY.manages], ['waitsOn', 1]];
        const said = (x) => (x.tables || []).map((t) => [t.key, t.rows.length]);
        const tabled = await when((x) => x.on && !x.canvas && JSON.stringify(said(x)) === JSON.stringify(want), 10000);
        check(!!tabled, `agent map view, ${label}: with many of everything, Table shows nine tables in the picture's order, each with a row for each item of its section`,
          { want, got: said(await read()) });
        if (tabled) {
          const sub = tabled.tables.find((t) => t.key === 'subagents');
          /* Tokens only where a subagent has them: a column empty in every row is not drawn. */
          check(/^Name\|Details\|State\|Time(\|Tokens)?\|$/.test(sub.cols.join('|')) && sub.rows.every((r) => /^Survey part \d+$/.test(r[0]) && /Stop agent/.test(r[r.length - 1])),
            `agent map view, ${label}: the subagents' table has its name, details, state and time, and each row its Stop agent`, { cols: sub.cols, row: sub.rows[0] });
          check(tabled.tables.every((t) => t.narrow >= 48), `agent map view, ${label}: no column of a table is squeezed to nothing: each at least 48 px wide, the table scrolling sideways where the view is narrower`,
            tabled.tables.map((t) => [t.key, t.narrow, t.cols.join('|')]));
          await sideCheck('with many of everything, as tables');
          await page.mouse.move(2, 2);
          await pictureOf(shot, 'agent-map-view-13-claude-many-table', { features: ['agent-map-view'], part: EDITOR,
            expect: `The same Claude Code chat tab, the agent map view now showing tables where the picture was: small headings with a count (Supervised by 3, Waiting on this 8, Messages 3, Under way 16, and further down Subagents 12, Background tasks 4, Scheduled 11, Manages 9, Waits on 1), each over a table with a header row (Name, Details, Count or State, ...) and one thin line a row, its words cut with an ellipsis where they do not fit, and at the right of a conversation's row a small Open button. At the right, at the left of the scroll bar down the page's right edge, the column of buttons: the back arrow, then a framed pair of cells, the upper one with a diagram mark, the lower one with a list mark lit in the page's orange wash as the pill under the box is while the view shows, then the dependency graph's mark. Judge: rows in line, no words over another column, no table running under the column of buttons; tidy as a settings table.` });
          await f.evaluate(() => { const r = [...document.querySelectorAll('#mapView .mv-tables tr.mv-row')].find((x) => x.textContent.startsWith('Survey part 1'));
            if (r) r.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
          const pane = await when((x) => !!x.dialog && x.dialog.pane && !!x.tables);
          check(!!pane, `agent map view, ${label}: a click on a subagent's row shows its details beside the tables, as a click on its card does`, pane || await read());
          await page.keyboard.press('Escape');
          await when((x) => !x.dialog);
        }
        await press(f, '#mapView .mv-side .mv-mode-graph', `${label}: Graph`);
        await when((x) => x.on && x.canvas && !x.tables);
        /* The tables long enough to scroll. */
        const many = await steady('with many of everything', async () => {
          await f.evaluate((m) => window.postMessage(m, '*'), manyMap());
          await f.evaluate((l) => window.postMessage({ type: 'agentLinks', links: l, off: false, now: Date.now() }, '*'), manyLinks());
        });
        // Nothing to list, then a window that gives no links (Dependencies hidden, a line saying so over the picture):
        // the column as steady, and where it stood with many of everything.
        const bare = (off) => async () => {
          await f.evaluate((m) => window.postMessage(m, '*'), { type: 'agentMap', shown: true, me: { title: 'Agent map view', dot: 'working' }, subagents: [], background: [], detached: [], runs: [], scheduled: [], now: Date.now() });
          await f.evaluate((o) => window.postMessage({ type: 'agentLinks', links: { key: 'test:agent-map-view', title: 'Agent map view', supervisors: [], manages: [], rows: [], waitedBy: [], relays: [], talks: [] }, off: o, now: Date.now() }, '*'), off);
        };
        await bare(false)();
        const empty = await when((x) => x.on && x.canvas && x.things.length <= 1, 8000);
        if (check(!!empty, `agent map view, ${label}: the view shows a map with nothing to list`, await read())) {
          const none = await steady('with nothing to list', bare(false));
          const vsMany = apart(many, none, null, true);
          check(!vsMany.length, `agent map view, ${label}: with nothing to list, the column's buttons stand where they stood with many of everything in the room under the bar, within 1 px`,
            { faults: vsMany.slice(0, 8), view: [many && many.view, none && none.view] });
          await bare(true)();
          const unlinked = await until(async () => { const s = await f.evaluate(readSide).catch(() => null); return s && s.buttons.some((b) => b.kind === 'mv-graph' && !b.box) ? s : null; }, 8000, 200);
          if (check(!!unlinked, `agent map view, ${label}: in a window that gives no links, Dependencies is not in the column`, unlinked || await f.evaluate(readSide).catch(() => null))) {
            const noLinks = await steady('without links, Dependencies hidden', bare(true));
            /* One button fewer: the column is shorter, its middle where it was. */
            const [was, now] = [middleOf(none), middleOf(noLinks)];
            check(Math.abs(was - now) <= 1 && !!noLinks && noLinks.buttons.every((b, i) => Math.abs(b.left - none.buttons[i].left) <= 1),
              `agent map view, ${label}: without links, the column of Back to conversation and the switch has its middle where the column with Dependencies had it, within 1 px, at the same right edge`,
              { was, now, view: [none.view, noLinks && noLinks.view], buttons: noLinks && noLinks.buttons });
          }
        }
        await feed(f, engine, false);
      }
      await off();
    }
    if (p.reopen) await p.reopen();
  } finally {
    await layout(0).catch(() => {});
    await off().catch(() => {});
  }
}

/* A new conversation's page of `label`'s agent (`engine`) in the secondary side bar (New Conversation in the Sidebar,
   with that agent for new conversations, put back after), as wide as the side bar opens and with the side bar as wide
   as the editor area (Maximize Secondary Side Bar). `prepare(f)` gives the page `f` a conversation and its map, and
   resolves once the pill under the message box shows (by default the step's view with its turn ended, its map and
   links, given until the pill shows); the agent's program must be set up already where the page needs one. Turned
   from the conversation to the view: the view's column of buttons, or its buttons up in the bar at the top where the
   view is narrower than SIDE_MIN and the page draws no rail at rest, where the conversation's rail stood, and the
   view's scroll area running to the page's right edge (sideFaults); where the rail shows, the column's middle and
   right edge are the rail's within 1 px, at the left of the log's scroll bar as the rail is. The conversation is
   closed in the side bar, which is closed again, its width put back. */
async function sideBarCells(t, { engine, label, prepare }) {
  const { page, call, check, until, sleep } = t;
  const engineWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("engine").globalValue;').catch(() => undefined);
  const engineTo = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', v).catch(() => false);
  const pillShown = (f) => f.evaluate((sel) => { const n = document.querySelector(sel); return !!n && n.getClientRects().length > 0; }, PILL).catch(() => false);
  const given = prepare || (async (f) => {
    for (let i = 0; i < 5; i++) {
      await feed(f, engine, false);
      if (await until(async () => ((await pillShown(f)) ? true : null), 3000, 200)) return true;
    }
    return false;
  });
  await engineTo(engine);
  const opened = await call('await vscode.commands.executeCommand("agentTower.chat.openSidebar"); await vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar"); return true;').catch(() => false);
  if (!check(!!opened, `agent map view, ${label}: a new conversation opens in the secondary side bar`)) { await engineTo(engineWas === undefined ? null : engineWas); return; }
  /* The agent's page whose frame stands in the secondary side bar's part. */
  const inBar = () => until(async () => {
    const area = await page.locator(AUX).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$('#input')) || (await fr.evaluate(() => document.body.dataset.agent || '')) !== label) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
      } catch (_) { /* not ready */ }
    }
    return null;
  }, 30000, 300);
  let widened = false;
  let readied = null;
  try {
    for (const [at, widen] of [['in the secondary side bar', false], ['in the secondary side bar as wide as the editor area', true]]) {
      if (widen) {
        widened = await call('await vscode.commands.executeCommand("workbench.action.toggleMaximizedAuxiliaryBar"); return true;').catch(() => false);
        if (!check(!!widened, `agent map view, ${label}: Maximize Secondary Side Bar widens the side bar`)) break;
        await sleep(800);
      }
      const f = await inBar();
      if (!check(!!f, `agent map view, ${label} ${at}: its page is found`)) break;
      await f.evaluate(() => { const b = document.querySelector('#mapView .mv-side .mv-back'); if (b && document.body.classList.contains('map-view')) b.click(); }).catch(() => {});
      /* The conversation is given once; the page keeps it as the side bar widens. */
      if (readied !== f) readied = (await given(f)) ? f : null;
      if (!check(!!readied && (await pillShown(f)), `agent map view, ${label} ${at}: the page has a conversation and the pill shows under the message box`)) continue;
      await page.mouse.move(2, 2);
      const railBefore = await f.evaluate(readRail).catch(() => null);
      await f.click(PILL, { timeout: 5000 }).catch(() => f.evaluate((sel) => document.querySelector(sel).click(), PILL).catch(() => {}));
      const on = await until(async () => { const r = await f.evaluate(readView).catch(() => null); return r && r.on ? r : null; }, 10000, 200);
      if (!check(!!on, `agent map view, ${label} ${at}: the pill shows the view`)) continue;
      let sNow = null;
      let bad = [];
      await until(async () => { sNow = await f.evaluate(readSide).catch(() => null); bad = sideFaults(sNow, null); return !bad.length; }, 3000, 150).catch(() => {});
      alignRow(label, at, sNow);
      check(!bad.length, `agent map view, ${label} ${at}: the view's buttons stand where the conversation's rail stood, at the left of the scroll bar down the page's right edge, or in the bar at the top in a view narrower than ${MV.SIDE_MIN}px of a page that draws no rail at rest`,
        { faults: bad.slice(0, 8), view: sNow && sNow.view && sNow.view.width, up: sNow && sNow.up, rail: railBefore });
      if (railBefore && railBefore.drawn) {
        const shownNow = sNow ? sNow.buttons.filter((b) => b.box) : [];
        const mid = shownNow.length ? (Math.min(...shownNow.map((b) => b.box.top)) + Math.max(...shownNow.map((b) => b.box.bottom))) / 2 : NaN;
        const turned = { rail: railBefore, column: sNow && sNow.side ? { up: sNow.up, mid, right: sNow.side.right } : null };
        ALIGN.push({ page: label, at: `${at}, turning from the conversation to the view`, ...turned });
        check(!!sNow && !sNow.up && Math.abs(mid - railBefore.mid) <= 1 && Math.abs(sNow.side.right - railBefore.right) <= 1
          && !!railBefore.log && Math.abs(railBefore.right - (railBefore.log.right - railBefore.log.gutter)) <= 1,
          `agent map view, ${label} ${at}: turned to from the conversation, which draws its rail, the column's middle and right edge are the rail's, within 1 px, at the left of the scroll bar as the rail is`, turned);
      }
      await f.evaluate(() => { const b = document.querySelector('#mapView .mv-side .mv-back'); if (b) b.click(); }).catch(() => {});
      await until(async () => ((await f.evaluate(() => !document.body.classList.contains('map-view')).catch(() => false)) ? true : null), 10000, 200);
    }
  } finally {
    if (widened) await call('await vscode.commands.executeCommand("workbench.action.toggleMaximizedAuxiliaryBar"); return true;').catch(() => {});
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;').catch(() => {});
    await engineTo(engineWas === undefined ? null : engineWas);
  }
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root, reload } */
async function run(t) {
  const { page, call, check, until, frameWith, sleep } = t;
  ALIGN.length = 0;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const tabsNow = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom).map((x) => x.input.uri.toString());');
  const closeUri = (uri) => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.toString() === arg);
    if (t) await vscode.window.tabGroups.close(t); return !!t;`, uri).catch(() => false);
  try {
    await theme(THEMES[0][0]);
    const c = await common.open(t, 'agent-map-view');
    /* Each agent's page in the secondary side bar too, while its stand-in program serves it. */
    if (c) {
      try {
        await onePage(t, { f: c.f, engine: 'claude', label: 'Claude Code' }, theme);
        await sideBarCells(t, { engine: 'claude', label: 'Claude Code' });
      } finally { await c.close(); }
    }
    const cx = await CTR.codexPage(t);
    /* A Codex page settles first: until its own first view has come, a view sent to it can be drawn over. */
    const settled = cx ? await CTR.pageSettled(t, cx.chat) : null;
    if (check(!!cx && !!settled && settled.script, 'agent map view: a Codex page opens on the stand-in app-server and settles', settled)) {
      try {
        await onePage(t, { f: cx.chat, engine: 'codex', label: 'Codex' }, theme);
        /* The side bar's Codex page settles first too, and is given the view with its turn ended, so that no request
           hides its rail. */
        await sideBarCells(t, { engine: 'codex', label: 'Codex', prepare: async (sf) => {
          const ok = await CTR.pageSettled(t, sf);
          if (!ok || !ok.script) return false;
          for (let i = 0; i < 5; i++) {
            await feed(sf, 'codex', false);
            const r = await until(async () => { const x = await sf.evaluate(readView).catch(() => null); const e = await sf.evaluate(readEntries).catch(() => null);
              return x && x.box && !x.request && e && e.pill && e.pill.shown ? x : null; }, 4000, 200);
            if (r) return true;
          }
          return false;
        } });
      } finally { await closeUri(cx.uri); await CTR.dropStandIn(call); }
    }
    const before = await tabsNow();
    await call('return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");').catch(() => {});
    await sleep(1000);
    const oc = await frameWith(page, 'body[data-agent="OpenCode"] #input', 45000);
    const uri = ((await tabsNow()) || []).find((u) => !before.includes(u)) || '';
    if (check(!!oc, 'agent map view: an OpenCode page opens')) {
      const id = await oc.evaluate(() => document.body.dataset.conversation || '');
      const pageOf = async () => {
        for (const fr of page.frames()) {
          try { if (await fr.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return fr; } catch (_) { /* not ready */ }
        }
        return null;
      };
      /* The view kept for the conversation: its tab closed and the conversation opened again, then the window reloaded.
         A conversation with no message yet is not kept, so one is sent first. */
      const reopen = async () => {
        let f = await pageOf();
        if (!f) return;
        /* The page still holds the view this step gave it, whose rows the conversation's own next ones would be drawn into
           where their ids meet: the page is loaded again first, which draws the conversation as the extension has it. */
        await call('await vscode.commands.executeCommand("agentTower.chat.openConversation", arg); await vscode.commands.executeCommand("workbench.action.webview.reloadWebviewAction"); return true;', id).catch(() => false);
        f = await until(async () => {
          const fr = await pageOf();
          return fr && !(await fr.evaluate(() => /Run the tests and tell me what failed/.test(document.getElementById('log').textContent)).catch(() => true)) ? fr : null;
        }, 30000, 300);
        if (!check(!!f, 'agent map view, OpenCode: loaded again, the page draws the conversation as it is, not the view the step gave it', { id })) return;
        await f.fill('#input', 'Say: kept');
        await f.press('#input', 'Enter');
        await until(async () => ((await f.evaluate(() => document.querySelectorAll('#log .msg.reply').length).catch(() => 0)) >= 1 ? true : null), 30000, 300);
        const broken = await f.evaluate(() => document.querySelectorAll('#log .turn-broken').length).catch(() => -1);
        check(broken === 0, 'agent map view, OpenCode: the message sent then and its reply are drawn, with no part the page could not draw', broken);
        /* The conversation has nothing in the background now, so the pill shows only once the page is given a map: it is
           given the step's, and the pill clicked as soon as it shows. */
        await until(async () => {
          await f.evaluate((m) => window.postMessage(m, '*'), mapOf('opencode')).catch(() => {});
          await f.evaluate((s) => { const b = document.querySelector(s); if (b && !b.closest('#background').hidden && !document.body.classList.contains('map-view')) b.click(); }, PILL).catch(() => {});
          return (await f.evaluate(() => document.body.classList.contains('map-view')).catch(() => false)) ? true : null;
        }, 15000, 500);
        await closeUri(uri);
        await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => false);
        f = await until(pageOf, 30000);
        const back = f ? await until(async () => ((await f.evaluate(() => document.body.classList.contains('map-view')).catch(() => false)) ? true : null), 15000, 200) : null;
        check(!!back, 'agent map view, OpenCode: the view is kept for the conversation: its tab closed and the conversation opened again, the view shows', { id });
        /* Pressed, and still no agent map button of the page's own. */
        const pressedOn = (fr) => until(async () => { const e = await fr.evaluate(readEntries).catch(() => null); return e && !e.mapBtn && e.pill && e.pill.pressed === 'true' ? e : null; }, 10000, 200);
        if (f) {
          await page.mouse.move(2, 2);
          const e = await pressedOn(f);
          check(!!e, 'agent map view, OpenCode: opened again on the view, the pill says it is pressed', e || await f.evaluate(readEntries).catch(() => null));
        }
        if (typeof t.reload === 'function') {
          await t.reload();
          f = await until(pageOf, 90000);
          const after = f ? await until(async () => ((await f.evaluate(() => document.body.classList.contains('map-view')).catch(() => false)) ? true : null), 20000, 200) : null;
          check(!!after, 'agent map view, OpenCode: after a reload of the window the view shows again', { id });
          if (f) {
            await page.mouse.move(2, 2);
            const e = await pressedOn(f);
            check(!!e, 'agent map view, OpenCode: after the reload the pill says it is pressed', e || await f.evaluate(readEntries).catch(() => null));
          }
        }
        if (f) {
          await f.click('#mapView .mv-side .mv-back').catch(() => {});
          await until(async () => ((await f.evaluate(() => !document.body.classList.contains('map-view')).catch(() => false)) ? true : null), 10000, 200);
        }
      };
      try { await onePage(t, { f: oc, engine: 'opencode', label: 'OpenCode', reopen }, theme); } finally {
        const open = ((await tabsNow()) || []).filter((u) => !before.includes(u));
        for (const u of open) await closeUri(u);
      }
    }
    await sideBarCells(t, { engine: 'opencode', label: 'OpenCode' });
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    if (t.out) fs.writeFileSync(path.join(t.out, 'map-side-align.json'), JSON.stringify(ALIGN, null, 1));
  }
}

module.exports = { run: ownTabsClosed(run), readView, readEntries, readSide, readRail, sideFaults, sideBarCells, alignRow, ALIGN, faults, feed, LINKS };
