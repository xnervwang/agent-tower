// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A tab kept open on a long conversation of each agent, for test/vscode/chat/run.js on the fake backend: Agent Tower's
 * own chat panel (chat/src/ui/chat-panel.js) in a tab of this window, on a conversation of the test's whose live turns
 * the step plays into the panel, as an engine sends them. A Claude Code or OpenCode conversation opens with the latest
 * turns whose messages and replies make about CAP - OVER rows, cut from a longer replay, and turns of three rows come
 * in; a Codex conversation opens with about CAP rows as its engine gives it, its older turns from history({ before }),
 * and turns of CALLS shell calls each come in.
 *
 * On every agent's page: while the view is within its cap (on a Codex page, within OVER rows over it) nothing goes;
 * the turn that takes it over puts the earliest whole turns back behind Show older messages, until the host's view and
 * the page's log are OVER rows under the cap (on a Codex page, within it); the row the reader is on stays where it is
 * on the screen as they go; and the turns that went come back above the rows (Show older messages on a Claude Code or
 * OpenCode page, the reader near the top on a Codex page), each row as it was. On a Claude Code page also: the rows
 * brought back count on top of the cap, so the next turns put none back until they take the view over that; a turn the
 * reader is on keeps its rows; a bookmarked reply that went is still in the Bookmarks panel, and Show in session brings
 * it back and goes to it; a step back from the first of your messages in the view brings the one before it back and
 * goes to it; and nothing goes while a turn is written, its earliest calls going once it ends. On a Codex page also:
 * turns as Codex's engine replays them (no usage, a row of the files a turn changed, now and then one that failed)
 * count every row the page draws, so that after each of them the view is within OVER rows over the cap, and the log
 * has an element for each row of the view. The steps that go before whole turns are lib/steps-cap.js's. What each
 * check saw is in <out>/view-cap-<agent>.json.
 */
const fs = require('fs');
const path = require('path');

const CAP = 600;
const OVER = 100;
const CALLS = 40;
/* Codex's older turns a page of its history({ before }) gives. */
const CODEX_PAGE = 20;
const AGENTS = ['claude', 'opencode', 'codex'];
const NAMES = { claude: 'Claude Code', opencode: 'OpenCode', codex: 'Codex' };

/* A short turn: its message, a reply and what it cost: three rows. */
function turn(n) {
  const at = Date.now() - 3 * 3600e3 + n * 1000;
  return [
    { type: 'turnStart', turnId: `t${n}`, at },
    { type: 'userMessage', messageId: `u${n}`, text: `message ${n}`, at },
    { type: 'text', delta: `reply ${n}`, at: at + 1 },
    { type: 'usage', input: 10, output: 5, contextUsed: 15, costUsd: 0.01, at: at + 2 },
    { type: 'turnEnd', turnId: `t${n}`, reason: 'endTurn', at: at + 3 },
  ];
}
const turns = (from, to) => { const out = []; for (let n = from; n <= to; n++) out.push(...turn(n)); return out; };
/* A turn as Codex's engine replays one (src/engines/codex/mapper.js historyEvents): no usage; its message, a thought, a
   reply, a command, a change of a file and the row of the files the turn changed, seven rows with its figures; every
   tenth one failed, three rows: its message, the error and its figures. */
