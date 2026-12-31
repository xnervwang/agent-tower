// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long conversation drawn from its latest turns, as Claude Code's panel draws one: the cutting into pages of whole
 * turns (src/host/turn-pages.js), the panel holding the turns before the latest ones and giving them a page at a time on
 * Show older messages, then the engine's own earlier turns, OpenCode's history() a page at a time, and the page's
 * button and where the rows read go once the older ones came in.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');
const pages = require('../../src/host/turn-pages');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { historyFor } = require('../../src/host/history');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const { history: longHistory } = require('../../../test/vscode/chat/lib/big-history-events');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const OPENCODE = fs.readFileSync(path.join(ROOT, 'src', 'opencode', 'index.js'), 'utf8');

const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const users = (items) => items.filter((i) => i.kind === 'user').map((i) => i.text);
const resets = (panel) => panel.posted.filter((m) => m.type === 'reset');
const caps = (panel) => panel.posted.filter((m) => m.type === 'caps').pop();

/* A short turn: its message, a reply and what it cost. */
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

/* A panel over a conversation of `engine` that is given `events` as its tab opens, with history({ before }) from
   `older` when given. */
function setup(events, { engine = 'claude', older = null } = {}) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const asked = [];
  if (older) conversation.history = async (o) => { asked.push(o && o.before); return older(o && o.before); };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  chat.replay(historyFor(events).events);
  panel.fromPage({ type: 'ready' });
  return { panel, chat, conversation, asked };
}

test('rows are counted about as the view makes them: each message and call, each run of reply or thinking, and a turn\'s figures', () => {
  assert.equal(pages.rowsOf(turn(1)), 3, 'a message, its reply and the figures');
  assert.equal(pages.rowsOf([{ type: 'usage', costUsd: 2 }, ...turn(1), ...turn(2)]), 6, 'the cost of turns left out makes no row');
  assert.equal(pages.rowsOf([{ type: 'text', delta: 'a' }, { type: 'text', delta: 'b' }, { type: 'reasoning', delta: 'c' }, { type: 'toolCall', id: 'x' },
    { type: 'toolResult', id: 'x' }, { type: 'text', delta: 'd' }, { type: 'usage' }]), 4);
  const events = longHistory('claude', { rows: 1500 });
  const made = vm.reduceAll(events, vm.initialState(), 0).items.length;
  const counted = pages.rowsOf(events);
  assert.ok(Math.abs(made - counted) / made < 0.2, `${counted} rows counted, ${made} made`);
});

test('a replay is cut before a whole turn, its latest turns within the rows given, the last one however long; one that fits is not cut', () => {
  const events = turns(1, 10);
  assert.equal(pages.cut(events, 100), null);
  const c = pages.cut(events, 8);
  assert.deepEqual(users(vm.reduceAll(c.latest, vm.initialState(), 0).items), ['message 9', 'message 10']);
  assert.equal(c.older.length + c.latest.length, events.length);
  assert.equal(c.latest[0].type, 'turnStart');
  const one = pages.cut(events, 1);
  assert.equal(one.latest[0].turnId, 't10', 'the last turn even when it makes more');
  assert.equal(pages.cut(turn(1), 1), null, 'a single turn is not cut');
});

test('a page begins with an earlierHistory event counting the events before it and the cost they hold', () => {
  const p = pages.page(turns(1, 10), 6);
  assert.deepEqual(p.shown[0], { type: 'earlierHistory', before: p.older.length });
  assert.equal(p.shown[1].type, 'usage');
  assert.equal(p.shown[1].costUsd, 4, 'eight turns of 0.5');
  assert.equal(p.shown[1].input, undefined, 'no tokens: the cost of turns left out');
  assert.equal(p.shown[2].type, 'turnStart');
  const free = pages.page(turns(1, 10).filter((e) => e.type !== 'usage'), 6);
  assert.equal(free.shown[1].type, 'turnStart', 'no cost, no usage event');
});

