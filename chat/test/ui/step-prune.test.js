// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The steps a long conversation's page lets go before its turns, as Claude Code's panel does: its prompts and replies
 * and its steps (calls, thoughts, requests, subagents) have lines of their own (turn-pages.js kindsOf, stepLine), and
 * once the steps are over theirs the earliest of them go from the turns that stay (src/host/step-prune.js), down to
 * 100 under it, so that the page keeps more turns. The first place they went says "Older steps are not shown"; the
 * rows on either side stay as they were; a call another event names, one still running, the latest to-do list and the
 * steps from the row the reader reads on stay; the line brings the earliest of them back; turns put behind Show older
 * messages take their steps with them; a Codex page lets none go. The page takes the view again with `moves`, where
 * each row went.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');
const pages = require('../../src/host/turn-pages');
/* Required where it is used, so that the checks of the page's view run on a build without it too. */
const stepPrune = {
  prune: (...a) => require('../../src/host/step-prune').prune(...a),
  busyFrom: (...a) => require('../../src/host/step-prune').busyFrom(...a),
};
const { ChatPanel } = require('../../src/ui/chat-panel');
const { historyFor } = require('../../src/host/history');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const { history: longHistory } = require('../../../test/vscode/chat/lib/big-history-events');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const FIND = fs.readFileSync(path.join(ROOT, 'media', 'claude-find.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat-log.css'), 'utf8');
const LINE = 'Older steps are not shown';

const users = (items) => items.filter((i) => i.kind === 'user').map((i) => i.text);
const resets = (panel) => panel.posted.filter((m) => m.type === 'reset');
const kinds = (chat) => pages.kindsOf(chat.events, chat.state.engine);
const lines = (items) => items.filter((i) => i.olderSteps === true);
/* An item as the page draws it, without its id, which gives its place. */
const look = (it) => `${it.kind}|${it.text || ''}|${it.name || ''}|${it.summary || ''}`;

/* A turn of `calls` shell calls between a remark and its reply: calls + 4 rows, three of them its message, its words. */
function busy(n, calls, { thought = false } = {}) {
  const at = 5000000 + n * 1000;
  const out = [{ type: 'turnStart', turnId: `b${n}`, at }, { type: 'userMessage', text: `busy ${n}`, at }];
  if (thought) out.push({ type: 'reasoning', delta: `thinking ${n}`, at });
  out.push({ type: 'text', delta: `remark ${n}`, at });
  for (let k = 0; k < calls; k++) {
    out.push({ type: 'toolCall', id: `b${n}-${k}`, name: 'Bash', input: { command: `echo ${n}.${k}` }, at: at + k + 1 });
    out.push({ type: 'toolResult', id: `b${n}-${k}`, content: `${n}.${k}`, isError: false, at: at + k + 1 });
  }
  out.push({ type: 'text', delta: `busy reply ${n}`, at: at + calls + 2 });
  out.push({ type: 'usage', input: 10, output: 5, contextUsed: 15, costUsd: 0.25, at: at + calls + 3 });
  out.push({ type: 'turnEnd', turnId: `b${n}`, reason: 'endTurn', at: at + calls + 4 });
  return out;
}
const busyTurns = (from, to, calls, o) => { const out = []; for (let n = from; n <= to; n++) out.push(...busy(n, calls, o)); return out; };

/* The view of a conversation's whole events, on a page of `engine`. */
const wholeView = (events, engine = 'claude') => vm.reduceAll(historyFor(events).events, vm.reduce(vm.initialState(), { type: 'ui.agent', engine }), 0);

function setup(events, { engine = 'claude' } = {}) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  chat.replay(historyFor(events).events);
  panel.fromPage({ type: 'ready' });
  const live = (evs) => { for (const ev of evs) conversation.emit(ev); };
  return { panel, chat, conversation, live };
}

/* Whether the rows of `part` are those of `whole` in order from its first one, some left out: { ok, out }, `out` the
   rows left out. */
function within(part, whole) {
  const mine = part.filter((it) => it.olderSteps !== true);
  const out = [];
  let k = 0;
  const from = mine.length ? whole.findIndex((it) => look(it) === look(mine[0])) : 0;
  for (const it of whole.slice(Math.max(0, from))) {
    if (k < mine.length && look(mine[k]) === look(it)) k++;
    else out.push(it);
  }
  return { ok: k === mine.length, out };
}