function codexTurn(n) {
  const at = Date.now() - 1800e3 + n * 1000;
  const out = [{ type: 'turnStart', turnId: `x${n}`, at }, { type: 'userMessage', messageId: `ux${n}`, text: `codex ${n}`, at }];
  if (n % 10 === 0) return [...out, { type: 'turnEnd', turnId: `x${n}`, reason: 'error', error: { kind: 'contextTooLong', message: 'Your input exceeds the context window of this model.' }, at: at + 1 }];
  return [...out, { type: 'reasoning', delta: 'Thinking.', at }, { type: 'text', delta: `codex reply ${n}`, replyId: `mx${n}`, at },
    { type: 'toolCall', id: `xc${n}`, name: 'shell', input: { command: 'echo hi', cwd: '/w' }, at }, { type: 'toolResult', id: `xc${n}`, content: 'hi\n', isError: false, at },
    { type: 'toolCall', id: `xf${n}`, name: 'apply_patch', input: { patchText: '*** Begin Patch\n*** Update File: /w/a.txt\n@@ -1 +1 @@\n-old\n+new\n*** End Patch', path: '/w/a.txt' }, at },
    { type: 'toolResult', id: `xf${n}`, content: '/w/a.txt', isError: false, at },
    { type: 'other', kind: 'turn/diff/updated', id: `diff:x${n}`, turnId: `x${n}`, title: 'Changed a.txt (+1 -1)', status: 'done',
      text: 'diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1 +1 @@\n-old\n+new\n', at },
    { type: 'turnEnd', turnId: `x${n}`, reason: 'endTurn', at: at + 5 }];
}
/* A turn of `calls` shell calls before its reply: calls + 3 rows; without its end with `open`. */
function busy(n, calls = CALLS, open = false) {
  const at = Date.now() - 3600e3 + n * 1000;
  const out = [{ type: 'turnStart', turnId: `b${n}`, at }, { type: 'userMessage', messageId: `ub${n}`, text: `busy ${n}`, at }];
  for (let k = 0; k < calls; k++) {
    out.push({ type: 'toolCall', id: `b${n}-${k}`, name: 'Bash', input: { command: `echo ${n}.${k}` }, at: at + 1 });
    out.push({ type: 'toolResult', id: `b${n}-${k}`, content: `${n}.${k}`, isError: false, at: at + 1 });
  }
  out.push({ type: 'text', delta: `busy reply ${n}`, at: at + 2 });
  out.push({ type: 'usage', input: 10, output: 5, contextUsed: 15, costUsd: 0.01, at: at + 3 });
  if (!open) out.push({ type: 'turnEnd', turnId: `b${n}`, reason: 'endTurn', at: at + 4 });
  return out;
}

/* In the extension host: a chat page of a conversation of `engine` in a tab, its view the replay of `events`; with
   `older`, history({ before }) gives CODEX_PAGE turns of them before each place. live(events) plays events into the
   panel as the conversation's own; info() says what the view holds. */
const OPEN = `
  const path = require('path');
  const ext = vscode.extensions.getExtension('xnervwang.agent-tower');
  const chatDir = path.join(ext.extensionPath, 'chat');
  const { ChatPanel } = require(path.join(chatDir, 'src', 'ui', 'chat-panel.js'));
  const pages = require(path.join(chatDir, 'src', 'host', 'turn-pages.js'));
  const listeners = new Set();
  const asked = [];
  const older = Array.isArray(arg.older) ? arg.older : null;
  const history = async (o) => {
    asked.push(o && o.before);
    const end = o && Number.isInteger(o.before) ? o.before : older.length;
    const from = Math.max(0, end - arg.page);
    return [...(from > 0 ? [{ type: 'earlierHistory', before: from }] : []), ...older.slice(from, end).flat()];
  };
  const conversation = { id: arg.id, engine: arg.engine, cwd: arg.cwd, title: 'View cap ' + arg.engine,
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    send: async () => ({ type: 'turnEnd', reason: 'endTurn' }),
    abort: async () => {}, setModel: async () => {}, dispose: () => {}, ...(older ? { history } : {}) };
  const panel = vscode.window.createWebviewPanel('agentTowerTestViewCap', 'View cap ' + arg.engine, vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
  const chat = new ChatPanel({ vscode, panel, extensionUri: vscode.Uri.file(chatDir), conversation, listModels: async () => [], respond: () => {}, history: [] });
  chat.replay(arg.events);
  const info = () => {
    const users = chat.state.items.filter((i) => i.kind === 'user').map((i) => i.text);
    const kinds = Array.isArray(chat.events) ? pages.kindsOf(chat.events, chat.state.engine) : { prompts: -1, steps: -1 };
    return { rows: Array.isArray(chat.events) ? pages.rowsOf(chat.events, chat.state.engine) : -1, prompts: kinds.prompts, steps: kinds.steps,
      line: pages.stepLine(kinds.prompts) + (chat.fetchedRows || 0), olderSteps: chat.state.items.filter((i) => i.olderSteps === true).length, items: chat.state.items.length,
      shown: chat.state.items.filter((i) => i.kind !== 'figures' && i.hidden !== true).length, earlier: !!chat.state.earlier,
      held: chat.olderHeld ? chat.olderHeld.events.length : 0, fetched: chat.fetchedRows || 0, reading: chat.readingId || '', asked: asked.slice(),
      first: users[0] || '', last: users[users.length - 1] || '',
      prev: (() => { const h = chat.olderHeld ? chat.olderHeld.events : []; for (let i = h.length - 1; i >= 0; i--) if (h[i] && h[i].type === 'userMessage') return h[i].text; return ''; })() };
  };
  globalThis.__agentTowerViewCap = { chat, panel, info,
    live: (events) => { for (const ev of events) for (const l of [...listeners]) l(ev); return info(); },
    mark: (text) => { const it = chat.state.items.find((i) => i.kind === 'text' && i.text === text); if (it) chat.post({ type: 'marks', add: [it.id] }); return it ? it.id : ''; },
    /* The view's items as rows of words, whatever their ids: the first n of them. */
    look: (n) => chat.state.items.slice(0, n).map((i) => [i.kind, i.text || '', i.name || '', i.summary || ''].join('|')),
    has: (text) => chat.state.items.some((i) => i.text === text),
    idOf: (text) => (chat.state.items.find((i) => i.text === text) || {}).id || '',
    user: (k) => (chat.state.items.filter((i) => i.kind === 'user')[k] || {}).text || '' };
  return info();
`;
const L = 'globalThis.__agentTowerViewCap';

