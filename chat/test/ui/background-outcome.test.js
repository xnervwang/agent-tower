// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of a call whose command ran in the background shows how that command ended, as the Claude Code panel's new
 * look draws it: a background event that ends it (status 'done') may say its `outcome`, and the row of one that failed
 * has a red dot, the row of one that was stopped a grey hollow ring; one that completed, or whose end says nothing,
 * keeps the row's own dot. The same on every agent's page, live and when the conversation's history is read back.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vmod = require('vm');
const { ChatPanel } = require('../../src/ui/chat-panel');
const vm = require('../../src/ui/view-model');
const { historyFor } = require('../../src/host/history');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const MODEL = { id: 'claude-opus-5-5', name: 'Opus 5.5', vendor: 'Anthropic', contextWindow: 200000 };
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));

/* The page's helper that names a row's end class, run on its own. */
function backgroundEnd() {
  const m = /\n {2}const backgroundEnd = (\(item\) => [^\n]+);\n/.exec(PAGE);
  assert.ok(m, 'chat.js has backgroundEnd');
  return vmod.runInNewContext(m[1]);
}
const ruleOf = (selector) => {
  const at = CSS.indexOf(`${selector} {`);
  assert.ok(at >= 0, `a rule for ${selector}`);
  return CSS.slice(at, CSS.indexOf('}', at) + 1);
};

/* A Claude Code turn that moves a command to the background, as the engine gives it. */
const bgTurn = (n) => [
  { type: 'turnStart', turnId: `t${n}`, at: 1000 * n },
  { type: 'userMessage', text: `run job ${n}`, at: 1000 * n + 1 },
  { type: 'toolCall', id: `toolu_${n}`, name: 'Bash', input: { command: `sleep ${n}0`, run_in_background: true }, at: 1000 * n + 2 },
  { type: 'toolResult', id: `toolu_${n}`, content: `Command running in background with ID: b${n}`, isError: false, at: 1000 * n + 3 },
  { type: 'background', id: `toolu_${n}`, kind: 'shell', title: `sleep ${n}0`, status: 'running', at: 1000 * n + 4 },
  { type: 'turnEnd', turnId: `t${n}`, reason: 'endTurn', at: 1000 * n + 5 },
];
const bgEnd = (n, outcome) => ({ type: 'background', id: `toolu_${n}`, kind: 'shell', title: `sleep ${n}0`, status: 'done', at: 1000 * n + 600,
  ...(outcome ? { outcome } : {}) });
/* Four commands: one completed, one failed, one stopped, one whose end says nothing. */
const OUTCOMES = ['completed', 'failed', 'stopped', undefined];
const script = () => [...OUTCOMES.flatMap((_, i) => bgTurn(i + 1)), ...OUTCOMES.map((o, i) => bgEnd(i + 1, o))];

function setup() {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [MODEL], model: MODEL });
  return { panel, conversation, chat };
}
/* The latest of each tool item the page was given, by its call. */
function rowsGiven(panel) {
  const rows = new Map();
  for (const m of panel.posted) if (m.type === 'reset' || m.type === 'update') for (const it of m.items || []) if (it && it.kind === 'tool') rows.set(it.toolId, it);
  return rows;
}
/* The classes the page gives a call's row that this change adds to: its state, the ring while the command runs in the
   background, how it ended. */
function classesOf(item, running) {
  return `state-${item.state}${running ? ' bg-runs' : ''}${backgroundEnd()(item)}`;
}
function assertRows(rows, how) {
  const want = [['completed', ''], ['failed', ' bg-failed'], ['stopped', ' bg-stopped'], [undefined, '']];
  want.forEach(([outcome, cls], i) => {
    const it = rows.get(`toolu_${i + 1}`);
    assert.ok(it, `${how}: the row of command ${i + 1}`);
    assert.equal(it.state, 'done', `${how}: the call itself ended well`);
    assert.equal(it.backgroundOutcome, outcome, `${how}: the row keeps how its command ended (${outcome || 'not said'})`);
    assert.equal(classesOf(it, false), `state-done${cls}`, `${how}: its classes`);
  });
}