test('the rows of two kinds: messages, replies, notices, figures and the agent\'s own rows; calls, thoughts, requests and subagents; with a line of their own for the steps', () => {
  assert.deepEqual(pages.kindsOf(busy(1, 3)), { prompts: 4, steps: 3 }, 'its message, its remark, its reply and its figures; three calls');
  assert.deepEqual(pages.kindsOf(busy(1, 0, { thought: true })), { prompts: 3, steps: 1 }, 'the remark right after the thought is a row of its own');
  const cut = [{ type: 'text', delta: 'a' }, { type: pages.STEPS_LEFT, events: [] }, { type: 'text', delta: 'b' }];
  assert.deepEqual(pages.kindsOf(cut), { prompts: 2, steps: 0 }, 'the words on either side of steps left out are rows of their own');
  assert.equal(pages.rowsOf(cut), 3, 'and the line over the words after them is a row of neither kind');
  assert.equal(pages.rowsOf(busy(1, 3)), 7);
  assert.equal(pages.stepLine(100), 500, '600 less the prompts and replies');
  assert.equal(pages.stepLine(500), 300, 'never under 300');
  assert.equal(pages.STEP_ROWS, 300);
});

test('a replay is drawn from its latest turns once its messages and replies make more than 600 rows, down to 500', () => {
  /* Each turn the next one ends: its message, its reply and its figures; the last one, still going, has no figures. */
  const t = (n) => [{ type: 'turnStart', turnId: `t${n}` }, { type: 'userMessage', text: `m${n}` }, { type: 'text', delta: `r${n}` }];
  const all = []; for (let n = 1; n <= 400; n++) all.push(...t(n));
  assert.equal(pages.latestCut(all.slice(0, 200 * 3)), null, '599 rows fit');
  assert.notEqual(pages.latestCut(all.slice(0, 201 * 3)), null, '602 do not');
  const c = pages.latestCut(all);
  assert.equal(pages.kindsOf(c.latest).prompts, 500);
  assert.equal(c.latest[0].turnId, 't234');
  assert.equal(c.older.length + c.latest.length, all.length);
  const p = pages.latestPage(all);
  assert.deepEqual(p.shown[0], { type: 'earlierHistory', before: c.older.length });
  /* OpenCode's and Antigravity's history() give the same first page; older pages are cut by all their rows. */
  assert.deepEqual(pages.historyPage(all), p.shown);
  assert.ok(pages.rowsOf(pages.historyPage(all, { before: c.older.length })) <= pages.OLDER_ROWS);
});

test('the events a STEPS_LEFT event holds go back in its place, all of them or the earliest a page at a time', () => {
  const a = { type: 'toolCall', id: 'a' };
  const b = { type: 'toolCall', id: 'b' };
  const c = { type: 'toolCall', id: 'c' };
  const events = [{ type: 'userMessage', text: 'm' }, { type: pages.STEPS_LEFT, events: [a, { type: pages.STEPS_LEFT, events: [b] }] }, { type: 'text', delta: 'x' }, { type: pages.STEPS_LEFT, events: [c] }];
  assert.deepEqual(pages.expand(events).map((e) => e.id || e.type), ['userMessage', 'a', 'b', 'text', 'c']);
  const back = pages.stepsBack(events, 2);
  assert.deepEqual(back.events.map((e) => e.id || e.type), ['userMessage', 'a', 'b', 'text', pages.STEPS_LEFT], 'the earliest until two rows came back');
  assert.deepEqual([...back.back], [1, 2]);
  assert.equal(back.rows, 2);
  assert.equal(pages.stepsBack([a, b], 2), null, 'none left out');
});