/* In the page: the rows of the log in order (those in its blocks too), each as { id, words, top }: the words of the
   conversation it shows (its message, reply or command), whatever else the row draws around them, and how far below the
   log's top it starts. */
function logRows() {
  const log = document.getElementById('log');
  const top = log.getBoundingClientRect().top;
  const rows = [...log.children].flatMap((x) => (x.classList.contains('log-block') ? [...x.children] : [x])).filter((n) => n.dataset && /^i\d+$/.test(n.dataset.id || ''));
  const said = (n) => { const out = []; const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); for (let t = w.nextNode(); t; t = w.nextNode()) out.push(t.nodeValue); return out.join(' ').replace(/\s+/g, ' '); };
  return rows.map((n) => ({ id: n.dataset.id, words: (said(n).match(/(?:busy reply|reply|message|busy) \d+|echo \d+\.\d+/g) || []).join(' '), top: Math.round(n.getBoundingClientRect().top - top) }))
    .filter((r) => r.words);
}
/* In the page: what the log shows of its rows: how many, the first and last message, the log's scroll, and whether its
   top offers Show older messages. */
function logState() {
  const log = document.getElementById('log');
  const rows = [...log.querySelectorAll(':scope > [data-id], :scope > .log-block > [data-id]')].filter((n) => /^i\d+$/.test(n.dataset.id));
  const said = (n) => { const out = []; const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); for (let t = w.nextNode(); t; t = w.nextNode()) out.push(t.nodeValue); return out.join(' ').replace(/\s+/g, ' '); };
  const words = rows.map(said);
  const own = /(?:^|[^\w])((?:message|busy) \d+)(?:$|[^\w])/;
  const msg = () => { for (const w of words) { const m = own.exec(w); if (m) return m[1]; } return ''; };
  const lastMsg = () => { for (let i = words.length - 1; i >= 0; i--) { const m = own.exec(words[i]); if (m) return m[1]; } return ''; };
  const b = log.querySelector('.earlier button');
  return { rows: rows.length, first: msg(), last: lastMsg(), top: log.scrollTop, height: log.scrollHeight, view: log.clientHeight,
    atEnd: log.scrollHeight - log.clientHeight - log.scrollTop < 30, older: !!b && !b.hidden && b.getClientRects().length > 0 && /Show older messages/.test(b.textContent) };
}
/* In the page: the elements of the log that draw a row of the view, each with the row's id (i<n>, media/chat.js), those
   inside another row too (a turn's figures on its reply's line). */
