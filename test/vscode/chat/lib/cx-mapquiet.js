// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two things the pages share, for test/vscode/chat/run.js.
 *
 * A quiet reply on a Codex page: a turn that answers only "-", one that answers only [[quiet]], and one that runs a
 * command and then answers [[quiet]] show none of their reply, their figures or the command's row, as the other pages
 * hide them; a turn that answers in words shows its reply.
 *
 * The time on a sub-agent's card on the agent map, as the map draws its second line again while it is open: on a
 * Codex page, a sub-agent last active when the map showed it reads "active now" on its card and in its hover; with the
 * page's clock 18 minutes on, the card reads "active 18m ago" and so does the hover the pointer brings up. On a Claude
 * Code and an OpenCode page, a running sub-agent's row: with the clock 5 minutes on, its hover text ends with the time
 * at the row's right. The map's list opened beside the agent map view, on the Codex and the OpenCode page, has no title
 * of its own, the view's bar already saying Agent map, and its Close is at its right end; the dialog /tasks opens over
 * the Claude Code page is titled Agent map.
 */
const CTR = require('./cx-timeline-rows');
const MAP_DIALOG = require('./map-dialog');
const common = require('./t3-replies-common');

const post = (chat, v) => chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
const closeTab = (call, uri) => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.toString() === arg);
  if (t) await vscode.window.tabGroups.close(t); return !!t;`, uri).catch(() => false);

/* In the page: whether the replies, the figures' rows and the calls' rows of the log show, and the user's messages. */
function readLog() {
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().height > 0;
  const of = (sel) => [...document.querySelectorAll(sel)].map((n) => ({ shown: shown(n), text: n.textContent.replace(/\s+/g, ' ').trim().slice(0, 80) }));
  return { users: of('#log .msg.user'), replies: of('#log .msg.reply'), figures: of('#log .figures-row'), tools: of('#log .tool') };
}

/* In the page: the sub-agent's card on the map, its second line, its right side, its hover text and the tip shown. */
function readCard(sel) {
  const card = document.querySelector(sel);
  const tip = document.querySelector('.cx-tip');
  const text = (n) => (n ? n.textContent.replace(/\u00a0/g, ' ') : '');
  return card ? {
    line: text(card.querySelector(':scope > .map-meta:not(.map-nums)')),
    right: text(card.querySelector(':scope > .map-nums')),
    hover: (card.dataset.tip || card.getAttribute('title') || '').replace(/\u00a0/g, ' '),
    shownTip: tip && !tip.hidden && tip.cxFor === card ? text(tip) : '',
    open: !!document.getElementById('background') && document.getElementById('background').open,
  } : null;
}

/* In the page: the top of the map's list, whether it is the pane beside the agent map view, its titles, the view's own
   title, and how far Close is from the list's right and left edges. */
function readTop() {
  const dlg = document.querySelector('#background .map-dialog');
  const top = dlg && dlg.querySelector('.map-top');
  const shut = top && top.querySelector('.map-close');
  if (!top || !shut) return null;
  const d = dlg.getBoundingClientRect(), s = shut.getBoundingClientRect();
  const view = document.querySelector('#mapView .mv-title');
  return { pane: document.body.classList.contains('map-pane'), titles: [...top.querySelectorAll('.map-title')].map((n) => n.textContent.trim()),
    viewTitle: view && view.getClientRects().length ? view.textContent.trim() : '', closeRight: Math.round(d.right - s.right), closeLeft: Math.round(s.left - d.left), width: Math.round(d.width) };
}
/* The list beside the agent map view has no title, the view's bar already saying Agent map, and its Close stays at
   its right end; the dialog /tasks opens over a Claude Code page keeps the title Agent map. */
function checkTop(check, top, who, pane) {
  if (pane) {
    check(!!top && top.pane && top.titles.length === 0 && top.viewTitle === 'Agent map',
      `${who}: the list beside the agent map view has no title of its own, one Agent map on the screen, the view's`, top);
    check(!!top && top.closeRight < 48 && top.closeLeft > top.width / 2, `${who}: and its Close is at the right end of its top`, top);
  } else {
    check(!!top && !top.pane && top.titles.length === 1 && top.titles[0] === 'Agent map', `${who}: the dialog /tasks opens over the page is titled Agent map`, top);
  }
}

/* Puts sub-agent `sub` on the map of page `f`, a page of `agent`, with the page's clock at now, and opens the map's list
   as a user does (lib/map-dialog.js): /tasks on a Claude Code page; on a Codex page a click on this conversation's own
   card in the picture the pill shows; on an OpenCode page, which shows a sub-agent's details for a click on its card, a
   click in the map's tables on the row of a command left running detached, which has no details of its own. The
   page's extension answers the map's opening with its own map: the sub-agent's is put on again after it, and the list
   opened again if that closed it. */
