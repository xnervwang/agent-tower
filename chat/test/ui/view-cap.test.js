// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows a tab keeps open as its conversation goes on, as Claude Code's panel keeps them: once its messages and
 * replies make more rows than turnPages.SHOWN_ROWS and the rows the reader brought back, the panel puts its earliest
 * whole turns back behind Show older messages until they are 100 rows under that, at the end of a turn or as a message
 * is sent (a Codex page, as Codex's own, once all its rows are 100 over, back to within it). The turns put back go at
 * the end of the turns it holds (this.olderHeld) and come back through loadEarlier() as the rest do; the page is told
 * how many items left its top (reset `drop`). Neither a turn being written, nor one with a request waiting or work
 * running, nor the turn the reader is on is put back. The steps that go before whole turns are step-prune.test.js's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');
const pages = require('../../src/host/turn-pages');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { historyFor } = require('../../src/host/history');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CAP = pages.SHOWN_ROWS;
const OVER = 100;

const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const users = (items) => items.filter((i) => i.kind === 'user').map((i) => i.text);
const resets = (panel) => panel.posted.filter((m) => m.type === 'reset');
const rows = (chat) => pages.rowsOf(chat.events);
/* The rows of the messages and replies, which the cap of a page but Codex's counts. */
const prompts = (chat) => pages.kindsOf(chat.events).prompts;
/* An item as the page draws it, without its id, which gives its place. */
const look = (it) => `${it.kind}|${it.text || ''}|${it.name || ''}|${it.summary || ''}`;

/* A short turn: its message, a reply and what it cost: three rows. */
function turn(n, costUsd = 0.5) {
  const at = 1000000 + n * 100;
  return [
    { type: 'turnStart', turnId: `t${n}`, at },
    { type: 'userMessage', text: `message ${n}`, at },
    { type: 'text', delta: `reply ${n}`, at: at + 1 },
    { type: 'usage', input: 10, output: 5, contextUsed: 15, costUsd, at: at + 2 },
    { type: 'turnEnd', turnId: `t${n}`, reason: 'endTurn', at: at + 3 },
  ];
}
const turns = (from, to) => { const out = []; for (let n = from; n <= to; n++) out.push(...turn(n)); return out; };

/* A turn of `calls` shell calls before its reply: calls + 3 rows. */
function busyTurn(n, calls) {
  const at = 5000000 + n * 1000;
  const out = [{ type: 'turnStart', turnId: `b${n}`, at }, { type: 'userMessage', text: `busy ${n}`, at }];
  for (let k = 0; k < calls; k++) {
    out.push({ type: 'toolCall', id: `b${n}-${k}`, name: 'bash', input: { command: `echo ${n}.${k}` }, at: at + k + 1 });
    out.push({ type: 'toolResult', id: `b${n}-${k}`, content: `${n}.${k}`, isError: false, at: at + k + 1 });
  }
  out.push({ type: 'text', delta: `busy reply ${n}`, at: at + calls + 2 });
  out.push({ type: 'usage', input: 10, output: 5, contextUsed: 15, costUsd: 0.25, at: at + calls + 3 });
  out.push({ type: 'turnEnd', turnId: `b${n}`, reason: 'endTurn', at: at + calls + 4 });
  return out;
}

/* The view of a conversation's whole events, on a page of `engine`. */
const wholeView = (events, engine = 'claude') => vm.reduceAll(historyFor(events).events, vm.reduce(vm.initialState(), { type: 'ui.agent', engine }), 0);

/* A panel over a conversation of `engine` given `events` as its tab opens, with history({ before }) from `older`. */
function setup(events, { engine = 'claude', older = null, turnsToPlay = [] } = {}) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: turnsToPlay });
  conversation.engine = engine;
  const asked = [];
  if (older) conversation.history = async (o) => { asked.push(o && o.before); return older(o && o.before); };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  chat.replay(historyFor(events).events);
  panel.fromPage({ type: 'ready' });
  const live = (evs) => { for (const ev of evs) conversation.emit(ev); };
  return { panel, chat, conversation, asked, live };
}

