// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the context ring of a conversation whose agent says where it compacts (media/context-ring.js): its hover,
 * from what the view model's head gives, and how the page uses it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('../../media/context-ring.js');
const vm = require('../../src/ui/view-model');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const T0 = Date.UTC(2026, 10, 23, 12, 0, 0);

/* A Codex conversation's head after one call: 21,994 tokens of an 828,400 window, compacting at 784,800. */
function codexHead(extra = {}) {
  const usage = { type: 'usage', input: 21994, cacheRead: 21991, cacheWrite: 0, output: 40, contextUsed: 21994, contextWindow: 828400, reasoning: 30,
    totals: { input: 44303, cacheRead: 21991, cacheWrite: 0, output: 40, reasoning: 30, total: 44343 }, compactAt: 784800, compactSource: 'window', ...extra };
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  s = vm.reduce(s, { type: 'ui.model', model: { id: 'codex/gpt-5.5', contextWindow: 828400 } });
  s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: T0 }, usage, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T0 + 5 }], s, T0 + 5);
  return vm.head(s);
}

test("the hover of a conversation that says where it compacts has Codex Plus's rows: the window, what is in it, the compaction point and the conversation's tokens", () => {
  assert.deepEqual(R.meterLines(codexHead(), 'high'), [
    'gpt-5.5 high · 22.0k / 828.4k tokens (3%)',
    '',
    'Context window: 828.4k',
    'In context: 22.0k (2.7%)',
    'Free: 806.4k (97.3%)',
    'Auto-compact at: 784.8k (94.7%)',
    "762.8k to go · 90% of the model's full window",
    '',
    'This conversation',
    'Input: 44.3k',
    'Cached input: 22.0k',
    'Output: 40',
    'Reasoning: 30',
    'Total: 44.3k',
  ]);
});

test('the compaction note says when the point is reached and which setting placed it; the model line goes without an effort', () => {
  const limited = R.meterLines(codexHead({ compactAt: 400000, compactSource: 'limit' }), '');
  assert.equal(limited[0], 'gpt-5.5 · 22.0k / 828.4k tokens (3%)', 'no effort set');
  assert.equal(limited[6], '378.0k to go · model_auto_compact_token_limit in config.toml');
  const reached = R.meterLines(codexHead({ input: 790000, contextUsed: 790000 }), 'low');
  assert.equal(reached[6], "reached · 90% of the model's full window");
  assert.equal(reached[0], 'gpt-5.5 low · 790.0k / 828.4k tokens (95%)');
  assert.equal(R.meterLines(codexHead({ compactSource: 'odd' }), '')[6], '762.8k to go', 'a source the contract does not name is left out');
  const noTotals = R.meterLines(codexHead({ totals: undefined }), '');
  assert.equal(noTotals.includes('This conversation'), false, 'no totals, no section for them');
  assert.equal(noTotals.length, 7);
});

test('a conversation without a compaction point or a window keeps the plain hover', () => {
  const claude = vm.head(vm.reduceAll([{ type: 'ui.model', model: { id: 'claude/opus', contextWindow: 200000 } }, { type: 'turnStart', turnId: 't1', at: T0 },
    { type: 'usage', input: 2, cacheRead: 21000, cacheWrite: 1500, output: 8, contextUsed: 22510 }], vm.initialState(), T0));
  assert.deepEqual(R.meterLines(claude, 'high'), [], 'Claude Code and OpenCode give no point');
  assert.deepEqual(R.meterLines({ ...codexHead(), contextWindow: 0 }, ''), [], 'no window');
  assert.deepEqual(R.meterLines(null, ''), []);
});

