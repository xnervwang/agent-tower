// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the pill under the message box opens on each of the four kinds of chat page, for test/vscode/chat/run.js on the
 * fake backend: a Claude Code page (the stand-in claude program), a Codex page (the stand-in app-server), an OpenCode
 * page and an Antigravity page (the stand-in agy), each in a tab of the editor area. Every page is given the same
 * agent maps and links a host would send, one case after another, and the pill is clicked in each:
 *   - links to other conversations and nothing the conversation started: no pill under the box, on every page; on the
 *     Claude Code page /tasks and /workflows open the map's dialog over the page, as Claude Code's panel opens its
 *     agent map, and on no page does the pill open that dialog;
 *   - subagents, a background command and a timer, with links on every side: the agent map view in the conversation's
 *     place (chat/media/agent-map-view.js), the picture in three columns, the switch's Graph and Table with Graph
 *     pressed, Dependencies and Back to conversation; one picture of each page;
 *   - the switch's Table, then Back to conversation and the pill again: the view shows the tables, with Table pressed
 *     and Graph, Dependencies and Back to conversation still there, and Graph shows the picture again;
 *   - one background command and no links: the view, its picture in two columns, Dependencies there;
 *   - a timer alone (a Claude Code conversation's scheduled prompt, the others' wake-up), no links: the same;
 *   - one background command in a window whose Agent Tower gives no links: the view, Dependencies gone and the line that says links
 *     are not available in this window.
 * Each page's readings are those of the Claude Code page, case by case. While the step gives a page its maps and links,
 * the extension's own do not reach it, so that each picture is of the map the step gave. The readings are written to
 * agent-map-pages.json in the run's folder. The pages' tabs are closed and the channels put back.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const CTR = require('./cx-timeline-rows');
const agy = require('./agy');
const { ownTabsClosed } = require('./own-tabs');

const EDITOR = '#workbench\\.parts\\.editor';
const PILL = '#background > summary';
const BACK = '#mapView .mv-side .mv-back';
/* The mark on the maps and links the step gives, which the page then takes and none other (cases). */
const MINE = 'agentMapPagesStep';

/* The maps and links of the cases, as a host sends them (chat-panel.js postMap, postLinks). */
function fullMap(engine) {
  const now = Date.now();
  const sub = (i, title) => (engine === 'codex'
    ? { key: `subagent:0:amp-sub${i}`, kind: 'subagent', id: `amp-sub${i}`, title, dot: 'working', source: 'codex', lastActiveMs: now, startMs: now - 120000 }
    : { key: `subagent:0:amp-sub${i}`, kind: 'subagent', id: `amp-sub${i}`, pid: 0, command: '', title, startMs: now - 120000, stop: 'engine' });
  /* A Claude Code conversation's timer is a scheduled prompt; the others' a wake-up. */
  const timer = engine === 'claude'
    ? { scheduled: [{ key: 'scheduled:0:amp-cron', kind: 'scheduled', id: 'amp-cron', prompt: 'Look at the CI run again', cron: '*/20 * * * *', recurring: true, armed: true }] }
    : { wakeups: [{ key: 'wakeup:0:amp-wake', kind: 'wakeup', id: 'amp-wake', prompt: 'Look at the CI run again', everyMinutes: 20, dueMs: now + 600000 }] };
  return { type: 'agentMap', shown: true, me: { title: 'Pages of the agent map', dot: 'working' },
    subagents: [sub(1, 'Explore the parser'), sub(2, 'Read the tests')],
    background: [{ key: 'command:0:amp-bg', kind: 'command', id: 'amp-bg', pid: 0, command: 'npm run watch', title: '', startMs: now - 300000, stop: '' }],
    detached: [], runs: [], ...timer, now };
}
function workMap() {
  const now = Date.now();
  return { type: 'agentMap', shown: true, me: { title: 'Pages of the agent map', dot: 'working' }, subagents: [],
    background: [{ key: 'command:0:amp-only', kind: 'command', id: 'amp-only', pid: 0, command: 'npm run build -- --watch', title: '', startMs: now - 60000, stop: '' }],
    detached: [], runs: [], now };
}
/* A timer alone: the scheduled prompt of a Claude Code conversation, the others' wake-up. */
function timerMap(engine) {
  const full = fullMap(engine);
  return { type: 'agentMap', shown: true, me: { title: 'Pages of the agent map', dot: 'idle' }, subagents: [], background: [], detached: [], runs: [],
    ...(full.scheduled ? { scheduled: full.scheduled } : { wakeups: full.wakeups }), now: full.now };
}
const NONE = { type: 'agentMap', shown: false };
/* A supervisor and a conversation waiting on this one at the left, rows under this one's card, and who one waits on at
   the right. */