test('a long conversation of many calls opens with more of its turns, the earliest steps of them left out, and the line where they were', () => {
  const events = busyTurns(1, 30, 20);
  const { chat, panel } = setup(events);
  const items = chat.state.items;
  assert.equal(users(items).length, 30, 'every turn kept');
  assert.equal(chat.olderHeld, null, 'none held behind Show older messages');
  const k = kinds(chat);
  assert.equal(k.prompts, 120);
  assert.equal(k.steps, pages.stepLine(120) - pages.OVER_ROWS, 'the steps 100 under their line');
  assert.equal(pages.rowsOf(events), 720, 'which a cut of whole turns by all their rows would have kept 24 turns of');
  const line = lines(items);
  assert.equal(line.length, 1, 'one line');
  assert.equal(line[0].text, LINE);
  assert.equal(line[0].kind, 'notice');
  assert.equal(line[0].level, 'info');
  /* Over the first row after the steps left out: the earliest turn's reply, its message and remark above. */
  const at = items.indexOf(line[0]);
  assert.deepEqual(items.slice(0, at + 2).map((i) => i.text), ['busy 1', 'remark 1', LINE, 'busy reply 1']);
  /* The latest turns keep every call. */
  const lastTurn = items.slice(items.findIndex((i) => i.text === 'busy 30'));
  assert.equal(lastTurn.filter((i) => i.kind === 'tool').length, 20);
  /* Every row that stays is the whole view's, as it was. */
  const whole = wholeView(events);
  const w = within(items, whole.items);
  assert.ok(w.ok, 'the rows kept are the whole view\'s, in order');
  assert.ok(w.out.every((it) => it.kind === 'tool'), 'and only calls left out');
  assert.equal(w.out.length, 600 - k.steps);
  assert.equal(resets(panel).pop().head.earlier, false, 'no Show older messages: no turn went');
});

test('the rows kept are the same field for field, and words on either side of the steps left out stay two rows', () => {
  const turn = [
    { type: 'turnStart', turnId: 'x', at: 10 },
    { type: 'userMessage', text: 'go', at: 10 },
    { type: 'text', delta: 'first words', at: 11 },
    { type: 'reasoning', delta: 'a thought', at: 12 },
    { type: 'toolCall', id: 'x1', name: 'Read', input: { file_path: 'a.js' }, at: 13 },
    { type: 'toolResult', id: 'x1', content: 'a', isError: false, at: 14 },
    { type: 'textEnd', at: 15 },
    { type: 'text', delta: 'second words', at: 16 },
    { type: 'turnEnd', turnId: 'x', reason: 'endTurn', at: 17 },
  ];
  const base = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  const all = [...turn, ...busyTurns(1, 3, 120)];
  const cut = stepPrune.prune(all, { base, now: 0, need: 2, until: () => 10 });
  assert.ok(cut, 'the thought and the call go');
  const before = cut.before.items;
  const after = cut.state.items;
  assert.deepEqual(after.slice(0, 6).map((i) => i.text || i.kind), ['go', 'first words', LINE, 'second words', 'figures', 'busy 1']);
  assert.equal(after[1].ended, before[1].ended, 'the first words keep what they were, the textEnd after the call no row of theirs');
  for (const [p, q] of [[0, 0], [1, 1], [4, 3]]) {
    const { id: a, turn: ta, ...was } = before[p];
    const { id: b, turn: tb, ...now } = after[q];
    assert.deepEqual(now, was, `row ${p} the same`);
    assert.equal(cut.map[p + 1], q + 1, 'and mapped to its new place');
  }
  assert.equal(cut.map[3], 0, 'the thought went');
  assert.equal(cut.map[4], 0, 'the call went');
  const held = cut.events.find((e) => e.type === pages.STEPS_LEFT);
  assert.deepEqual(held.events.map((e) => e.type), ['reasoning', 'toolCall', 'toolResult'], 'the event left holds them');
  assert.deepEqual(vm.reduceAll(pages.expand(cut.events), base, 0).items.map(look), before.map(look), 'and they come back as they were');
});