function drawnRows() {
  const log = document.getElementById('log');
  let n = 0;
  for (const e of log.querySelectorAll('[data-id]')) if (/^i\d+$/.test(e.dataset.id)) n++;
  return n;
}
/* In the page: how far below the log's top the row with the words `words` (whole words) starts, or null without one. */
function offsetOf(words) {
  const log = document.getElementById('log');
  const rows = [...log.querySelectorAll(':scope > [data-id], :scope > .log-block > [data-id]')];
  const re = new RegExp(`(^|[^\\w])${words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\w])`);
  const said = (n) => { const out = []; const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); for (let t = w.nextNode(); t; t = w.nextNode()) out.push(t.nodeValue); return out.join(' ').replace(/\s+/g, ' '); };
  const row = rows.find((n) => re.test(said(n)));
  return row && row.getClientRects().length ? Math.round(row.getBoundingClientRect().top - log.getBoundingClientRect().top) : null;
}
/* In the page: how far below the log's top the row of item `id` starts, null when the log does not show it; and the
   log's scroll. */
function rowAt(id) {
  const log = document.getElementById('log');
  const n = id ? log.querySelector(`:scope > [data-id="${id}"], :scope > .log-block > [data-id="${id}"]`) : null;
  return { offset: n && n.getClientRects().length ? Math.round(n.getBoundingClientRect().top - log.getBoundingClientRect().top) : null,
    top: Math.round(log.scrollTop), atEnd: log.scrollHeight - log.clientHeight - log.scrollTop < 30, view: log.clientHeight };
}
/* In the page: puts the row of item `id` `offset` below the log's top, laid out first; its offset after. */
async function placeId([id, offset]) {
  const log = document.getElementById('log');
  const n = log.querySelector(`:scope > [data-id="${id}"], :scope > .log-block > [data-id="${id}"]`);
  if (!n) return null;
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  for (let i = 0; i < 4; i++) { log.scrollTop += n.getBoundingClientRect().top - log.getBoundingClientRect().top - offset; await frame(); }
  return Math.round(n.getBoundingClientRect().top - log.getBoundingClientRect().top);
}
const toEnd = () => { const log = document.getElementById('log'); log.scrollTop = log.scrollHeight; return true; };
/* In the page: the log scrolled to its top, from a little below it so that the log has a scroll to tell. */
const toTop = () => { const log = document.getElementById('log'); log.scrollTop = Math.min(80, log.scrollHeight); requestAnimationFrame(() => { log.scrollTop = 0; }); return true; };