const LINKS = {
  key: 'test:agent-map-pages', title: 'Pages of the agent map',
  supervisors: [{ key: 'claude-code:bbbb0002-0000-4000-8000-000000000002', sourceId: 'claude-code', sessionId: 'bbbb0002-0000-4000-8000-000000000002', title: 'Page supervisor', lead: true, where: { kind: 'background' } }],
  manages: [],
  rows: [
    { number: '1', title: 'Draw the cards', state: 'doing' },
    { number: '2', title: 'Wait for the review', state: 'waiting', waitingOn: 'session',
      awaits: { kind: 'session', key: 'codex:t-amp-review', sourceId: 'codex', sessionId: 't-amp-review', title: 'Reviewer', where: { kind: 'background' } } },
    { number: '3', title: 'Pick a colour', state: 'waiting', waitingOn: 'user', question: 'Blue or green?' },
  ],
  waitedBy: [{ key: 'opencode:ses_ampwait', sourceId: 'opencode', sessionId: 'ses_ampwait', title: 'Integration', where: { kind: 'background' }, rows: [{ number: '4', title: 'Take the pages' }] }],
  relays: [], talks: [],
};

/* In the page: what shows of the agent map. `view`, the view in the conversation's place; `dialog`, the map's dialog
   open over the page (not the pane beside the view); the picture's headings and how many columns they stand in; the
   tables; the switch's two cells, which of them is pressed, Dependencies, Back to conversation; the line that says the
   links are not available; whether the pill shows. */
function readOpened() {
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden' && getComputedStyle(n).display !== 'none';
  const view = document.getElementById('mapView');
  const bg = document.getElementById('background');
  const dlg = bg && bg.open ? bg.querySelector('.map-dialog') : null;
  const on = document.body.classList.contains('map-view') && shown(view);
  const canvas = on && shown(view.querySelector('.mv-canvas'));
  const heads = canvas ? [...view.querySelectorAll('.mv-canvas svg .am-head')].map((t) => ({ text: t.textContent, x: t.getBoundingClientRect().left })) : [];
  const cols = [];
  for (const h of heads) if (!cols.some((x) => Math.abs(x - h.x) < 30)) cols.push(h.x);
  const btn = (sel) => on && shown(view.querySelector(sel));
  const pressed = on ? ['graph', 'table'].filter((m) => (view.querySelector(`.mv-mode-${m}`) || { getAttribute: () => '' }).getAttribute('aria-pressed') === 'true') : [];
  const note = on ? view.querySelector('.mv-note') : null;
  return {
    pill: !!bg && !bg.hidden && bg.getClientRects().length > 0,
    view: on, dialog: !!dlg && shown(dlg) && !document.body.classList.contains('map-pane'),
    canvas, tables: on && shown(view.querySelector('.mv-tables')), tableCount: on ? view.querySelectorAll('.mv-tables .mv-table-sec').length : 0,
    heads: heads.map((h) => h.text), columns: cols.length, cards: canvas ? view.querySelectorAll('.mv-canvas svg .am-things [data-key]').length : 0,
    graphCell: btn('.mv-mode-graph'), tableCell: btn('.mv-mode-table'), pressed: pressed.join(','), deps: btn('.mv-graph'), back: btn('.mv-back'),
    noLinks: !!note && shown(note) ? note.textContent : '',
  };
}

/* What a reading is compared on between the pages. */
const SHAPE = ['pill', 'view', 'dialog', 'canvas', 'tables', 'columns', 'graphCell', 'tableCell', 'pressed', 'deps', 'back'];
const shapeOf = (r) => (r ? Object.fromEntries(SHAPE.map((k) => [k, r[k]]).concat([['noLinks', !!r.noLinks]])) : null);