test('a call another event names, one still running, one that sets more than its row and the latest to-do list stay', () => {
  const base = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  const at = 100;
  const turn = [
    { type: 'turnStart', turnId: 'k', at },
    { type: 'userMessage', text: 'keep', at },
    { type: 'toolCall', id: 'ed', name: 'Edit', input: { file_path: 'a.js', old_string: 'a', new_string: 'b' }, at },
    { type: 'permission', requestId: 'r1', toolId: 'ed', request: { kind: 'edit', tool: 'Edit', summary: 'Edit a.js', path: 'a.js' }, at },
    { type: 'permissionSettled', requestId: 'r1', decision: 'allow', at },
    { type: 'toolResult', id: 'ed', content: 'ok', isError: false, at },
    { type: 'toolCall', id: 'srv', name: 'Bash', input: { command: 'npm start', run_in_background: true }, at },
    { type: 'toolResult', id: 'srv', content: 'started', isError: false, at },
    { type: 'background', id: 'srv', kind: 'shell', title: 'npm start', status: 'running', at },
    { type: 'toolCall', id: 'td1', name: 'TodoWrite', input: { todos: [{ content: 'one', status: 'pending', activeForm: 'one' }] }, at },
    { type: 'toolResult', id: 'td1', content: 'ok', isError: false, at },
    { type: 'toolCall', id: 'td2', name: 'TodoWrite', input: { todos: [{ content: 'two', status: 'pending', activeForm: 'two' }] }, at },
    { type: 'toolResult', id: 'td2', content: 'ok', isError: false, at },
    { type: 'toolCall', id: 'plain', name: 'Read', input: { file_path: 'b.js' }, at },
    { type: 'toolResult', id: 'plain', content: 'b', isError: false, at },
    { type: 'text', delta: 'done', at },
    { type: 'turnEnd', turnId: 'k', reason: 'endTurn', at },
  ];
  const cut = stepPrune.prune([...turn, ...busyTurns(1, 3, 120)], { base, now: 0, need: 10, until: (v) => v.items.findIndex((i) => i.text === 'done') });
  assert.ok(cut);
  const gone = cut.before.items.filter((it, p) => cut.map[p + 1] === 0 && it.olderSteps !== true).map((it) => it.toolId);
  assert.deepEqual(gone, ['td1', 'plain'], 'the earlier to-do list and the plain read go; the edit its request named, the command left running and the latest to-do list stay');
  /* A call still running stays, and the turn of work under way, as busyFrom() names it, is the caller's to keep. */
  const open = [{ type: 'turnStart', turnId: 'o', at }, { type: 'userMessage', text: 'run', at }, { type: 'toolCall', id: 'run', name: 'Bash', input: { command: 'sleep 9' }, at }];
  const view = vm.reduceAll(open, base, 0);
  assert.equal(stepPrune.busyFrom(view), 0, 'the turn with the call running from its first row');
  assert.equal(stepPrune.prune(open, { base, now: 0, need: 1 }), null, 'a running call does not go');
});

test('a tab kept open lets its earliest steps go as turns of calls come in, its turns staying; the page is told where each row went', () => {
  const { panel, chat, live } = setup(busyTurns(1, 30, 20));
  const had = resets(panel).length;
  let n = 31;
  /* The view as the page had it once the turn's rows came, before its end. */
  let before = null;
  for (; n <= 60 && resets(panel).length === had; n++) {
    const evs = busy(n, 20);
    live(evs.slice(0, -1));
    before = chat.state.items;
    live(evs.slice(-1));
  }
  assert.ok(resets(panel).length > had, 'a turn took the steps over their line');
  const r = resets(panel).pop();
  assert.equal(r.drop, undefined, 'no row left the top');
  assert.ok(Array.isArray(r.moves) && r.moves.length > 0, 'the rows that stay moved');
  const k = kinds(chat);
  assert.equal(k.steps, pages.stepLine(k.prompts) - pages.OVER_ROWS);
  assert.equal(users(chat.state.items)[0], 'busy 1', 'every turn still there');
  assert.equal(lines(chat.state.items).length, 1);
  /* Each row that stays keeps its words under the id the page is told. */
  for (const words of [`busy reply ${n - 2}`, `busy reply ${n - 1}`, 'busy 1', 'remark 3']) {
    const old = before.find((i) => i.text === words);
    const now = chat.state.items.find((i) => i.text === words);
    assert.equal(P.movedId(old.id, r.moves), now.id, words);
  }
  /* The steps that went are among the earliest, none of the latest 100 rows (the turn's figures came with its end). */
  const tail = chat.state.items.slice(-pages.OVER_ROWS, -1);
  assert.equal(chat.state.items[chat.state.items.length - 1].kind, 'figures');
  assert.deepEqual(tail.map(look), before.slice(1 - pages.OVER_ROWS).map(look));
  /* Fewer than 50 steps over: none go, and the page is not drawn again. */
  const now = resets(panel).length;
  live(busy(n++, 20));
  assert.equal(resets(panel).length, now);
});