test('the view model keeps on the call\'s row how its background command ended, and a later start takes that away', () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  for (const ev of bgTurn(1)) s = vm.reduce(s, ev);
  const row = () => s.items.find((it) => it.kind === 'tool' && it.toolId === 'toolu_1');
  assert.equal(row().backgroundOutcome, undefined, 'nothing while it runs');
  s = vm.reduce(s, bgEnd(1, 'failed'));
  assert.equal(row().backgroundOutcome, 'failed');
  assert.equal(s.background.toolu_1.outcome, 'failed', 'the background record keeps it too');
  assert.deepEqual(vm.head(s).background, [], 'and it no longer runs');
  s = vm.reduce(s, bgEnd(1));
  assert.equal(row().backgroundOutcome, 'failed', 'an end that says nothing more keeps what an earlier one said');
  s = vm.reduce({ ...s, background: {} }, bgEnd(1));
  assert.equal(row().backgroundOutcome, 'failed', 'also once the oldest ended commands have left the background list');
  s = vm.reduce(s, { type: 'background', id: 'toolu_1', kind: 'shell', title: 'sleep 10', status: 'running', at: 9000 });
  assert.equal(row().backgroundOutcome, undefined, 'it runs again: no end to draw');
  s = vm.reduce(s, bgEnd(1, 'stopped'));
  assert.equal(row().backgroundOutcome, 'stopped');
  s = vm.reduce(s, { type: 'background', id: 'toolu_1', kind: 'shell', title: 'sleep 10', status: 'running', at: 9100 });
  s = vm.reduce(s, bgEnd(1, 'exploded'));
  assert.equal(row().backgroundOutcome, undefined, 'an outcome the page does not know says nothing');
  assert.deepEqual(vm.head(s).background, [], 'the command still ended');
});

test('live: each command\'s row takes the class of how it ended as the events come', async () => {
  const { panel, conversation, chat } = setup();
  panel.fromPage({ type: 'ready' });
  await settle(5);
  for (const ev of script()) conversation.emit(ev);
  await settle(60);
  assertRows(rowsGiven(panel), 'live');
  chat.dispose();
});

test('read back: a conversation\'s history draws the same rows as when it ran', async () => {
  const { panel, chat } = setup();
  /* The replay of a transcript, as the engine reads it back: the end of each command comes in the turn that its
     notice began, after the turn that started it ended, with no event that it runs. */
  const replayed = [];
  OUTCOMES.forEach((o, i) => {
    replayed.push(...bgTurn(i + 1).filter((ev) => ev.type !== 'background'));
    replayed.push({ type: 'turnStart', turnId: `n${i + 1}`, at: 1000 * (i + 1) + 500, unsolicited: true, origin: 'task-notification' },
      bgEnd(i + 1, o), { type: 'turnEnd', turnId: `n${i + 1}`, reason: 'endTurn', at: 1000 * (i + 1) + 700 });
  });
  chat.replay(historyFor(replayed).events, MODEL);
  panel.fromPage({ type: 'ready' });
  await settle(30);
  const reset = panel.posted.filter((m) => m.type === 'reset').pop();
  assert.ok(reset, 'the page is drawn whole');
  assertRows(rowsGiven({ posted: [reset] }), 'history');
  chat.dispose();
});

test('the page adds the end class to the row with its other classes, whatever the agent', () => {
  const end = backgroundEnd();
  assert.equal(end({ backgroundOutcome: 'failed' }), ' bg-failed');
  assert.equal(end({ backgroundOutcome: 'stopped' }), ' bg-stopped');
  assert.equal(end({ backgroundOutcome: 'completed' }), '', 'a completed command keeps the row\'s own dot');
  assert.equal(end({}), '', 'an end that says nothing keeps it too');
  assert.equal(end({ backgroundOutcome: 'weird' }), '');
  assert.equal(end(null), '');
  assert.match(PAGE, /entry\.el\.className = `tool tl state-\$\{item\.state\}[^`]*\$\{bgRows\.has\(item\.id\) \? ' bg-runs' : ''\}\$\{backgroundEnd\(item\)\}`;/,
    'the class goes with the row\'s other classes on every redraw');
  assert.ok(PAGE.indexOf('const backgroundEnd = ') < PAGE.indexOf("case 'tool': {"), 'declared before the rows are drawn');
});

test('the marks: a failed command\'s row has the red dot of a failed call, a stopped one\'s a grey hollow ring, on a row whose call ended well', () => {
  const failed = ruleOf('body #log .tool.tl.state-done.bg-failed:not(.bg-runs)::before');
  /* The page's red, the panel's error mark on a Claude Code page (claude-fail-dot.test.js). */
  assert.match(failed, /background: var\(--fail-dot, var\(--fail\)\);/, 'the colour of a failed call\'s dot');
  assert.doesNotMatch(failed, /border/, 'a dot, not a ring');
  const stopped = ruleOf('body #log .tool.tl.state-done.bg-stopped:not(.bg-runs)::before');
  assert.match(stopped, /box-sizing: border-box;/);
  assert.match(stopped, /border: 1\.5px solid var\(--muted\);/, 'grey, as the row of a turn you stopped');
  assert.match(stopped, /background: transparent;/);
  assert.match(stopped, /box-shadow: none;/);
  assert.match(stopped, /animation: none;/);
  assert.doesNotMatch(CSS, /bg-completed/, 'a completed command has no mark of its own');
  assert.doesNotMatch(CSS, /\[data-agent[^{]*\.bg-(?:failed|stopped)/, 'the same on every agent\'s page');
  assert.ok(CSS.indexOf('.bg-failed:not(.bg-runs)') > CSS.indexOf('body #log .tool.tl.bg-runs::before'), 'after the ring of one that runs');
});