/* The pictures, each named where it is taken so that the feature list finds them. */
function pictureOf(shot, engine, opts) {
  switch (engine) {
    case 'claude': return shot('agent-map-view-pages-01-claude', opts);
    case 'codex': return shot('agent-map-view-pages-02-codex', opts);
    case 'opencode': return shot('agent-map-view-pages-03-opencode', opts);
    case 'antigravity': return shot('agent-map-view-pages-04-antigravity', opts);
    default: throw new Error(`no picture for ${engine}`);
  }
}

/* The cases on page `f` of `engine`: each one's reading, by the case's name. */
async function cases(t, { f, engine, label }) {
  const { page, check, shot, until } = t;
  const read = () => f.evaluate(readOpened).catch(() => null);
  const when = (ok, ms = 8000) => until(async () => { const r = await read(); return r && ok(r) ? r : null; }, ms, 150);
  /* Gives the page a map and links as a host sends them, marked as the step's own. */
  const post = async (map, links, off) => {
    await f.evaluate((m) => window.postMessage(m, '*'), { ...map, now: Date.now(), [MINE]: true }).catch(() => {});
    await f.evaluate((m) => window.postMessage(m, '*'), { type: 'agentLinks', links, off, now: Date.now(), [MINE]: true }).catch(() => {});
  };
  /* While the step runs on the page, the extension's own maps and links do not reach it: a window listener that comes
     before the page's own (one that captures, which a target's listeners run first) stops each agentMap and
     agentLinks message without the step's mark. The extension sends them as the conversation changes and again all at
     once at times (chat-panel.js postLinks), and one that came between a reading and the picture after it would draw
     another map than the one read. */
  await f.evaluate((mark) => {
    if (window.__agentMapPagesHold) return;
    window.__agentMapPagesHold = (e) => { const m = e && e.data; if (m && (m.type === 'agentMap' || m.type === 'agentLinks') && m[mark] !== true) e.stopImmediatePropagation(); };
    window.addEventListener('message', window.__agentMapPagesHold, true);
  }, MINE).catch(() => {});
  /* Waits up to 12 s for reading `ok`, the map and links given again every 1.5 s meanwhile, for a page that was still
     drawing the one before as they came. Resolves to the reading, or the last one. */
  const held = async (map, links, off, ok) => {
    for (let i = 0; i < 8; i++) {
      const r = await when(ok, 1500);
      if (r) return r;
      await post(map, links, off);
    }
    return read();
  };
  const leave = async () => {
    await f.evaluate((s) => { const b = document.querySelector(s); if (b && document.body.classList.contains('map-view')) b.click(); }, BACK).catch(() => {});
    await f.evaluate(() => { const bg = document.getElementById('background'); if (bg && bg.open) bg.open = false; }).catch(() => {});
    return when((r) => !r.view && !r.dialog, 8000);
  };
  /* A click on the pill, as a person's, the pointer then moved off it. */
  const pill = async () => {
    await page.mouse.move(2, 2);
    await f.click(PILL, { timeout: 5000 }).catch(() => f.evaluate((s) => { const b = document.querySelector(s); if (b) b.click(); }, PILL).catch(() => {}));
    await page.mouse.move(2, 2);
  };
  /* The map and links given until the pill shows, the pill clicked, and then what opened: the map's dialog as soon as it
     opens, else the view once it draws what `want` reads. */
  const openWith = async (map, links, off, want) => {
    await post(map, links, off);
    await held(map, links, off, (r) => r.pill);
    await pill();
    return held(map, links, off, (r) => r.dialog || (r.view && want(r)));
  };
  const LINKED = (r) => r.canvas && r.heads.includes('Supervised by') && r.cards >= 10;
  const out = {};
  await leave();

  // Links, nothing started: no pill; a Claude Code page's /tasks and /workflows open the dialog.
  await post(NONE, LINKS, false);
  out.linksOnly = await held(NONE, LINKS, false, (r) => !r.pill);
  check(!!out.linksOnly && !out.linksOnly.pill && !out.linksOnly.view && !out.linksOnly.dialog,
    `agent map pages, ${label}: with links to other conversations and nothing it started, the page has no pill under the message box`, out.linksOnly);
  if (engine === 'claude') {
    for (const cmd of ['/tasks', '/workflows']) {
      await f.fill('#input', cmd);
      await f.press('#input', 'Enter');
      const r = await when((x) => x.dialog, 5000) || await read();
      out[cmd.slice(1)] = r;
      check(!!r && r.dialog && !r.view, `agent map pages, ${label}: ${cmd} opens the map's dialog over the page, as Claude Code's panel opens its agent map`, r);
      await leave();
    }
  }

  // Subagents, a command and a timer, with links.
  const full = fullMap(engine);
  out.full = await openWith(full, LINKS, false, LINKED);
  check(!!out.full && out.full.view && !out.full.dialog, `agent map pages, ${label}: the pill opens the agent map view in the conversation's place, not the map's dialog`, out.full);
  check(!!out.full && out.full.columns === 3 && out.full.graphCell && out.full.tableCell && out.full.pressed === 'graph' && out.full.deps && out.full.back,
    `agent map pages, ${label}: with links on every side the view draws its picture in three columns, with Graph (pressed) and Table, Dependencies and Back to conversation`, out.full);
  /* The pill's tip, which the click brought up, gone before the picture: the pages' own tips (codex-chrome.js
     .cx-tip, claude-page-tip.js .cc-page-tip) go once neither the pointer nor the keyboard's focus is on the pill, as
     after a click elsewhere. Then the map and links again until the picture is the one read above: the extension's
     own links can come meanwhile. */
  await f.hover('#mapView .mv-title').catch(() => {});
  await f.evaluate(() => { const a = document.activeElement; if (a && a !== document.body && typeof a.blur === 'function') a.blur(); }).catch(() => {});
  const tipGone = await until(() => f.evaluate(() => ([...document.querySelectorAll('.cx-tip, .cc-page-tip')].some((n) => n.getClientRects().length > 0) ? null : true)).catch(() => null), 5000, 100);
  if (!tipGone) console.log(`  note  agent map pages, ${label}: the pill's tip still shows for the picture`);
  await post(full, LINKS, false);
  await held(full, LINKS, false, LINKED);
  await pictureOf(shot, engine, { on: page, part: EDITOR, features: ['agent-map-view'],
    expect: `A ${label} chat tab showing the agent map view in the conversation's place, above the message box: a drawing of small cards joined by thin lines in three columns, "Supervised by" and "Waiting on this" at the left, "This conversation" with its rows under way in the middle, "Started here" (two subagents, a background task, a timer) and "Waits on" at the right; at the right edge, halfway down, a column of four small buttons: a back arrow, the Graph and Table switch in one frame with Graph pressed, and Dependencies. Not: a plain list or the map's dialog in place of the drawing, a button missing from the column, a card cut off.` });

  // Table, back to the conversation and the pill again: the tables, the switch and the rest still there.
  await f.evaluate(() => { const b = document.querySelector('#mapView .mv-side .mv-mode-table'); if (b) b.click(); }).catch(() => {});
  await when((r) => r.tables && !r.canvas, 5000);
  await leave();
  out.tableKept = await openWith(full, LINKS, false, (r) => r.tables && r.tableCount >= 5);
  check(!!out.tableKept && out.tableKept.view && out.tableKept.tables && !out.tableKept.canvas && out.tableKept.pressed === 'table' && out.tableKept.graphCell && out.tableKept.deps && out.tableKept.back,
    `agent map pages, ${label}: Table chosen, the view opened again shows the tables with Table pressed, and Graph, Dependencies and Back to conversation beside them`, out.tableKept);
  await f.evaluate(() => { const b = document.querySelector('#mapView .mv-side .mv-mode-graph'); if (b) b.click(); }).catch(() => {});
  out.graphAgain = await held(full, LINKS, false, (r) => !r.tables && LINKED(r));
  check(!!out.graphAgain && out.graphAgain.canvas && !out.graphAgain.tables && out.graphAgain.pressed === 'graph' && out.graphAgain.columns === 3,
    `agent map pages, ${label}: Graph shows the picture in three columns again`, out.graphAgain);
  await leave();

  // One command, no links.
  const work = workMap();
  out.workOnly = await openWith(work, null, false, (r) => r.canvas && r.cards === 2 && !r.noLinks);
  check(!!out.workOnly && out.workOnly.view && out.workOnly.columns === 2 && out.workOnly.deps && !out.workOnly.noLinks,
    `agent map pages, ${label}: one command and no links, the view draws this conversation and what it started in two columns, Dependencies there`, out.workOnly);
  await leave();

  // A timer alone, no links.
  const timer = timerMap(engine);
  out.timerOnly = await openWith(timer, null, false, (r) => r.canvas && r.cards === 2 && !r.noLinks);
  check(!!out.timerOnly && out.timerOnly.view && out.timerOnly.columns === 2 && out.timerOnly.graphCell && out.timerOnly.tableCell && out.timerOnly.deps && out.timerOnly.back,
    `agent map pages, ${label}: a timer alone, the pill opens the view, its picture in two columns, with the switch, Dependencies and Back to conversation`, out.timerOnly);
  await leave();

  // No links in this window.
  out.linksOff = await openWith(work, null, true, (r) => r.canvas && !!r.noLinks);
  check(!!out.linksOff && out.linksOff.view && !out.linksOff.deps && !!out.linksOff.noLinks && out.linksOff.graphCell && out.linksOff.back,
    `agent map pages, ${label}: in a window that gives no links, the view says so and has no Dependencies`, out.linksOff);
  await leave();
  await post(NONE, null, false);
  await f.evaluate(() => { if (window.__agentMapPagesHold) window.removeEventListener('message', window.__agentMapPagesHold, true); delete window.__agentMapPagesHold; }).catch(() => {});
  return out;
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root, out } */
async function run(t) {
  const { page, call, check, until, sleep, frameWith, root } = t;
  const all = {};
  const tabsNow = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom).map((x) => x.input.uri.toString());');
  const closeUri = (uri) => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.toString() === arg);
    if (t) await vscode.window.tabGroups.close(t); return !!t;`, uri).catch(() => false);
  try {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    const c = await common.open(t, 'agent-map-pages');
    if (check(!!c && !!c.f, 'agent map pages: a Claude Code page opens on the stand-in claude')) {
      try { all.claude = await cases(t, { f: c.f, engine: 'claude', label: 'Claude Code' }); } finally { await c.close(); }
    }
    const cx = await CTR.codexPage(t);
    const settled = cx ? await CTR.pageSettled(t, cx.chat) : null;
    if (check(!!cx && !!settled && settled.script, 'agent map pages: a Codex page opens on the stand-in app-server and settles', settled)) {
      try { all.codex = await cases(t, { f: cx.chat, engine: 'codex', label: 'Codex' }); } finally { await closeUri(cx.uri); await CTR.dropStandIn(call); }
    }
    const before = await tabsNow();
    await call('return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");').catch(() => {});
    await sleep(1000);
    const oc = await frameWith(page, 'body[data-agent="OpenCode"] #input', 45000);
    if (check(!!oc, 'agent map pages: an OpenCode page opens')) {
      try { all.opencode = await cases(t, { f: oc, engine: 'opencode', label: 'OpenCode' }); } finally {
        for (const u of ((await tabsNow()) || []).filter((x) => !before.includes(x))) await closeUri(u);
      }
    }
    const k = agy.kit(t);
    const was = await k.was();
    let id = '';
    try {
      await k.channel({ FAKE_AGY_LOG: path.join(root, 'agent-map-pages-agy.jsonl') });
      const o = await k.open();
      id = o.id;
      if (check(!!o.f, 'agent map pages: an Antigravity page opens on the stand-in agy', o.id)) {
        await k.send(o.f, 'text Draw the map.');
        await until(() => k.answered('Draw the map.'), 20000, 300);
        all.antigravity = await cases(t, { f: o.f, engine: 'antigravity', label: 'Antigravity' });
      }
    } finally {
      if (id) await k.close(id);
      await k.putBack(was).catch(() => {});
    }
    /* Every page as the Claude Code page, case by case. */
    const base = all.claude || {};
    for (const engine of ['codex', 'opencode', 'antigravity']) {
      const mine = all[engine];
      if (!mine) continue;
      for (const name of ['linksOnly', 'full', 'tableKept', 'graphAgain', 'workOnly', 'timerOnly', 'linksOff']) {
        const a = shapeOf(base[name]), b = shapeOf(mine[name]);
        check(!!a && !!b && JSON.stringify(a) === JSON.stringify(b), `agent map pages, ${engine}: ${name} shows what the Claude Code page shows`, { claude: a, [engine]: b });
      }
    }
  } finally {
    if (t.out) fs.writeFileSync(path.join(t.out, 'agent-map-pages.json'), JSON.stringify(all, null, 1));
  }
}

module.exports = { run: ownTabsClosed(run), readOpened, fullMap, workMap, LINKS };