test('no step goes from the row the reader reads on', () => {
  const { panel, chat, live } = setup(busyTurns(1, 30, 20));
  /* The reader on the remark of turn 2: the steps of turn 1 may go, none after it. */
  const at = chat.state.items.find((i) => i.text === 'remark 2');
  panel.fromPage({ type: 'reading', id: at.id });
  const was = chat.state.items.map(look);
  let n = 31;
  const had = resets(panel).length;
  for (; n <= 45; n++) live(busy(n, 20));
  const from = chat.state.items.findIndex((i) => i.text === 'remark 2');
  const after = chat.state.items.slice(from).map(look);
  assert.deepEqual(after.slice(0, 30), was.slice(was.indexOf(look(at)), was.indexOf(look(at)) + 30), 'the rows from the reader on are as they were');
  assert.equal(chat.readingId, chat.state.items[from].id, 'the row read keeps its new id');
  assert.ok(resets(panel).length >= had);
});

test('the line brings the earliest steps back, about 200 rows at a time, which then count on top of the line; all back, the view is the whole one', () => {
  const events = busyTurns(1, 30, 20);
  const { panel, chat, live } = setup(events);
  const line = lines(chat.state.items)[0];
  panel.fromPage({ type: 'olderSteps' });
  const r = resets(panel).pop();
  assert.ok(Array.isArray(r.moves) && r.moves.length > 0);
  assert.equal(chat.fetchedRows, 200, 'ten turns of calls');
  assert.equal(P.movedId(line.id, r.moves), chat.state.items.find((i) => i.toolId === 'b1-0').id, 'the line\'s place taken by the first step back');
  assert.equal(lines(chat.state.items).length, 1, 'the line under the next steps left out');
  /* The next turn does not let them go again. */
  const had = resets(panel).length;
  live(busy(31, 20));
  assert.equal(resets(panel).length, had);
  for (let k = 0; k < 10 && lines(chat.state.items).length; k++) panel.fromPage({ type: 'olderSteps' });
  assert.equal(lines(chat.state.items).length, 0);
  assert.deepEqual(chat.state.items.map(look), wholeView([...events, ...busy(31, 20)]).items.map(look), 'row for row');
});