test('a ring with a compaction point is outlined from 15% of the window before that point; one without keeps the 15%-left rule', () => {
  /* 784,800 - 0.15 × 828,400 = 660,540, about 80% of the window. */
  assert.equal(R.lowBeforeCompact(codexHead({ input: 660539, contextUsed: 660539 })), false);
  assert.equal(R.lowBeforeCompact(codexHead({ input: 660540, contextUsed: 660540 })), true);
  assert.equal(R.lowBeforeCompact(codexHead({ input: 800000, contextUsed: 800000 })), true, 'past the point');
  assert.equal(R.lowBeforeCompact(codexHead({ compactAt: 100000, compactSource: 'limit', input: 0, contextUsed: 0, totals: undefined })), false,
    'nothing in use yet, even below a low limit');
  assert.equal(R.lowBeforeCompact(codexHead({ compactAt: 400000, compactSource: 'limit', input: 300000, contextUsed: 300000 })), true, 'from a limit too');
  assert.equal(R.lowBeforeCompact({ ...codexHead(), compactAt: null }), null, "no point: the page's own rule");
  assert.equal(R.lowBeforeCompact({ ...codexHead(), contextWindow: 0 }), null);
  assert.match(PAGE, /const early = R\.lowBeforeCompact\(h\);\n\s*ring\.classList\.toggle\('low', early != null \? early : C\.ringLow\(pct\)\);/);
});