/* t: { page, call, check, shot, until, sleep, frameWith, out, folder } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, out, folder } = t;
  for (const engine of AGENTS) {
    const name = NAMES[engine];
    const id = `view-cap-${engine}`;
    const seen = { engine };
    const note = (k, v) => { seen[k] = v; console.log(`  note  view-cap ${engine} ${k}: ${JSON.stringify(v)}`); };
    /* Claude Code's and OpenCode's replay is cut to its latest SHOWN_ROWS rows, turns 201 to 400; Codex's engine gives
       turns 101 to 300 and the 100 before them a page at a time. */
    const codex = engine === 'codex';
    const older = codex ? Array.from({ length: 100 }, (_, i) => turn(i + 1)) : null;
    const events = codex ? [{ type: 'earlierHistory', before: 100 }, ...turns(101, 300)] : turns(1, 400);
    const opened = await call(OPEN, { id, engine, cwd: folder, events, older, page: CODEX_PAGE }, 120000);
    note('opened', opened);
    const chat = await frameWith(page, '#input', 60000, id);
    if (!check(!!chat, `view-cap: the chat page of a long ${name} conversation opens`)) continue;
    const info = () => call(`return ${L}.info();`);
    const live = (evs) => call(`return ${L}.live(arg);`, evs, 60000);
    /* The log once its rows stop changing: what it shows the same for over a second. */
    const steady = async () => {
      let last = null, since = Date.now();
      const by = Date.now() + 30000;
      while (Date.now() < by) {
        const s = await chat.evaluate(logState).catch(() => null);
        const key = s && `${s.rows}|${s.first}|${s.last}|${s.height}`;
        if (key && key === last) { if (Date.now() - since >= 1200) return s; } else { last = key; since = Date.now(); }
        await sleep(150);
      }
      return chat.evaluate(logState).catch(() => null);
    };
    const lastN = codex ? 300 : 400;
    await until(() => chat.evaluate((w) => document.getElementById('log').innerText.includes(w), `reply ${lastN}`).catch(() => false), 60000, 200);
    await chat.evaluate(toEnd);
    const start = await steady();
    note('start', start);
    check(codex ? opened.rows === CAP : opened.prompts === CAP - OVER - 2, codex ? `view-cap: a long ${name} conversation opens with its latest ${CAP} rows in the view and in the log`
      : `view-cap: a long ${name} conversation opens with the latest turns whose messages and replies make ${CAP - OVER} rows at most, in the view and in the log`, { opened, start });
    check(!!start && start.rows >= opened.shown - 10 && start.rows <= opened.shown, `view-cap: the ${name} page's log has the rows of its view`, { opened, start });

    /* Turns come in at the log's end. On a Codex page the first two take the view to 686 rows, within OVER over the cap,
       and the third to 729; on the others turns of three rows take its messages and replies to the cap, and one more
       over it. */
    const firstRows = (await chat.evaluate(logRows)).slice(0, 30);
    const firstItems = await call(`return ${L}.look(60);`);
    let b = 1;
    let m = 1001;
    /* The turns that take the view to the edge of its cap, the rows brought back counting on top, and then one turn
       that takes it over. */
    const toEdge = async () => {
      if (codex) { let s = await info(); for (let k = 0; k < 8 && s.rows + CALLS + 3 <= CAP + s.fetched + OVER; k++) s = await live(busy(b++)); return s; }
      const s = await info();
      const n = Math.max(0, Math.floor((CAP + s.fetched - s.prompts) / 3));
      const evs = [];
      for (let k = 0; k < n; k++) evs.push(...turn(m++));
      return n ? live(evs) : s;
    };
    const over = () => (codex ? live(busy(b++)) : live(turn(m++)));
    let got = codex ? await live([...busy(b++), ...busy(b++)]) : await toEdge();
    const within = await steady();
    note('within', { got, within });
    check((codex ? got.rows === CAP + 2 * (CALLS + 3) : got.prompts > CAP - 3 && got.prompts <= CAP) && got.first === opened.first && within.first === start.first,
      codex ? `view-cap: on a ${name} page, turns that leave the view within ${OVER} rows over its cap put nothing back`
        : `view-cap: on a ${name} page, turns that leave its messages and replies within its ${CAP} rows put nothing back`, { got, within });
    await chat.evaluate(toEnd);
    await sleep(600);
    got = await over();
    const trimmed = await steady();
    note('trimmed', { got, trimmed });
    check((codex ? got.rows <= CAP && got.rows > CAP - 20 : got.prompts <= CAP - OVER && got.prompts > CAP - OVER - 10) && got.earlier && got.first !== opened.first,
      codex ? `view-cap: on a ${name} page, the turn that takes the view over puts its earliest whole turns back, until it is within its ${CAP} rows`
        : `view-cap: on a ${name} page, the turn that takes its messages and replies over puts its earliest whole turns back, until they are ${OVER} rows under its ${CAP}`, got);
    check(!!trimmed && trimmed.rows <= got.shown && trimmed.rows >= got.shown - 10 && trimmed.rows < within.rows && trimmed.first === got.first && trimmed.atEnd,
      `view-cap: and the ${name} page's log keeps only those, at its end, with the turn just come in last`, { got, within: within.rows, trimmed });
    if (!codex) {
      await chat.evaluate(toTop);
      await sleep(500);
      check((await chat.evaluate(logState)).older, `view-cap: the top of the ${name} page's log then offers Show older messages`);
    }

    /* The turns that went come back above the rows, each as it was. */
    const t0 = Date.now();
    let back = null;
    for (let k = 0; k < 6; k++) {
      await chat.evaluate(toTop);
      await sleep(400);
      if (!codex) await chat.click('#log > .earlier > button', { timeout: 10000 }).catch(() => {});
      await steady();
      const rows = await chat.evaluate(logRows);
      if (rows.some((r) => r.words === firstRows[0].words)) { back = rows; break; }
    }
    const at = back ? back.findIndex((r) => r.words === firstRows[0].words) : -1;
    const again = at >= 0 ? back.slice(at, at + firstRows.length).map((r) => r.words) : [];
    const all = await call(`return ${L}.look(100000);`);
    const from = all.indexOf(firstItems[0]);
    const items = from >= 0 ? all.slice(from, from + firstItems.length) : [];
    const same = again.length === firstRows.length && again.every((x, i) => x === firstRows[i].words) && items.length === firstItems.length && items.every((x, i) => x === firstItems[i]);
    note('back', { ms: Date.now() - t0, at, from, same, after: await info() });
    check(at >= 0 && from >= 0 && same, `view-cap: on a ${name} page, the turns that went come back above the rows, each row as it was`,
      { first: firstRows.slice(0, 3), again: again.slice(0, 3), items: firstItems.slice(0, 3), back: items.slice(0, 3) });

    /* The row the reader is on stays where it is on the screen as the turns before it go. */
    await chat.evaluate(toEnd);
    await sleep(500);
    if ((await info()).fetched > 0) await toEdge();
    await steady();
    const before = await info();
    const target = await call(`return ${L}.user(60);`);
    await chat.locator('#log').hover().catch(() => {});
    await t.page.mouse.wheel(0, -400).catch(() => {});
    await sleep(300);
    const placed = target ? await chat.evaluate(placeId, [await call(`return ${L}.idOf(arg);`, target), 140]) : null;
    await sleep(800);
    const told = (await info()).reading;
    let moved = null;
    for (let k = 0; k < 6; k++) { moved = await over(); if (moved.first !== before.first) break; }
    await steady();
    const after = await chat.evaluate(rowAt, await call(`return ${L}.idOf(arg);`, target));
    const offset = after.offset;
    note('reading', { target, placed, told, after, before, moved });
    check(!!target && moved && moved.first !== before.first && placed !== null && offset !== null && Math.abs(offset - placed) <= 3,
      `view-cap: on a ${name} page, the row the reader is on stays where it is on the screen as the turns above it go`, { target, placed, offset, before: before.first, after: moved && moved.first });

    if (engine === 'claude') await claudeOnly({ t, chat, info, live, steady, note, check, shot, b, sleep, toEdge, over });
    else if (codex) {
      /* Turns as Codex's engine replays them come in, each counted by every row the page draws. */
      await chat.evaluate(toEnd);
      await sleep(400);
      /* The most rows after a turn, less those brought back, which count on top of the cap; the first turn after which
         the host counts other than the rows its view has. */
      let most = 0;
      let off = null;
      let s = await info();
      for (let k = 1; k <= 60; k++) {
        s = await live(codexTurn(k));
        most = Math.max(most, s.items - s.fetched);
        if (!off && s.rows !== s.items) off = { k, rows: s.rows, items: s.items };
      }
      await chat.evaluate(toEnd);
      await steady();
      const drawn = await chat.evaluate(drawnRows);
      note('replayed', { most, off, s, drawn });
      check(!off && most <= CAP + OVER && s.earlier, `view-cap: on a ${name} page, turns as Codex's engine replays them count every row it draws: after each, at most ${CAP + OVER} rows besides those brought back`, { most, off, s });
      check(drawn === s.items, `view-cap: and the ${name} page's log has an element for each row of the view`, { drawn, items: s.items });
    } else {
      await chat.evaluate(toEnd);
      await sleep(400);
    }
    const look = { features: ['view cap'], part: '#workbench\\.parts\\.editor',
      expect: codex ? `A chat page of a long made-up ${name} conversation at the end of its log after turns as Codex's engine replays them came in: the turn of "codex 59" with its thought, its reply "codex reply 59", a Shell row of echo hi with its output, an Edit of a.txt with its change and a row of the files the turn changed, then "codex 60" and the error it failed with; nothing broken in the rows.`
        : `A chat page of a long made-up ${name} conversation at the end of its log after short turns came in: each a message "message N" and its reply "reply N"; nothing broken in the rows.` };
    if (engine === 'codex') await shot('view-cap-codex', look);
    else if (engine === 'opencode') await shot('view-cap-opencode', look);
    fs.writeFileSync(path.join(out, `view-cap-${engine}.json`), JSON.stringify(seen, null, 1));
    await call(`${L}.panel.dispose(); return true;`);
    await sleep(500);
  }
}