test('turns put behind Show older messages take their steps with them, and come back whole', async () => {
  const events = busyTurns(1, 200, 3);
  const { chat } = setup(events);
  assert.ok(chat.olderHeld, 'turns held');
  assert.equal(lines(chat.state.items).length, 1);
  const { live } = { live: (evs) => { for (const ev of evs) chat.conversation.emit(ev); } };
  for (let n = 201; n <= 260; n++) live(busy(n, 3));
  assert.ok(!chat.olderHeld.events.some((e) => e.type === pages.STEPS_LEFT), 'the turns held hold every step');
  const heldView = vm.reduceAll(chat.olderHeld.events, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' }), 0);
  assert.equal(heldView.items.filter((i) => i.kind === 'tool').length, users(heldView.items).length * 3, 'each with its calls');
  for (let k = 0; chat.state.earlier && k < 100; k++) await chat.loadEarlier();
  const all = wholeView([...events, ...busyTurns(201, 260, 3)]);
  assert.deepEqual(users(chat.state.items), users(all.items), 'every turn back');
  assert.ok(within(chat.state.items, all.items).ok);
});

test('a long Claude Code replay of the shape a real one has keeps more turns than whole-turn cuts would, its prompts within 500 rows and its steps 100 under their line', () => {
  const events = historyFor(longHistory('claude', { rows: 4000 })).events;
  const { chat } = setup(events);
  const k = kinds(chat);
  assert.equal(k.prompts <= 500 && k.prompts > 490, true, `${k.prompts} prompt rows`);
  assert.equal(k.steps, pages.stepLine(k.prompts) - pages.OVER_ROWS);
  const whole = wholeView(events);
  const w = within(chat.state.items, whole.items);
  assert.ok(w.ok);
  assert.ok(w.out.every((it) => it.kind === 'tool' || it.kind === 'reasoning'), 'calls and thoughts left out, nothing else');
  /* Cut by all its rows to 600, as before, it kept about 60 turns. */
  const old = pages.cut(events, pages.SHOWN_ROWS);
  const oldTurns = users(vm.reduceAll(old.latest, vm.initialState(), 0).items).length;
  assert.ok(users(chat.state.items).length >= 2 * oldTurns, `${users(chat.state.items).length} turns against ${oldTurns}`);
  assert.equal(lines(chat.state.items).length, 1);
});

test('an OpenCode page does the same; a Codex page, as Codex\'s own, lets no step go', () => {
  const oc = setup(busyTurns(1, 30, 20), { engine: 'opencode' }).chat;
  assert.equal(lines(oc.state.items).length, 1);
  assert.equal(users(oc.state.items).length, 30);
  const cx = setup(busyTurns(1, 30, 20), { engine: 'codex' });
  assert.equal(lines(cx.chat.state.items).length, 0, 'drawn whole as its engine gives it');
  for (let n = 31; n <= 36; n++) for (const ev of busy(n, 20)) cx.conversation.emit(ev);
  assert.equal(lines(cx.chat.state.items).length, 0, 'whole turns go, no step');
  assert.ok(pages.rowsOf(cx.chat.events) <= pages.SHOWN_ROWS);
  assert.ok(resets(cx.panel).pop().drop > 0);
});

test('the page maps each row\'s id through `moves`, its reader, its thoughts and its bookmarks with it', () => {
  const moves = [[1, 3, 0], [6, 9, -2], [12, 20, 1]];
  assert.equal(P.movedId('i2', moves), 'i2');
  assert.equal(P.movedId('i7', moves), 'i5');
  assert.equal(P.movedId('i4', moves), '', 'a row that went');
  assert.equal(P.movedId('i12', moves), 'i13', 'a row with one come in before it');
  assert.equal(P.movedId('x1', moves), 'x1', 'not a row of the view');
  const t = P.thoughtsMoved({ byKey: new Map([['i2', true], ['i4', false], ['i8', true]]) }, moves);
  assert.deepEqual([...t.byKey], [['i2', true], ['i6', true]]);
  const a = P.awayMarks([], { marked: ['i7', 'i4'], moves, next: () => 'away1' });
  assert.deepEqual(a.marked, ['i5']);
  assert.match(PAGE, /const moves = !shift && Array\.isArray\(m\.moves\) && m\.moves\.length \? m\.moves : null;/);
  assert.match(PAGE, /const reading = \(shift \|\| drop \|\| moves\) && !stick \? readingAt\(\) : null;/);
  assert.match(PAGE, /const at = reading && nodes\.get\(movedTo\(reading\.id\)\);/);
  assert.match(PAGE, /if \(moves\) thoughtsSeen = P\.thoughtsMoved\(thoughtsSeen, moves\);/);
  assert.match(PAGE, /P\.awayMarks\(awayList, \{ [^}]*moves, next:/);
});

test('the line is drawn as a note of the panel\'s, its Show older steps asks for the steps back, and find says older steps are not searched', () => {
  assert.match(PAGE, /else if \(item\.olderSteps === true\) olderStepsLine\(entry, item\);/);
  const fn = /function olderStepsLine\(entry, item\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(fn, /entry\.el\.classList\.add\('older-steps'\);/);
  assert.match(fn, /const show = el\('button', 'older-steps-show', 'Show older steps'\);/, 'a button of its own, which Enter and Space press');
  assert.match(fn, /api\.postMessage\(\{ type: 'olderSteps' \}\);/);
  assert.match(CSS, /\.notice\.older-steps \.older-steps-show \{[^}]*cursor: pointer;/);
  assert.match(FIND, /cl\.contains\('older-steps'\)\) return 'skip';/, 'the line itself is not searched');
  assert.match(FIND, /const steps = none && !earlier && rowsNow\(\)\.some\(\(r\) => has\(r, 'older-steps'\)\);/);
  assert.match(FIND, /earlier \? 'Older messages are not searched' : 'Older steps are not searched'/);
});

test('an export of the whole conversation has the steps the view left out, and no line about them', async () => {
  const events = busyTurns(1, 30, 20);
  const { chat } = setup(events);
  assert.equal(lines(chat.state.items).length, 1);
  const w = await chat.wholeItems();
  assert.equal(w.whole, true);
  assert.equal(lines(w.items).length, 0);
  assert.deepEqual(w.items.map(look), wholeView(events).items.map(look), 'row for row');
  assert.equal(lines(chat.state.items).length, 1, 'the view as it was');
});