test('OpenCode\'s history() gives its latest turns, then the turns before each place a page at a time, then nothing', () => {
  const all = turns(1, 700);
  const first = pages.historyPage(all);
  assert.equal(first[0].type, 'earlierHistory');
  /* Its messages and replies 100 rows under the 600 they went over, as Claude Code's panel cuts them: 166 turns. */
  assert.equal(pages.kindsOf(first).prompts, 498);
  let before = first[0].before;
  let read = first.length - 2;
  let reads = 0;
  for (;;) {
    const got = pages.historyPage(all, { before });
    reads++;
    assert.ok(pages.rowsOf(got) <= pages.OLDER_ROWS);
    if (got[0].type !== 'earlierHistory') { read += got.length; break; }
    read += got.length - 2;
    assert.ok(got[0].before < before);
    before = got[0].before;
  }
  assert.equal(read, all.length, 'every event once');
  assert.equal(reads, 9, '1602 rows before the latest 166 turns, 66 turns of 3 rows at a time');
  assert.deepEqual(pages.historyPage(all, { before: all.length + 1 }), []);
  assert.deepEqual(pages.historyPage(all, { before: 0 }), []);
  assert.deepEqual(pages.historyPage(turns(1, 3)), turns(1, 3), 'a short one whole');
  assert.match(OPENCODE, /history\(opts\) \{ return Promise\.resolve\(turnPages\.historyPage\(h\.events\.slice\(\), opts\)\); \},/);
});

test('a long Claude Code replay is drawn from its latest rows; Show older messages brings the rest a page at a time with shift, and the view ends as the whole one', async () => {
  const events = historyFor(longHistory('claude', { rows: 2000 })).events;
  const whole = vm.reduceAll(events, vm.initialState(), 0);
  const { panel, chat } = setup(events);
  assert.equal(chat.state.earlier !== null, true);
  const k = pages.kindsOf(chat.events);
  assert.ok(k.prompts <= pages.SHOWN_ROWS - pages.OVER_ROWS && k.steps <= pages.stepLine(k.prompts) - pages.OVER_ROWS, `${k.prompts} and ${k.steps} rows drawn first`);
  assert.equal(resets(panel).pop().head.earlier, true);
  assert.equal(caps(panel).earlier, true, 'offered without the conversation\'s history()');
  assert.ok(Math.abs(chat.state.costUsd - whole.costUsd) < 1e-6, 'the cost is the whole conversation\'s');
  let loads = 0;
  while (chat.state.earlier && loads < 50) {
    const had = chat.state.items.length;
    await chat.loadEarlier();
    loads++;
    const r = resets(panel).pop();
    assert.ok(r.shift > 0 && r.shift <= pages.OLDER_ROWS + 20, `shift ${r.shift}`);
    assert.equal(chat.state.items.length, had + r.shift);
  }
  assert.ok(loads >= 4, `${loads} loads`);
  /* The steps the turns drawn first left out come back with the line that says they are not shown. */
  assert.equal(chat.state.items.filter((i) => i.olderSteps).length, 1);
  for (let g = 0; g < 20 && chat.state.items.some((i) => i.olderSteps); g++) panel.fromPage({ type: 'olderSteps' });
  assert.equal(chat.state.items.length, whole.items.length);
  assert.deepEqual(users(chat.state.items), users(whole.items));
  assert.ok(Math.abs(chat.state.costUsd - whole.costUsd) < 1e-6);
  assert.equal(resets(panel).pop().head.earlier, false, 'no button once all are shown');
  assert.equal(chat.olderHeld, null);
});

test('an OpenCode replay is cut the same way; a Codex one is left to its engine', () => {
  const long = historyFor(longHistory('opencode', { rows: 1500 })).events;
  const k = pages.kindsOf(setup(long, { engine: 'opencode' }).chat.events);
  assert.ok(k.prompts <= pages.SHOWN_ROWS - pages.OVER_ROWS && k.steps <= pages.stepLine(k.prompts) - pages.OVER_ROWS);
  const codex = historyFor(longHistory('codex', { rows: 1500 })).events;
  const cx = setup(codex, { engine: 'codex' }).chat;
  assert.equal(cx.state.earlier, null);
  assert.equal(cx.olderHeld, null);
});