async function mapWith(f, sleep, sub, agent) {
  const put = () => f.evaluate(([s, more]) => window.postMessage({ type: 'agentMap', shown: true, me: { title: 'This one', dot: 'stopped' }, subagents: [{ ...s, startMs: Date.now() - (s.ago || 0), lastActiveMs: s.active ? Date.now() : 0 }],
    background: [], detached: more ? [{ key: 'detached:0:mq-watch', kind: 'detached', id: 'mq-watch', pid: 0, command: 'nohup ./watch.sh', title: '', startMs: Date.now() - 30000, stop: '' }] : [], runs: [], now: Date.now() }, '*'), [sub, agent === 'OpenCode']);
  const show = async () => {
    if (agent === 'Claude Code') return MAP_DIALOG.open(f);
    if (agent === 'Codex') return MAP_DIALOG.me(f);
    await MAP_DIALOG.table(f);
    return MAP_DIALOG.pick(f, /watch\.sh/);
  };
  const open = () => f.evaluate(() => { const bg = document.getElementById('background'); return !!bg && bg.open && !!bg.querySelector('.map-dialog'); });
  await put();
  await sleep(300);
  await show();
  await sleep(1500);
  await put();
  await sleep(300);
  if (!await open()) await show();
}
/* The page's clock `ms` on from now, on a message that does nothing else (a Stop that went through). */
const clockOn = (f, ms) => f.evaluate((by) => window.postMessage({ type: 'stopWork', ok: true, key: '', now: Date.now() + by }, '*'), ms);
const shutMap = (f) => MAP_DIALOG.leave(f).catch(() => {});

async function quiet(t, chat) {
  const { check, shot, until } = t;
  const now = Date.now();
  const at = (sec) => now - 120000 + sec * 1000;
  const turn = (id, from, tail) => [
    { type: 'userMessage', text: `Notice ${id}: a conversation you watch finished its turn.`, at: at(from) },
    { type: 'turnStart', turnId: id, at: at(from) },
    ...tail(from),
    { type: 'turnEnd', turnId: id, reason: 'endTurn', at: at(from + 4) },
  ];
  await post(chat, CTR.viewOf([
    ...turn('q0', 1, (f) => [{ type: 'text', delta: 'Noted, nothing to do.', at: at(f + 1) }]),
    ...turn('q1', 10, (f) => [{ type: 'text', delta: '-', at: at(f + 1) }]),
    ...turn('q2', 20, (f) => [{ type: 'text', delta: '[[quiet]]', at: at(f + 1) }]),
    ...turn('q3', 30, (f) => [
      { type: 'toolCall', id: 'mq-cmd', name: 'shell', input: { command: 'date -u' }, at: at(f + 1) },
      { type: 'toolResult', id: 'mq-cmd', output: 'Thu Jan  1 00:00:00 UTC 2026', at: at(f + 2) },
      { type: 'text', delta: '[[quiet]]', at: at(f + 3) },
    ]),
  ], now));
  const log = await until(() => chat.evaluate(readLog).then((r) => (r.users.length === 4 ? r : null)), 10000) || await chat.evaluate(readLog);
  check(log.users.length === 4 && log.users.every((u) => u.shown), 'a Codex page shows the four messages', log.users);
  const loud = log.replies.filter((r) => r.shown);
  check(loud.length === 1 && loud[0].text.includes('Noted, nothing to do.'), 'of the four replies only the one in words shows: "-", [[quiet]] and [[quiet]] after a command are hidden, as on the other pages', log.replies);
  check(!log.replies.some((r) => r.shown && (/\[\[quiet\]\]/.test(r.text) || r.text === '-' || r.text === '')),
    'no dash, no empty list and no "[[quiet]]" in words on the page', log.replies);
  /* A Codex page draws the figures of a turn that answered in words inside its reply; each quiet turn's are a row of
     their own, hidden with the reply. */
  check(log.figures.filter((r) => !r.shown).length >= 3, "the three quiet turns' figures are hidden with their replies", log.figures);
  check(log.tools.length >= 1 && log.tools.every((r) => !r.shown), 'the command run before a [[quiet]] reply is hidden with it', log.tools);
  await CTR.pointerAway(chat);
  await shot('cx-mapquiet-quiet', { features: ['codex-quiet-reply-hidden'], part: '#workbench\\.parts\\.editor',
    expect: 'A Codex conversation with four messages, each "Notice q0…" to "Notice q3…" in your message\'s box across the log, Codex\'s faint green fill with a green bar down its left. Only under the first is a reply, "Noted, nothing to do."; the other three have no reply under them, no dash, no "[[quiet]]", no figures and no command row.' });
}