/* Every older turn brought back, as the reader would with Show older messages. */
async function loadAll(chat) {
  for (let k = 0; chat.state.earlier && k < 100; k++) await chat.loadEarlier();
}

test('the page drops the ids of the rows that left its top, and keeps the others by their new place', () => {
  assert.equal(P.droppedId('i10', 4), 'i6');
  assert.equal(P.droppedId('i5', 4), 'i1');
  assert.equal(P.droppedId('i4', 4), '', 'a row that left');
  assert.equal(P.droppedId('i9', 0), 'i9');
  assert.equal(P.droppedId('x1', 3), 'x1', 'not a row of the view');
});

test('the bookmarks of the replies that went are kept on the page, listed first, and come back with their rows', () => {
  let seq = 0;
  const next = () => `away${++seq}`;
  const items = new Map([['i2', { id: 'i2', kind: 'text', text: 'early reply', at: 5 }], ['i9', { id: 'i9', kind: 'text', text: 'later reply', at: 9 }]]);
  const a = P.awayMarks([], { marked: ['i2', 'i9'], items, drop: 4, next });
  assert.deepEqual(a.marked, ['i5'], 'the one that stays takes its new id');
  assert.deepEqual(a.list, [{ key: 'away1', place: -2, item: { id: 'away1', kind: 'text', text: 'early reply', at: 5 } }], 'the one that went is kept with its place above the view');
  const b = P.awayMarks(a.list, { marked: a.marked, drop: 3, next });
  assert.equal(b.list[0].place, -5, 'further up as more go');
  assert.deepEqual(b.marked, ['i2']);
  const c = P.awayMarks(b.list, { marked: b.marked, shift: 4, next });
  assert.equal(c.list.length, 1, 'still above the view');
  assert.equal(c.list[0].place, -1);
  const d = P.awayMarks(c.list, { marked: c.marked, shift: 3, next });
  assert.deepEqual(d.list, []);
  assert.deepEqual(d.back, [{ key: 'away1', id: 'i2' }], 'back in the view under the id of its place');
  assert.deepEqual(d.marked.sort(), ['i2', 'i9']);
  /* The page keeps them, lists them in the Bookmarks panel and among your messages, and goes to one by bringing the
     older rows back first. */
  assert.match(PAGE, /items: markedItems,\n\s*marks: markedAll, now: hostNow, jump: \(id\) => jumpToId\(id\),/);
  assert.match(PAGE, /C\.outlineRows\(MP \? entries\.map\(\(e\) => e\.item\)\.filter\(Boolean\) : markedItems\(\), MP \? null : markedAll\(\),/);
  assert.match(PAGE, /jumpToId\(row\.dataset\.item\);/);
  assert.match(PAGE, /function jumpToId\(id\) \{\n\s*if \(awayOf\(id\)\) bringBack\(id, \(e\) => jumpTo\(e\)\);\n\s*else jumpTo\(nodes\.get\(id\)\);/);
  assert.match(PAGE, /afterOlder = \(\) => \{\n\s*if \(awayOf\(key\)\) \{ bringBack\(key, then\); return; \}/, 'again until it is back');
  assert.match(PAGE, /if \(shift\) \{ const then = afterOlder; afterOlder = null; if \(then\) then\(shift\); \}/, 'once the older rows are drawn');
  assert.match(PAGE, /if \(m\.ok === false\) afterOlder = null;/, 'and not when none came');
});

test('the page tells the row it reads, and holds it in place when the rows above it go', () => {
  assert.match(PAGE, /const r = stick \|\| !drawnOnce \? null : readingAt\(\);[\s\S]{0,200}api\.postMessage\(\{ type: 'reading', id \}\);/);
  assert.match(PAGE, /log\.addEventListener\('scroll', \(\) => \{ if \(!readingTimer\) readingTimer = setTimeout\(tellReading, READING_MS\); \}, \{ passive: true \}\);/);
  assert.match(PAGE, /if \(toEnd && readingTold !== ''\) \{ readingTold = ''; api\.postMessage\(\{ type: 'reading', id: '' \}\); \}\n\s*msg\.sendId = sendWait\.start\([^\n]*\n\s*api\.postMessage\(msg\);/, 'before a message that takes the log to its end');
  assert.match(PAGE, /const movedTo = \(id\) => \(moves \? P\.movedId\(id, moves\) : drop \? P\.droppedId\(id, drop\) : P\.shiftedId\(id, shift\)\);/);
  assert.match(PAGE, /const at = reading && nodes\.get\(movedTo\(reading\.id\)\);/);
  assert.match(PAGE, /if \(reading && shift && !OLDER\.due/, 'no room made for the button when rows went');
  assert.match(PAGE, /if \(drop\) thoughtsSeen = P\.thoughtsDropped\(thoughtsSeen, drop\);/);
  const t = P.thoughtsDropped({ byKey: new Map([['i2', true], ['i9', false]]) }, 4);
  assert.deepEqual([...t.byKey], [['i5', false]]);
});

test('a step back from the first of your messages in the view brings the older rows in first, then steps', () => {
  const step = /function stepTo\(dir, toEnd\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(step, /if \(dir < 0 && !above && head && head\.earlier === true && caps\.earlier === true && !earlierAsk\.busy && !earlierAsk\.none\) \{\n\s*const from = users\.length \? users\[0\]\.item\.id : '';\n\s*afterOlder = \(shift\) => \{/);
  assert.match(step, /const now = from \? P\.shiftedId\(from, shift\) : '';[\s\S]*?if \(i > 0\) jumpTo\(all\[i - 1\]\);\n\s*else stepTo\(-1, toEnd\);\n\s*\};\n\s*loadEarlier\(\);\n\s*return;/, 'to the one before the first that was in the view');
  assert.match(step, /const target = dir < 0 \? above \|\| users\[0\]/, 'with none before, the first');
});

test('a Claude Code tab kept open puts its earliest whole turns behind Show older messages once its messages and replies are over the cap, to 100 under it', async () => {
  const opened = turns(1, 400);
  const { panel, chat, live } = setup(opened);
  assert.ok(Array.isArray(chat.events), 'the events of the view are kept');
  const firstShown = users(chat.state.items)[0];
  assert.equal(firstShown, 'message 235', 'the latest 500 rows of messages and replies drawn first');
  let n = 401;
  /* Up to the cap nothing is put back. */
  for (let g = 0; g < 400 && prompts(chat) + 3 <= CAP; g++) live(turn(n++));
  assert.equal(users(chat.state.items)[0], 'message 235', `${prompts(chat)} rows: none put back yet`);
  const before = chat.state.items.map(look);
  const had = chat.state.items.length;
  const resetsBefore = resets(panel).length;
  live(turn(n++));
  assert.ok(prompts(chat) <= CAP - OVER, `${prompts(chat)} rows once a turn took it over ${CAP}`);
  assert.ok(prompts(chat) > CAP - OVER - 10, 'about 100 under the cap: whole turns, from the earliest');
  const r = resets(panel).pop();
  assert.equal(resets(panel).length, resetsBefore + 1, 'the page is sent the view again');
  assert.equal(r.drop, had + 3 - chat.state.items.length, 'with how many items left its top');
  assert.equal(r.shift, undefined);
  assert.equal(r.head.earlier, true, 'Show older messages offered');
  /* The items kept are the latest ones as they were, each moved up by `drop`. */
  const kept = chat.state.items.map(look);
  assert.deepEqual(kept.slice(0, before.length - r.drop), before.slice(r.drop));
  /* The turns put back follow the ones held before, in order. */
  const held = vm.reduceAll(chat.olderHeld.events, vm.initialState(), 0);
  const heldUsers = users(held.items);
  assert.equal(heldUsers[0], 'message 1');
  assert.equal(heldUsers[heldUsers.length - 1], `message ${Number(users(chat.state.items)[0].split(' ')[1]) - 1}`);
  assert.equal(heldUsers.length, Number(users(chat.state.items)[0].split(' ')[1]) - 1, 'every turn before the view, once');
  /* All of it comes back through Show older messages, the same as the whole conversation. */
  const whole = wholeView([...opened, ...turns(401, n - 1)]);
  assert.ok(Math.abs(chat.state.costUsd - whole.costUsd) < 1e-6, 'the cost is the whole conversation\'s while some are put back');
  await loadAll(chat);
  assert.deepEqual(chat.state.items.map(look), whole.items.map(look), 'the turns brought back are the same, row for row');
  assert.ok(Math.abs(chat.state.costUsd - whole.costUsd) < 1e-6);
  assert.equal(chat.olderHeld, null);
});

test('the rows brought back count on top of the cap: a tab that brought them back does not put them back at once, a new tab starts again', async () => {
  const { chat, live } = setup(turns(1, 400));
  await chat.loadEarlier();
  await chat.loadEarlier();
  const back = chat.fetchedRows;
  assert.ok(back >= 2 * pages.OLDER_ROWS - 10, `${back} rows brought back`);
  assert.equal(prompts(chat), CAP - OVER - 2 + back);
  let n = 401;
  const firstBefore = users(chat.state.items)[0];
  for (let g = 0; g < 400 && prompts(chat) + 3 <= CAP + back; g++) live(turn(n++));
  assert.ok(prompts(chat) > CAP, 'past the first cap');
  assert.equal(users(chat.state.items)[0], firstBefore, 'nothing put back while within the cap and what was brought back');
  live(turn(n++));
  assert.ok(prompts(chat) <= CAP + back - OVER, `${prompts(chat)} rows: 100 under the cap with what was brought back`);
  assert.ok(prompts(chat) > CAP + back - OVER - 10);
  /* A tab opened again on the same conversation starts with nothing brought back. */
  const again = setup(turns(1, 400));
  let m = 401;
  for (let g = 0; g < 400 && prompts(again.chat) + 3 <= CAP; g++) again.live(turn(m++));
  again.live(turn(m++));
  assert.ok(prompts(again.chat) <= CAP - OVER);
});

test('a turn the reader is on is not put back: nothing is that time, and once the reader moves on the turns before go', async () => {
  const { panel, chat, live } = setup(turns(1, 400));
  let n = 401;
  for (let g = 0; g < 400 && prompts(chat) + 3 <= CAP; g++) live(turn(n++));
  /* The reader is on the first row shown, which the turns put back would take. */
  panel.fromPage({ type: 'reading', id: 'i1' });
  const first = users(chat.state.items)[0];
  live(turn(n++));
  assert.equal(users(chat.state.items)[0], first, 'nothing put back while the reader is on a row that would go');
  live(turn(n++));
  assert.equal(users(chat.state.items)[0], first, 'nor at the next turn');
  /* The reader on a row that stays: the turns before it go, and the row keeps its words under its new id. */
  const at = chat.state.items.length - 30;
  const words = look(chat.state.items[at]);
  panel.fromPage({ type: 'reading', id: chat.state.items[at].id });
  live(turn(n++));
  assert.notEqual(users(chat.state.items)[0], first, 'put back once the reader is on a row that stays');
  const r = resets(panel).pop();
  assert.ok(r.drop > 0);
  assert.equal(look(chat.state.items[at - r.drop]), words);
  /* At the end of the log (no row read), as after a send. */
  panel.fromPage({ type: 'reading', id: '' });
  for (let g = 0; g < 400 && prompts(chat) + 3 <= CAP; g++) live(turn(n++));
  const was = users(chat.state.items)[0];
  live(turn(n++));
  assert.notEqual(users(chat.state.items)[0], was);
});

test('nothing is put back while a turn is written, nor a turn with work still running', async () => {
  const { chat, live } = setup(turns(1, 400));
  /* One turn of many calls takes its steps far over their line while it is written. */
  const big = busyTurn(1, 500);
  const end = big.pop();
  const first = users(chat.state.items)[0];
  live(big);
  const during = pages.kindsOf(chat.events);
  assert.ok(during.steps > pages.stepLine(during.prompts) + OVER, `${during.steps} steps while the turn is written`);
  assert.equal(users(chat.state.items)[0], first, 'nothing put back while it is written');
  assert.ok(!chat.state.items.some((i) => i.olderSteps), 'nor any step');
  live([end]);
  const ended = pages.kindsOf(chat.events);
  assert.ok(ended.steps <= pages.stepLine(ended.prompts) - OVER, `${ended.steps} steps once it ended`);
  assert.equal(users(chat.state.items)[0], first, 'its messages and replies within the cap: no turn put back');
  assert.equal(users(chat.state.items).pop(), 'busy 1', 'the turn just written stays');
  const at = chat.state.items.findIndex((i) => i.text === 'busy 1');
  assert.equal(chat.state.items[at + 1].olderSteps, true, 'its earliest calls went, the line under its message');
  assert.equal(chat.state.items.slice(-OVER).filter((i) => i.kind === 'tool').length, OVER - 2, 'its latest calls and its reply stay');

  /* The earliest turn shown left a command running in the background: its turn goes like the others, and the command
     stays among those the view says run in the background until it ends. */
  const bg = [
    { type: 'turnStart', turnId: 'bg', at: 900000 },
    { type: 'userMessage', text: 'start the server', at: 900000 },
    { type: 'toolCall', id: 'srv', name: 'Bash', input: { command: 'npm start', run_in_background: true }, at: 900001 },
    { type: 'toolResult', id: 'srv', content: 'started in the background', isError: false, at: 900001 },
    { type: 'background', id: 'srv', kind: 'shell', title: 'npm start', status: 'running', at: 900002 },
    { type: 'text', delta: 'started', at: 900003 },
    { type: 'turnEnd', turnId: 'bg', reason: 'endTurn', at: 900004 },
  ];
  const s = setup([...bg, { type: 'title', title: 'Server work' }, ...turns(1, 198)]);
  assert.equal(users(s.chat.state.items)[0], 'start the server', 'drawn whole');
  const runs = (c) => vm.head(c.state).background.filter((b) => b.status !== 'done' && b.id === 'srv').length;
  assert.equal(runs(s.chat), 1);
  let m = 199;
  for (let k = 0; k < 200 && users(s.chat.state.items)[0] === 'start the server'; k++) s.live(turn(m++));
  assert.notEqual(users(s.chat.state.items)[0], 'start the server', 'its turn went');
  assert.ok(pages.kindsOf(s.chat.events).prompts <= CAP - OVER);
  assert.equal(runs(s.chat), 1, 'the command still runs in the background, as the view says');
  assert.equal(s.chat.state.title, 'Server work', 'and the title the turns that went gave stays');
  s.live([{ type: 'background', id: 'srv', kind: 'shell', title: 'npm start', status: 'done', outcome: 'completed', at: 2000000 }]);
  assert.equal(runs(s.chat), 0, 'until it ends');
  await loadAll(s.chat);
  const whole = wholeView([...bg, { type: 'title', title: 'Server work' }, ...turns(1, m - 1), { type: 'background', id: 'srv', kind: 'shell', title: 'npm start', status: 'done', outcome: 'completed', at: 2000000 }]);
  assert.deepEqual(s.chat.state.items.map(look), whole.items.map(look));
  assert.equal(s.chat.state.items.find((it) => it.toolId === 'srv').backgroundOutcome, 'completed');
});

test('a request still waiting keeps its turn: nothing is put back while it waits', async () => {
  const { chat, live } = setup(turns(1, 400));
  let n = 401;
  for (let g = 0; g < 400 && prompts(chat) + 3 <= CAP; g++) live(turn(n++));
  const first = users(chat.state.items)[0];
  live([
    { type: 'turnStart', turnId: 'p', at: 9000000 },
    { type: 'userMessage', text: 'edit it', at: 9000000 },
    { type: 'toolCall', id: 'ed', name: 'Edit', input: { file_path: 'a.js', old_string: 'a', new_string: 'b' }, at: 9000001 },
    { type: 'permission', requestId: 'req-1', toolId: 'ed', request: { kind: 'edit', tool: 'Edit', summary: 'Edit a.js', path: 'a.js' }, at: 9000002 },
  ]);
  assert.notEqual(chat.state.status, 'idle');
  for (let k = 0; k < 40; k++) live([{ type: 'text', delta: `waiting ${k}\n\n`, at: 9000003 + k }, { type: 'toolCall', id: `w${k}`, name: 'Read', input: { file_path: `f${k}` }, at: 9000003 + k }]);
  assert.ok(prompts(chat) > CAP);
  assert.equal(users(chat.state.items)[0], first, 'nothing put back while the request waits');
});

test('a message sent puts turns back too, when the end of a turn did not', async () => {
  const { panel, chat, live, conversation } = setup(turns(1, 400));
  let n = 401;
  for (let g = 0; g < 400 && prompts(chat) + 3 <= CAP; g++) live(turn(n++));
  panel.fromPage({ type: 'reading', id: 'i1' });
  live(turn(n++));
  const first = users(chat.state.items)[0];
  assert.ok(prompts(chat) > CAP, 'over, the reader on a row that would go');
  /* The reader sends a message, which takes the log to its end. */
  panel.fromPage({ type: 'reading', id: '' });
  panel.fromPage({ type: 'send', text: 'one more' });
  await settle(50);
  assert.notEqual(users(chat.state.items)[0], first, 'put back as the message goes');
  assert.ok(prompts(chat) <= CAP - OVER + 6);
  await conversation.idle();
});

test('an OpenCode tab does the same', async () => {
  const { panel, chat, live } = setup(turns(1, 400), { engine: 'opencode' });
  let n = 401;
  for (let g = 0; g < 400 && prompts(chat) + 3 <= CAP; g++) live(turn(n++));
  live(turn(n++));
  assert.ok(prompts(chat) <= CAP - OVER);
  assert.ok(resets(panel).pop().drop > 0);
  const whole = wholeView(turns(1, n - 1), 'opencode');
  await loadAll(chat);
  assert.deepEqual(chat.state.items.map(look), whole.items.map(look));
});

test('a Codex tab, drawn whole as its engine gives it, puts turns back too; Show older messages gives them before the engine\'s own older turns', async () => {
  const replay = [{ type: 'earlierHistory', before: 4242 }, ...turns(101, 300)];
  const older = (before) => (before === 4242 ? turns(1, 100) : []);
  const { panel, chat, live, asked } = setup(replay, { engine: 'codex', older });
  assert.equal(chat.olderHeld, null, 'nothing held as it opens');
  assert.equal(users(chat.state.items)[0], 'message 101');
  let n = 301;
  for (let g = 0; g < 400 && rows(chat) + 3 <= CAP + OVER; g++) live(turn(n++));
  assert.equal(users(chat.state.items)[0], 'message 101');
  live(turn(n++));
  assert.ok(rows(chat) <= CAP, `${rows(chat)} rows`);
  assert.ok(resets(panel).pop().drop > 0);
  assert.ok(chat.olderHeld && chat.olderHeld.events.length > 0, 'the turns put back are held');
  for (let g = 0; g < 100 && chat.state.earlier && chat.state.earlier.before !== 4242; g++) await chat.loadEarlier();
  assert.deepEqual(asked, [], 'the turns held first');
  assert.equal(users(chat.state.items)[0], 'message 101');
  await chat.loadEarlier();
  assert.deepEqual(asked, [4242], 'then the engine\'s');
  const whole = wholeView(turns(1, n - 1), 'codex');
  assert.deepEqual(chat.state.items.map(look), whole.items.map(look));
  assert.equal(chat.state.earlier, null);
});

test('a Codex conversation short enough to be drawn whole keeps its events and puts its turns back once it is long', () => {
  const { chat, live } = setup(turns(1, 50), { engine: 'codex' });
  assert.ok(Array.isArray(chat.events));
  let n = 51;
  for (let g = 0; g < 400 && rows(chat) + 3 <= CAP + OVER; g++) live(turn(n++));
  assert.equal(users(chat.state.items)[0], 'message 1');
  live(turn(n++));
  assert.ok(rows(chat) <= CAP);
  assert.equal(chat.state.earlier !== null, true);
});