/* A Claude Code page's checks of the rest: the rows brought back count, the reader's turn stays, a bookmark and a step
   back bring their rows back, nothing goes while a turn is written. */
async function claudeOnly({ t, chat, info, live, steady, note, check, shot, b, sleep, toEdge, over }) {
  const top = () => chat.evaluate(toTop).then(() => sleep(500));
  const end = () => chat.evaluate(toEnd).then(() => sleep(600));
  const show = async () => { await top(); await chat.click('#log > .earlier > button', { timeout: 10000 }).catch(() => {}); await steady(); };

  /* Rows brought back count on top of the cap: the turns after them put none back until they take the view over the
     cap and those rows. */
  await show();
  const fetched = await info();
  await end();
  let got = await toEdge();
  const stayed = got.first === fetched.first;
  note('fetched', { fetched, got, stayed });
  check(fetched.fetched > 0 && stayed && got.prompts > CAP, 'view-cap: on a Claude Code page, rows brought back with Show older messages are not put back as the next turns come in', { fetched, got });
  got = await over();
  check(got.first !== fetched.first && got.prompts <= CAP + fetched.fetched - OVER && got.prompts > CAP + fetched.fetched - OVER - 60,
    'view-cap: and once those turns take its messages and replies over the cap and the rows brought back, they go back to 100 under that', { fetched, got });

  /* The reader on the first row of the view: nothing goes while it is there. */
  await end();
  let s = await info();
  const firstRow = s.first;
  await chat.locator('#log').hover().catch(() => {});
  await t.page.mouse.wheel(0, -400).catch(() => {});
  await sleep(300);
  const placedFirst = await chat.evaluate(placeId, [await t.call(`return ${L}.idOf(arg);`, firstRow), 10]);
  await sleep(900);
  const toldFirst = (await info()).reading;
  await toEdge();
  got = await over();
  const kept = await steady();
  note('reader', { s, placedFirst, toldFirst, got, kept });
  check(got.first === firstRow && got.prompts > CAP + got.fetched && kept.first === firstRow,
    'view-cap: on a Claude Code page, no turn goes while the reader is on the first of them; the log keeps them', { firstRow, got, kept });
  await end();
  got = await over();
  check(got.first !== firstRow, 'view-cap: once the reader is back at the end, they go with the next turn', got);
  await steady();

  /* A bookmarked reply that went is still in the Bookmarks panel; Show in session brings it back and goes to it. */
  s = await info();
  const replyOf = (u) => (/^message (\d+)$/.test(u) ? `reply ${u.split(' ')[1]}` : `busy reply ${u.split(' ')[1]}`);
  const reply = replyOf(s.first);
  const markId = await t.call(`return ${L}.mark(arg);`, reply);
  await sleep(600);
  await toEdge();
  for (let k = 0; k < 8 && (await info()).first === s.first; k++) await over();
  await steady();
  const gone = !(await t.call(`return ${L}.has(arg);`, reply)) && (await chat.evaluate(offsetOf, reply)) === null;
  await chat.evaluate(() => { const h = document.getElementById('headMarks'); if (h) h.click(); return !!h; });
  await sleep(600);
  const listed = await chat.evaluate((w) => [...document.querySelectorAll('.marks-row')].map((r) => r.textContent).some((x) => x.includes(w)), reply);
  await chat.evaluate((w) => { const r = [...document.querySelectorAll('.marks-row')].find((x) => x.textContent.includes(w)); if (r) r.click(); return !!r; }, reply);
  await sleep(400);
  await chat.evaluate(() => { const l = document.querySelector('.marks-link'); if (l) l.click(); return !!l; });
  const linked = await chat.evaluate(() => !!document.querySelector('.marks-link'));
  let shown = null;
  for (let k = 0; k < 40; k++) { await sleep(300); shown = await chat.evaluate(rowAt, await t.call(`return ${L}.idOf(arg);`, reply)); if (shown.offset !== null) break; }
  await sleep(1500);
  shown = await chat.evaluate(rowAt, await t.call(`return ${L}.idOf(arg);`, reply));
  const shownAt = shown.offset;
  const view = shown.view;
  note('bookmark', { reply, markId, gone, listed, linked, shown, host: await info() });
  check(!!markId && gone && listed, 'view-cap: on a Claude Code page, a bookmarked reply whose turn went is still in the Bookmarks panel', { markId, gone, listed });
  check(shownAt !== null && shownAt >= 0 && shownAt < view, 'view-cap: and Show in session brings its turn back and goes to it', { shownAt, view });
  await chat.evaluate(() => { const c = document.querySelector('.marks-close'); if (c) c.click(); return !!c; });

  /* A step back from the first of your messages in the view brings the one before it back and goes to it. */
  await end();
  s = await info();
  await toEdge();
  for (let k = 0; k < 8 && (await info()).first === s.first; k++) await over();
  await steady();
  s = await info();
  await top();
  await chat.evaluate(() => { const r = document.getElementById('railPrev'); if (r) r.click(); return !!r; });
  const want = s.prev;
  let prev = null;
  for (let k = 0; k < 40; k++) { await sleep(300); prev = await chat.evaluate(rowAt, await t.call(`return ${L}.idOf(arg);`, want)); if (prev.offset !== null) break; }
  await sleep(1500);
  prev = await chat.evaluate(rowAt, await t.call(`return ${L}.idOf(arg);`, want));
  const prevAt = prev.offset;
  note('previous', { first: s.first, want, prev, host: await info() });
  check(!!want && prevAt !== null && prevAt >= 0 && prevAt < 200, 'view-cap: on a Claude Code page, a step back from the first of your messages in the view brings the one before it back and goes to it', { first: s.first, want, prevAt });

  /* Nothing goes while a turn is written: a turn of many calls takes its steps far over their line. */
  await end();
  s = await info();
  const writing = busy(b++, Math.max(20, s.line + OVER + 20 - s.steps), true);
  got = await live(writing);
  const during = await steady();
  note('writing', { s, got, during });
  check(got.steps > got.line + OVER && got.olderSteps === s.olderSteps && got.first === s.first && during.first === s.first,
    'view-cap: on a Claude Code page, nothing goes while a turn is written, however far over it takes the view', { s, got, during });
  got = await live([{ type: 'turnEnd', turnId: `b${b - 1}`, reason: 'endTurn', at: Date.now() }]);
  check(got.steps <= got.line - OVER && got.olderSteps === 1 && got.first === s.first, 'view-cap: and its earliest calls go once it ends, its turn and the others staying', got);
  await steady();
  await top();
  await shot('view-cap-claude', { features: ['view cap'], part: '#workbench\\.parts\\.editor',
    expect: 'A chat page of a long made-up Claude Code conversation scrolled to the top of its log after its earliest turns went back: Show older messages centred at the top, a plain button with the input\'s background and a faint edge, and under it the earliest turn still in the view, its message "message N" and its reply "reply N".' });
}

module.exports = { run, CAP, OVER, CALLS, turn, busy };