async function codexCard(t, chat) {
  const { check, shot, until, sleep } = t;
  const sel = '#background .map-card.bg-subagent';
  await mapWith(chat, sleep, { key: 'subagent:mq-dirac', kind: 'subagent', id: 'mq-dirac', title: 'Dirac', dot: 'stopped', active: true, unseen: true, ago: 60000 }, 'Codex');
  const first = await until(() => chat.evaluate(readCard, sel).then((r) => (r && r.line ? r : null)), 8000) || await chat.evaluate(readCard, sel);
  check(!!first && first.line === 'active now' && /\nactive now$/.test(first.hover), "a Codex sub-agent last active as the map shows it: its card and its hover say active now", first);
  checkTop(check, await chat.evaluate(readTop), 'Codex', true);
  await clockOn(chat, 18 * 60000);
  const later = await until(() => chat.evaluate(readCard, sel).then((r) => (r && r.line === 'active 18m ago' ? r : null)), 5000) || await chat.evaluate(readCard, sel);
  check(!!later && later.line === 'active 18m ago', 'with the clock 18 minutes on, the card reads active 18m ago', later);
  check(!!later && /\nactive 18m ago$/.test(later.hover) && !/active now/.test(later.hover), 'and its hover text says the same time', later && later.hover);
  await chat.hover(sel, { timeout: 5000 }).catch(() => {});
  const hovered = await until(() => chat.evaluate(readCard, sel).then((r) => (r && r.shownTip ? r : null)), 3000) || await chat.evaluate(readCard, sel);
  check(!!hovered && /active 18m ago$/.test(hovered.shownTip), 'the hover the pointer brings up reads active 18m ago', hovered && hovered.shownTip);
  await shot('cx-mapquiet-tip', { features: ['agent-map-hover-time'], part: '#workbench\\.parts\\.editor',
    expect: 'A Codex conversation with the agent map in its place and the map\'s list beside the picture: a sub-agent card named Dirac with a bell, "active 18m ago" under its name, and a dark tip under the pointer reading "Dirac", "Has a reply you have not read." and "active 18m ago".' });
  await CTR.pointerAway(chat);
  await shutMap(chat);
}

/* A running sub-agent's row on a Claude Code or OpenCode page (`who`): its hover text ends with its right side. */
async function rowCard(t, f, who) {
  const { check, until, sleep } = t;
  const sel = '#background .map-card.bg-subagent';
  await mapWith(f, sleep, { key: 'subagent:mq-explore', kind: 'subagent', id: 'mq-explore', title: 'Explore the repository', ended: false }, who);
  const first = await until(() => f.evaluate(readCard, sel).then((r) => (r && r.right ? r : null)), 8000) || await f.evaluate(readCard, sel);
  check(!!first && !!first.right && first.hover.endsWith(` · ${first.right}`), `${who}: a running sub-agent's row, its hover text ending with the time at its right`, first);
  checkTop(check, await f.evaluate(readTop), who, who !== 'Claude Code');
  await clockOn(f, 5 * 60000);
  const later = await until(() => f.evaluate(readCard, sel).then((r) => (r && /^5m \d+s$/.test(r.right) ? r : null)), 5000) || await f.evaluate(readCard, sel);
  check(!!later && /^5m \d+s$/.test(later.right) && later.hover.endsWith(` · ${later.right}`),
    `${who}: with the clock 5 minutes on, the row says it has run 5m and its hover text says the same`, later);
  await shutMap(f);
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, frameWith, sleep } = t;
  const opened = await CTR.codexPage(t);
  if (check(!!opened, 'a Codex page opens on the stand-in app-server')) {
    try {
      await quiet(t, opened.chat);
      await codexCard(t, opened.chat);
    } finally {
      await closeTab(call, opened.uri);
      await CTR.dropStandIn(call);
    }
  }
  const c = await common.open(t, 'cx-mapquiet');
  if (c) {
    try { await rowCard(t, c.f, 'Claude Code'); } finally { await c.close(); }
  }
  const before = await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom).map((x) => x.input.uri.toString());');
  await call('return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");').catch(() => {});
  await sleep(1000);
  const oc = await frameWith(page, 'body[data-agent="OpenCode"] #input', 45000);
  const after = await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom).map((x) => x.input.uri.toString());');
  if (check(!!oc, 'an OpenCode page opens')) {
    try { await rowCard(t, oc, 'OpenCode'); } finally { await closeTab(call, after.find((u) => !before.includes(u)) || ''); }
  }
}

module.exports = { run };