test("the page writes the meter's lines over the plain hover, with the effort the conversation is set to, and loads the ring's script before its own", () => {
  assert.match(PAGE, /ringPlain = ring\.title;\n\s*paintRing\(\);/, 'after the plain hover');
  assert.match(PAGE, /const lines = R\.meterLines\(head, optionSels\.effort\.dataset\.current \|\| ''\);\n\s*const title = lines\.length \? `\$\{lines\.join\('\\n'\)\}[^\n]*: ringPlain;/);
  assert.match(PAGE, /paintModelBtn\(!lastModels\);\n\s*paintRing\(\);/, 'again when the options change');
  assert.match(PANEL, /<script src="\$\{media\('kit\.js'\)\}"><\/script>\n<script src="\$\{media\('composer\.js'\)\}"><\/script>\n<script src="\$\{media\('context-ring\.js'\)\}"><\/script>\n<script src="\$\{media\('plan-bar\.js'\)\}"><\/script>/,
    'after the kit it uses');
});

test('the hover of a conversation that compacts from its ring says what a click does, and while a turn runs that it waits', () => {
  assert.equal(R.compactHint(true, 'idle'), 'Click to compact this conversation now.');
  assert.equal(R.compactHint(true, 'working'), 'Once the turn ends, a click here compacts this conversation.');
  assert.equal(R.compactHint(true, 'waiting'), 'Once the turn ends, a click here compacts this conversation.', 'a request waiting for the user is part of the turn');
  assert.equal(R.compactHint(false, 'idle'), '', 'one that cannot compact');
  assert.equal(R.compactHint(undefined, 'idle'), '');
});

test('the page compacts from the ring by the caps it is given, never while a turn runs, and the ring then is dimmed', () => {
  const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
  assert.match(PAGE, /detached: m\.detached === true, compact: m\.compact === true \};\n\s*paintRing\(\);/, 'caps.compact from the host, painted at once');
  assert.match(PAGE, /function compactFromRing\(\) \{\n\s*if \(!caps\.compact \|\| !head \|\| head\.status !== 'idle'\) return;\n\s*api\.postMessage\(\{ type: 'compact' \}\);/,
    'a message of its own, not a send');
  assert.match(PAGE, /ring\.addEventListener\('click', compactFromRing\);/);
  assert.match(PAGE, /if \(e\.key !== 'Enter' && e\.key !== ' '\) return;\n\s*e\.preventDefault\(\);\n\s*compactFromRing\(\);/, 'and from the keyboard');
  assert.match(PAGE, /const busy = caps\.compact && head\.status !== 'idle';\n\s*ring\.classList\.toggle\('compactable', caps\.compact\);\n\s*ring\.classList\.toggle\('busy', busy\);/);
  assert.match(PAGE, /ring\.setAttribute\('role', 'button'\);\n\s*ring\.tabIndex = 0;\n\s*ring\.setAttribute\('aria-disabled', String\(busy\)\);/);
  assert.match(CSS, /\.ring\.compactable \{\n\s*cursor: pointer;\n\}/);
  assert.match(CSS, /\.ring\.compactable\.busy \{\n\s*cursor: default;\n\s*opacity: 0\.5;\n\}/);
});

const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
function conversation(more = {}) {
  const listeners = new Set();
  const c = {
    sent: [],
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send(...a) { c.sent.push(a); }, abort() {}, setModel: async () => {},
    dispose() {},
    ...more,
  };
  return c;
}
function panelFor(conv) {
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {} });
  panel.fromPage({ type: 'ready' });
  return { panel, chat };
}
const posted = (panel, type) => panel.posted.filter((m) => m.type === type);

test("a conversation with compact() has the ring's capability; the page's compact asks it once at a time, sends nothing and queues nothing", async () => {
  let asked = 0;
  let release = null;
  const conv = conversation({ compact: () => { asked += 1; return new Promise((r) => { release = r; }); } });
  const { panel, chat } = panelFor(conv);
  await settle();
  assert.equal(posted(panel, 'caps').pop().compact, true);
  const before = chat.state;
  panel.fromPage({ type: 'compact' });
  panel.fromPage({ type: 'compact' });
  await settle();
  assert.equal(asked, 1, 'a second click while the first is out asks nothing');
  release();
  await settle();
  panel.fromPage({ type: 'compact' });
  await settle();
  assert.equal(asked, 2, 'and once it is answered, a click asks again');
  assert.deepEqual(conv.sent, [], 'no message goes to the agent');
  assert.equal(chat.state, before, 'and the view has nothing queued');
  assert.deepEqual(posted(panel, 'note'), []);
  chat.dispose();
});

test("an agent's refusal to compact shows under the box; a conversation without compact() has no capability and ignores the message", async () => {
  const busy = conversation({ compact: async () => { throw new Error('Compact is disabled while a chat is in progress'); } });
  const one = panelFor(busy);
  await settle();
  one.panel.fromPage({ type: 'compact' });
  await settle();
  assert.deepEqual(posted(one.panel, 'note').map((m) => m.text), ['Compact is disabled while a chat is in progress']);
  one.chat.dispose();

  const plain = panelFor(conversation());
  await settle();
  assert.equal(posted(plain.panel, 'caps').pop().compact, false, 'OpenCode and Claude Code conversations without it');
  plain.panel.fromPage({ type: 'compact' });
  await settle();
  assert.deepEqual(posted(plain.panel, 'note'), []);
  plain.chat.dispose();
});

test('a reopened conversation shows the model it uses now, not the one its last replayed turn ran on, and so does one drawn again', async () => {
  const NOW = { id: 'codex/gpt-5.5', name: 'gpt-5.5', contextWindow: 828400 };
  const turn = (id, modelId, at) => [{ type: 'turnStart', turnId: id, at, modelId, effort: 'high' }, { type: 'text', delta: 'ok' },
    { type: 'turnEnd', turnId: id, reason: 'endTurn', at: at + 5 }];
  const saved = [...turn('t1', 'codex/gpt-5.4', T0), ...turn('t2', 'codex/gpt-5.4', T0 + 10)];
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conversation(), listModels: async () => [NOW],
    respond() {}, model: NOW });
  chat.replay(saved, NOW);
  assert.equal(chat.state.model.id, 'codex/gpt-5.5', 'the head');
  assert.equal(chat.state.model.contextWindow, 828400);
  assert.equal(chat.state.items.filter((it) => it.kind === 'figures').length, 2, 'the replayed turns are drawn');
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(posted(panel, 'models').pop().current, 'codex/gpt-5.5', 'the model list');
  assert.equal(posted(panel, 'reset').pop().head.model.id, 'codex/gpt-5.5');

  chat.replaceHistory(saved);
  assert.equal(chat.state.model.id, 'codex/gpt-5.5', 'drawn again from the events the host gives anew');

  const same = new ChatPanel({ vscode: createFakeVscode(), panel: createFakePanel(), extensionUri: Uri.file(ROOT), conversation: conversation(),
    listModels: async () => [], respond() {}, model: NOW });
  same.replay([...turn('t1', 'codex/gpt-5.5', T0), { type: 'usage', input: 10, output: 1, contextUsed: 10, contextWindow: 828400 }], { id: 'codex/gpt-5.5', contextWindow: 0 });
  assert.equal(same.state.model.contextWindow, 828400, 'the same model is left as the replay drew it');
  const none = new ChatPanel({ vscode: createFakeVscode(), panel: createFakePanel(), extensionUri: Uri.file(ROOT), conversation: conversation(),
    listModels: async () => [], respond() {} });
  none.replay(turn('t1', 'codex/gpt-5.4', T0), undefined);
  assert.equal(none.state.model.id, 'codex/gpt-5.4', 'without a model of its own the replayed one stays');
  chat.dispose(); same.dispose(); none.dispose();
});