test('once the turns held are shown, the turns before the replay\'s own earlierHistory event are read from history()', async () => {
  const replay = [{ type: 'earlierHistory', before: 4242 }, { type: 'usage', costUsd: 2 }, ...turns(5, 400)];
  const older = (before) => (before === 4242 ? turns(1, 4) : []);
  const { panel, chat, asked } = setup(replay, { older });
  assert.equal(chat.state.items.length, pages.SHOWN_ROWS - pages.OVER_ROWS - 2, '166 turns of three rows');
  while (chat.state.earlier && chat.state.earlier.before !== 4242) await chat.loadEarlier();
  assert.deepEqual(asked, [], 'the turns held first');
  assert.equal(users(chat.state.items)[0], 'message 5');
  await chat.loadEarlier();
  assert.deepEqual(asked, [4242]);
  assert.equal(users(chat.state.items)[0], 'message 1');
  assert.equal(chat.state.earlier, null);
  const whole = vm.reduceAll(historyFor([...turns(1, 4), ...turns(5, 400)]).events, vm.initialState(), 0);
  assert.ok(Math.abs(chat.state.costUsd - whole.costUsd) < 1e-6, `${chat.state.costUsd} against ${whole.costUsd}`);
  assert.equal(resets(panel).pop().head.earlier, false);
});

test('a second tab of the conversation takes the turns held with the view', async () => {
  const { chat } = setup(turns(1, 400));
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const twin = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: chat.conversation, listModels: async () => [], respond: () => {} });
  twin.adopt(chat.state, chat.events, chat.olderHeld);
  panel.fromPage({ type: 'ready' });
  await twin.loadEarlier();
  await settle();
  assert.ok(resets(panel).pop().shift > 0);
  assert.equal(chat.olderHeld.events.length > twin.olderHeld.events.length, true, 'each tab its own place');
});

test('the top of the log is Show older messages, Loading older messages… in the same button while they are read, and Claude Code\'s lines after', () => {
  const view = (o = {}) => ({ line: '', quiet: true, button: '', reason: '', ...o });
  assert.deepEqual(P.earlierView({ busy: false, error: '' }), view({ button: 'Show older messages' }));
  assert.deepEqual(P.earlierView({ busy: true, error: '' }), view({ button: 'Loading older messages…' }), 'the log does not move');
  assert.deepEqual(P.earlierView({ busy: false, error: '', none: true }), view({ line: 'Older messages aren’t saved in this session' }));
  assert.deepEqual(P.earlierView({ busy: false, error: 'gone' }), view({ line: 'Couldn’t load older messages. Try again.', button: 'Show older messages', reason: 'gone' }));
  assert.equal(P.earlierDue, undefined, 'nothing asks by itself');
  assert.match(PAGE, /\? \{ view: window\.CodexTimeline\.olderView, due: window\.CodexTimeline\.olderDue \} : \{ view: P\.earlierView, due: null \};/);
  assert.match(PAGE, /if \(!OLDER\.due \|\| !OLDER\.due\(\{/);
  assert.match(PAGE, /earlierBtn\.replaceChildren\(el\('span', 'earlier-words', v\.button\)\);/, 'words alone, as Claude Code\'s button');
  assert.match(PAGE, /if \(!OLDER\.due && m\.ok === false\) sayToReader\(P\.earlierView\(earlierAsk\)\.line\);/);
});

test('the rows read go down to half the screen below the button when it was on the screen, as Claude Code\'s panel shows the older ones', () => {
  assert.equal(P.olderReveal(40, 800), 360);
  assert.equal(P.olderReveal(500, 800), 0, 'a button far down');
  assert.equal(P.olderReveal(0, 800), 0, 'a button scrolled off');
  assert.equal(P.olderReveal(-30, 800), 0);
  assert.match(PAGE, /reading\.offset \+= P\.olderReveal\(earlierEl\.getBoundingClientRect\(\)\.bottom - log\.getBoundingClientRect\(\)\.top, log\.clientHeight\);/);
});

test('the keyboard focus the button had goes, without scrolling, to the line in its place or to the first row on the screen, as Claude Code\'s panel moves it', () => {
  const paint = /function paintEarlier\(\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(paint, /const had = earlierEl\.contains\(document\.activeElement\);\n\s*earlierEl\.remove\(\);/);
  assert.match(paint, /if \(had\) \{ const r = readingAt\(\); focusQuietly\(r && nodes\.get\(r\.id\) && nodes\.get\(r\.id\)\.el\); \}/);
  assert.match(paint, /const lost = !v\.button && document\.activeElement === earlierBtn;[\s\S]*?if \(lost\) focusQuietly\(earlierEl\);/);
  assert.match(PAGE, /target\.focus\(\{ preventScroll: true \}\);/);
  assert.match(PAGE, /target\.addEventListener\('blur', \(\) => target\.removeAttribute\('tabindex'\), \{ once: true \}\);/);
});
