// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows a long conversation's cap counts (src/host/turn-pages.js rowsOf, kindsOf, turnKinds) are the rows its chat
 * page draws: on the page of each agent (Claude Code, Codex, OpenCode, Antigravity), for every kind of row, the view
 * that view-model.js builds from the events has as many items as the count says, in the same two kinds, the
 * messages and replies and the steps (the line where steps were left out being a row of neither), and each turn as
 * many as the count gives it. The page draws each item of the
 * view as one row (media/chat.js upsert): the rows of a Codex turn as the long run's stand-in Codex keeps one, a turn
 * that failed among them, are all counted, and a Codex tab kept open that puts its earliest turns back holds no more
 * rows than its cap lets it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const vm = require('../../src/ui/view-model');
const pages = require('../../src/host/turn-pages');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { historyFor } = require('../../src/host/history');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const { CASES } = require('./page-rows-catalog');
const codexMapper = require('../../../src/engines/codex/mapper');

const ROOT = path.join(__dirname, '..', '..');
const ENGINES = ['claude', 'codex', 'opencode', 'antigravity'];
/* The kinds of item Claude Code's panel counts as steps, the rest being messages and replies but for the line over the
   first row after steps left out, a row of neither kind. */
const STEP_KINDS = new Set(['tool', 'reasoning', 'permission', 'question', 'dialog', 'subagent']);

const base = (engine) => vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
const kindsOfItems = (items) => ({ prompts: items.filter((i) => !STEP_KINDS.has(i.kind) && i.olderSteps !== true).length,
  steps: items.filter((i) => STEP_KINDS.has(i.kind)).length, rows: items.length });
const kindsOnly = ({ prompts, steps }) => ({ prompts, steps });

/* The items the view built from `events` one at a time makes in each turn: those an event from a turnStart to the next
   one makes, but the figures and the notice of the turn the next turnStart ends, which are that turn's. */
function itemsByTurn(events, engine) {
  let s = base(engine);
  const turns = [];
  let span = null;
  for (const ev of events) {
    const had = s.items.length;
    const ending = ev && ev.type === 'turnStart' && s.turn ? s.turn.id : null;
    s = vm.reduce(s, ev, 0);
    const made = s.items.slice(had);
    if (ev && ev.type === 'turnStart') {
      if (span) span.push(...made.filter((it) => ending !== null && it.turn === ending));
      span = [];
      turns.push(span);
      span.push(...made.filter((it) => ending === null || it.turn !== ending));
    } else if (span) span.push(...made);
  }
  return turns.map(kindsOfItems);
}

for (const c of CASES) {
  test(`${c.name}: every page's count is the rows its view has, of each kind and in each turn`, () => {
    for (const engine of ENGINES) {
      const view = vm.reduceAll(c.events, base(engine), 0);
      assert.deepEqual(pages.kindsOf(c.events, engine), kindsOnly(kindsOfItems(view.items)), `${engine}: ${view.items.map((i) => i.kind).join(' ')}`);
      assert.equal(pages.rowsOf(c.events, engine), view.items.length, engine);
      assert.deepEqual(pages.turnKinds(c.events, engine), itemsByTurn(c.events, engine), `${engine}, by turn`);
    }
  });
}

test('a page counts as the default agent\'s, OpenCode\'s, when its agent is not named', () => {
  for (const c of CASES) assert.deepEqual(pages.kindsOf(c.events), pages.kindsOf(c.events, 'opencode'), c.name);
});

/* A Codex conversation as the long run's stand-in Codex keeps it (test/fake-codex-app-server.js runTurn, keep): a turn
   that thinks, replies, runs a command and changes a file, and one that fails, as the Codex engine replays them. */
function standInTurns(n) {
  const cmd = { type: 'commandExecution', id: 'c1', command: 'echo hi', cwd: '/w', status: 'completed', commandActions: [], aggregatedOutput: 'hi\n', exitCode: 0, durationMs: 5, processId: null, source: 'agent' };
  const change = { type: 'fileChange', id: 'f1', status: 'completed', changes: [{ path: '/w/a.txt', kind: { type: 'update', move_path: null }, diff: '@@ -1 +1 @@\n-old\n+new' }] };
  const turns = [];
  for (let k = 1; k <= n; k++) {
    const startedAt = 1797000000 + k * 10;
    const message = { type: 'userMessage', id: `user-turn-${k}`, content: [{ type: 'text', text: k % 10 === 0 ? 'fail' : `ask ${k}`, text_elements: [] }] };
    turns.push(k % 10 === 0
      ? { id: `turn-${k}`, status: 'failed', startedAt, completedAt: startedAt + 1, error: { message: 'Your input exceeds the context window of this model.', codexErrorInfo: 'contextWindowExceeded' }, items: [message] }
      : { id: `turn-${k}`, status: 'completed', startedAt, completedAt: startedAt + 5, error: null, items: [message,
        { type: 'reasoning', id: 'r1', summary: ['Thinking.'], content: [] }, { type: 'agentMessage', id: 'm1', text: 'Running it.' }, cmd, change] });
  }
  return codexMapper.historyEvents({ id: '01a20000-0000-7000-8000-00000000c0de', cwd: '/w', path: null, turns });
}

test("the stand-in Codex's turns are counted whole: seven rows for a turn that ran, three for one that failed", () => {
  const events = standInTurns(10);
  const rows = pages.turnKinds(events, 'codex').map((k) => k.rows);
  assert.deepEqual(rows, [7, 7, 7, 7, 7, 7, 7, 7, 7, 3]);
  const view = vm.reduceAll(events, base('codex'), 0);
  assert.equal(pages.rowsOf(events, 'codex'), view.items.length);
});

test('a Codex tab kept open, once its turns go over the cap, holds no more rows than it lets come over', () => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'codex';
  const all = standInTurns(300);
  const starts = pages.turnStarts(all);
  /* The latest turns, as Codex's engine gives a long conversation a page at a time, and the rest played in live. */
  const from = starts[starts.length - 80];
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  chat.replay(historyFor([{ type: 'earlierHistory', before: from }, ...all.slice(from)]).events);
  panel.fromPage({ type: 'ready' });
  const more = standInTurns(120).map((ev) => ({ ...ev, ...(ev.turnId ? { turnId: `live-${ev.turnId}` } : {}) }));
  let most = 0;
  for (const ev of more) {
    conversation.emit(ev);
    if (ev.type === 'turnEnd') most = Math.max(most, chat.state.items.length);
  }
  const cap = pages.SHOWN_ROWS + pages.OVER_ROWS;
  assert.ok(most <= cap, `at most ${most} rows after a turn's end, over ${cap}`);
  assert.ok(chat.olderHeld && chat.olderHeld.events.length > 0, 'the earliest turns went back');
  assert.equal(pages.rowsOf(chat.events, 'codex'), chat.state.items.length, 'the count is the rows the view has');
});
