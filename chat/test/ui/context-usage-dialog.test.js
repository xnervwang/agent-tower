// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Context usage dialog a click on the context ring opens (media/context-usage.js): the one share that the ring,
 * its name for a screen reader and the first line of the box over it say; the dialog's table and its Compact button;
 * the dialog itself in a stand-in DOM; and how chat.js wires it to the ring, /context and the host's answers. How the
 * breakdown reaches the head is in context-usage.test.js.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const U = require('../../media/context-usage.js');
const C = require('../../media/composer.js');
const kit = require('../../media/kit.js');
const vm = require('../../src/ui/view-model');
const { Doc } = require('./home-dom.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'context-usage.css'), 'utf8');

test("the chat page loads the dialog's script after the kit and before chat.js, and its styles", () => {
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }), listModels: async () => [], respond: () => {} });
  try {
    const html = panel.webview.html;
    const at = (name) => html.search(new RegExp(`<script src="[^"]*/media/${name.replace('.', '\\.')}"`));
    assert.ok(at('kit.js') >= 0 && at('context-usage.js') > at('kit.js'), 'after the kit, whose formats it uses');
    assert.ok(at('chat.js') > at('context-usage.js'), 'before chat.js, which makes the dialog when it loads');
    assert.match(html, /<link rel="stylesheet" href="[^"]*\/media\/context-usage\.css">/);
    assert.ok(html.indexOf('/media/context-usage.css') < html.indexOf('</head>'), 'in the head');
  } finally { chat.dispose(); }
});

/* A Claude Code conversation on a model with a 1M window that Claude Code fills to 400k before compacting at 367k, as
   its get_context_usage answer says once it lowered the window: the model's own window is not in it (modelWindow 0). */
const MODEL = { type: 'ui.model', model: { id: 'claude-opus-5-5', name: 'Opus 5.5', contextWindow: 1000000 } };
const USED = { type: 'usage', input: 3, cacheRead: 18000, cacheWrite: 1885, output: 12, contextUsed: 19900 };
const ACCOUNT = {
  type: 'context', used: 19900, window: 400000, modelWindow: 0, autoCompactAt: 367000, model: 'claude-opus-5-5',
  categories: [{ label: 'System prompt', tokens: 2400 }, { label: 'System tools', tokens: 9700 }, { label: 'Skills', tokens: 2800 },
    { label: 'Messages', tokens: 5100 }, { label: 'Autocompact buffer', tokens: 33000 }, { label: 'Free space', tokens: 347000, free: true }],
  memoryFiles: [{ path: '/home/someone/.claude/CLAUDE.md', tokens: 300 }, { path: '/w/CLAUDE.md', tokens: 900 }],
  agents: [{ name: 'reviewer', tokens: 120 }],
};
const headOf = (...evs) => vm.head(vm.reduceAll([MODEL, ...evs], vm.initialState(), 1));

/* ---------- the one share ---------- */

test("the ring, its name and the box's first line say one share, of where Claude Code compacts; the head lines count in its window", () => {
  const h = headOf(USED, ACCOUNT);
  assert.equal(h.contextPct, 2, "the head's share is of the model's whole window");
  assert.equal(U.ringShare(h), 5, '19.9k of the 367k Claude Code fills before compacting');
  assert.equal(U.ringName(U.ringShare(h)), '5% context used. Opens the context breakdown');
  assert.equal(U.usageView(h).figures, '19.9k / 400k tokens (5%)', "the dialog heads its table with the count of Claude Code's window");
  assert.equal(C.contextBox(h, { kfmt: kit.kfmt, pct: kit.pct }).figures, '19.9k / 400.0k tokens (5%)', 'as the box over the ring does');
  assert.equal(U.remainingLine(h), '95% of context remaining until auto-compact.', 'the first line is of the 367k it fills before compacting');
  /* Where the two shares part: 33.9k is 8.5% of the window and 9.2% of the way to the compaction point. */
  const more = { ...h, contextUsed: 33900 };
  assert.deepEqual([U.ringName(U.ringShare(more)), U.usageView(more).figures, C.contextBox(more, { kfmt: kit.kfmt, pct: kit.pct }).figures, U.remainingLine(more)],
    ['9% context used. Opens the context breakdown', '33.9k / 400k tokens (8%)', '33.9k / 400.0k tokens (8%)', '91% of context remaining until auto-compact.']);
  for (const used of [1, 1835, 19900, 33900, 183500, 366999]) {
    const g = { ...h, contextUsed: used };
    const left = Number(/^(\d+)% of context remaining/.exec(U.remainingLine(g))[1]);
    assert.ok(Math.abs(U.ringShare(g) + left - 100) <= 1, `${used}: the ring and what the line says is left make the whole, rounding apart`);
  }
  assert.equal(U.ringShare({ ...h, contextUsed: 399000 }), 100, 'full at the compaction point');
  assert.equal(U.ringShare({ ...h, contextUsed: 420000 }), 100, 'never past full');
});

test('without the agent\'s account the share is of the head\'s window, and nothing in use has no share', () => {
  const plain = headOf(USED);
  assert.equal(U.ringShare(plain), 2);
  assert.equal(U.remainingLine(plain), '98% of context remaining.', 'no compaction point named');
  assert.equal(U.ringShare(headOf()), null);
  assert.equal(U.ringName(null), '0% context used. Opens the context breakdown');
  assert.equal(U.remainingLine(headOf()), '100% of context remaining until auto-compact.');
  assert.equal(U.ringShare({ contextUsed: 500 }), null, 'no window to be a share of');
  assert.equal(U.ringShare(null), null);
  /* Auto-compact off: Claude Code names no point, and what is left is of its window. */
  const off = headOf(USED, { ...ACCOUNT, autoCompactAt: 0 });
  assert.equal(U.ringShare(off), 5);
  assert.equal(U.remainingLine(off), '95% of context remaining.');
  /* A point past the window counts as the window. */
  const past = { contextUsed: 50, contextWindow: 0, contextDetail: { window: 100, autoCompactAt: 400 } };
  assert.deepEqual([U.ringShare(past), U.remainingLine(past)], [50, '50% of context remaining until auto-compact.']);
  /* A compaction leaves the account's window and its point; what fills the window is read again. */
  const kept = headOf(USED, ACCOUNT, { type: 'compaction', status: 'running' }, { type: 'compaction', status: 'completed', summary: 's' });
  assert.deepEqual([kept.contextDetail.window, kept.contextDetail.autoCompactAt, kept.contextDetail.categories, U.ringShare(kept), U.remainingLine(kept)],
    [400000, 367000, [], 5, '95% of context remaining until auto-compact.']);
});

/* A Claude Code conversation's model as the model list names it, and as the program names the model of a reply. */
const PLAIN = { type: 'ui.model', model: { id: 'claude/global.anthropic.claude-opus-5-5', name: 'claude/global.anthropic.claude-opus-5-5', contextWindow: 0 } };
const MARKED = { type: 'ui.model', model: { id: 'claude/global.anthropic.claude-opus-5-5[1m]', name: 'claude/global.anthropic.claude-opus-5-5[1m]', contextWindow: 0 } };

test("the view keeps the account while the model's id gains or loses its window's mark, and forgets it for another model", () => {
  let s = vm.reduceAll([PLAIN, USED, ACCOUNT], vm.initialState(), 1);
  s = vm.reduce(s, MARKED, 2);
  assert.equal(vm.head(s).contextDetail.window, 400000, 'a turn starts on the model with its mark');
  s = vm.reduce(s, PLAIN, 3);
  assert.equal(vm.head(s).contextDetail.window, 400000, 'and ends on it without');
  assert.deepEqual([vm.head(s).contextWindow, U.ringShare(vm.head(s))], [0, 5], 'the list gives no window, the account does');
  s = vm.reduce(s, { type: 'ui.model', model: { id: 'claude/global.anthropic.claude-sonnet-5', name: 'claude/global.anthropic.claude-sonnet-5', contextWindow: 0 } }, 4);
  assert.equal(vm.head(s).contextDetail, null, 'another model counts in another window');
  s = vm.reduceAll([ACCOUNT, { type: 'ui.model', model: { id: 'claude/global.anthropic.claude-sonnet-5[1m]', name: '', contextWindow: 0 } }], s, 5);
  assert.equal(vm.head(s).contextDetail.window, 400000);
  s = vm.reduce(s, MARKED, 6);
  assert.equal(vm.head(s).contextDetail, null, 'with a mark too');
});

test("the account's count is the head's until a call counts again: after a compaction the head counts what the account says", () => {
  let s = vm.reduceAll([MODEL, USED], vm.initialState(), 1);
  assert.equal(vm.head(s).contextUsed, 19900);
  s = vm.reduce(s, { ...ACCOUNT, used: 12000 }, 2);
  assert.equal(vm.head(s).contextUsed, 12000, 'the account came last');
  assert.deepEqual([U.ringShare(vm.head(s)), U.usageView(vm.head(s)).figures], [3, '12k / 400k tokens (3%)']);
  s = vm.reduce(s, { type: 'usage', input: 3, cacheRead: 12000, cacheWrite: 985, output: 12, contextUsed: 13000 }, 3);
  assert.equal(vm.head(s).contextUsed, 13000, 'a call came last');
  s = vm.reduce(s, { ...ACCOUNT, used: 0 }, 4);
  assert.equal(vm.head(s).contextUsed, 13000, 'an account without a count leaves the head\'s');
});

test("a reply's figures give its share of the model's whole window, also where the agent's account names a lower one", () => {
  const turn = (before) => vm.reduceAll([MODEL, ...before, { type: 'turnStart', turnId: 't1', at: 10 },
    { type: 'usage', input: 3, cacheRead: 38000, cacheWrite: 1985, output: 12, contextUsed: 40000, contextWindow: 1000000 },
    { type: 'toolCall', id: 'toolu_r', name: 'Read', input: { file_path: '/w/a.js' }, at: 12 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 20 }], vm.initialState(), 20);
  const figs = (s) => s.items.filter((it) => it.kind === 'figures').pop();
  const call = (s) => s.items.find((it) => it.kind === 'tool');
  const plain = turn([]);
  assert.deepEqual([figs(plain).contextPct, /ctx 4%/.test(figs(plain).text), /ctx 4%/.test(call(plain).callFigures)], [4, true, true], 'of the reply\'s window without an account');
  const counted = turn([ACCOUNT]);
  assert.deepEqual([figs(counted).contextPct, figs(counted).contextWindow, /ctx 4%/.test(figs(counted).text), /ctx 4%/.test(call(counted).callFigures)], [4, 1000000, true, true],
    'of the model\'s window; the ring keeps the account\'s');
  assert.equal(U.ringShare(vm.head(counted)), 11, "the ring's share is of where the account says the agent compacts");
});

test("the ring's name and the box's hint say what a click or Enter opens, and that compacting is done from there", () => {
  assert.equal(U.ringName(6), '6% context used. Opens the context breakdown');
  assert.equal(U.ringName(0), '0% context used. Opens the context breakdown');
  assert.equal(U.hintLine(false, true), 'Click to see what fills the context. You can compact from there.');
  assert.equal(U.hintLine(true, true), 'Press Enter to see what fills the context. You can compact from there.');
  assert.equal(U.hintLine(false, false), 'Click to see what fills the context.', 'an agent without a compact command');
  assert.equal(U.hintLine(true, false), 'Press Enter to see what fills the context.');
});

/* ---------- the dialog's view ---------- */

test("the dialog's table lists the categories in the agent's order with the buffer last, coloured as in the box over the ring", () => {
  const h = headOf(USED, ACCOUNT);
  const v = U.usageView(h, { near: (p) => p.replace(/^\/w\//, '') });
  assert.equal(v.message, '');
  assert.equal(v.failed, '');
  assert.deepEqual([v.model, v.modelId], ['Opus 5.5', 'claude-opus-5-5'], "the head's name for the model the account names, the id as its title");
  assert.deepEqual(v.rows.map((r) => [r.label, r.tokens, r.pct, r.free]), [
    ['System prompt', '2.4k', '0.6%', false],
    ['System tools', '9.7k', '2.4%', false],
    ['Skills', '2.8k', '0.7%', false],
    ['Messages', '5.1k', '1.3%', false],
    ['Free space', '347.0k', '86.8%', true],
    ['Autocompact buffer', '33.0k', '8.3%', false],
  ]);
  /* The first class of a swatch is its colour in the agent's order (claude-popup-fit.test.js has the second). */
  const first = (sw) => sw.split(' ')[0];
  assert.deepEqual(v.rows.map((r) => first(r.sw)), ['sw-0', 'sw-1', 'sw-2', 'sw-3', '', 'sw-buffer'], 'free space has no swatch, the buffer a grey one');
  assert.deepEqual(v.bar.map((b) => [b.label, first(b.sw)]), [['System prompt: 2.4k', 'sw-0'], ['System tools: 9.7k', 'sw-1'], ['Skills: 2.8k', 'sw-2'], ['Messages: 5.1k', 'sw-3'],
    ['Autocompact buffer: 33.0k', 'sw-buffer']], 'the bar leaves free space out');
  assert.deepEqual([...U.swatches(h)].map(([k, sw]) => [k, first(sw)]), [['System prompt', 'sw-0'], ['System tools', 'sw-1'], ['Skills', 'sw-2'], ['Messages', 'sw-3'], ['Autocompact buffer', 'sw-buffer'], ['Free space', '']],
    'the box over the ring colours them alike');
  assert.equal(Math.round(v.bar[4].width * 100) / 100, 8.25);
  assert.deepEqual(v.memory, [{ name: 'CLAUDE.md', title: '/w/CLAUDE.md', tokens: '900' }, { name: '~/.claude/CLAUDE.md', title: '~/.claude/CLAUDE.md', tokens: '300' }],
    'largest first, a file in the folder named from there, one in the home folder with ~');
  assert.deepEqual(v.agents, [{ name: 'reviewer', tokens: '120' }]);
  assert.deepEqual([v.memoryMore, v.agentsMore, v.kinds], [0, 0, []]);
  /* A model the account names apart from the head's is named by its id, as the panel names it, the id as its title. */
  const other = U.usageView({ ...h, contextDetail: { ...h.contextDetail, model: 'claude-sonnet-5' } });
  assert.deepEqual([other.model, other.modelId], ['Sonnet 5', 'claude-sonnet-5']);
  assert.equal(U.usageView({ ...h, model: { id: 'opus', name: 'Opus 5.5' } }).model, 'Opus 5.5', 'an alias the account\'s id contains');
  const ids = { ...h, model: { id: 'claude/global.anthropic.claude-opus-5-5', name: 'claude/global.anthropic.claude-opus-5-5' },
    contextDetail: { ...h.contextDetail, model: 'global.anthropic.claude-opus-5-5' } };
  assert.deepEqual([U.usageView(ids).model, U.usageView(ids).modelId], ['Opus 5.5', 'global.anthropic.claude-opus-5-5'], 'a list that names a model by its id gives way to the name its id reads as');
  const wide = { ...h, model: { id: 'claude/global.anthropic.claude-opus-5-5[1m]', name: 'Opus 5.5 (1M context)' }, contextDetail: { ...h.contextDetail, model: 'global.anthropic.claude-opus-5-5' } };
  assert.deepEqual([U.usageView(wide).model, U.usageView(wide).modelId], ['Opus 5.5', 'global.anthropic.claude-opus-5-5'],
    'the model offered with a larger window is the one the account names, its name without the window, which the head line gives');
});

test('each category Claude Code counts has a colour of its own, eight before they repeat, the buffer and free space apart', () => {
  const names = ['System prompt', 'System tools', 'MCP tools', 'MCP server instructions', 'Custom agents', 'Memory files', 'Skills', 'Messages', 'Plugins'];
  const h = { contextDetail: { categories: [...names.map((label) => ({ label, tokens: 10 })), { label: 'Autocompact buffer', tokens: 5 }, { label: 'Free space', tokens: 50, free: true }] } };
  assert.deepEqual([...U.swatches(h).values()].map((sw) => sw.split(' ')[0]), ['sw-0', 'sw-1', 'sw-2', 'sw-3', 'sw-4', 'sw-5', 'sw-6', 'sw-7', 'sw-0', 'sw-buffer', '']);
  assert.equal(U.swatches(null).size, 0);
  for (const sel of ['.sw-6', '.sw-7', '.sw-buffer']) assert.ok(CSS.includes(`${sel} {`), sel);
  const fill = /function fillCtxBox\(\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(fill, /const sws = CU \? CU\.swatches\(head\) : null;/, 'the box over the ring takes them from the same place');
});

test('more than six memory files or custom agents show five and hold the rest behind Show N more, as the new look does', () => {
  const files = (n) => Array.from({ length: n }, (_, i) => ({ path: `/w/f${i}.md`, tokens: (i + 1) * 100 }));
  const view = (n) => U.usageView({ contextUsed: 10, contextWindow: 100, contextDetail: { memoryFiles: files(n), agents: files(n).map((f, i) => ({ name: `a${i}`, tokens: f.tokens })) } });
  assert.deepEqual([view(6).memoryMore, view(6).agentsMore], [0, 0], 'six show whole');
  assert.deepEqual([view(7).memoryMore, view(7).agentsMore, view(7).memory.length], [2, 2, 7]);
  assert.deepEqual(view(7).memory.slice(0, 2).map((f) => f.name), ['/w/f6.md', '/w/f5.md']);
});

test('the dialog says when the breakdown is being read or could not be, and an agent with no account has the total alone', () => {
  const h = headOf(USED);
  assert.equal(U.usageView(h, { breakdown: true, ask: { state: 'loading' } }).message, 'Loading context usage…');
  assert.equal(U.usageView(headOf(USED, ACCOUNT), { breakdown: true, ask: { state: 'loading' } }).message, '', 'the last breakdown stays while a new one is read');
  const failed = U.usageView(h, { breakdown: true, ask: { state: 'failed', reason: 'the agent gave no breakdown' } });
  assert.equal(failed.failed, 'Couldn’t load context usage: the agent gave no breakdown');
  assert.equal(failed.message, '');
  assert.equal(failed.figures, '19.9k / 1M tokens (2%)', 'the total still shows');
  assert.ok(h.contextBreakdown, 'the head has the last call\'s counts by kind of token');
  assert.deepEqual(failed.kinds, [], 'which an agent that gives an account does not show: after a compaction they are of the context before it');
  assert.equal(U.usageView(h, { breakdown: true, ask: { state: 'failed', reason: '' } }).failed, 'Couldn’t load context usage: no answer came');
  /* OpenCode: no account to ask for, so no word of one being read; the total, its bar and the counts by kind of token. */
  const oc = vm.head(vm.reduceAll([{ type: 'ui.agent', engine: 'opencode' }, { type: 'ui.model', model: { id: 'bedrock/model-x', name: 'Model X', contextWindow: 200000 } },
    { type: 'usage', input: 900, cacheRead: 40000, cacheWrite: 0, output: 300, contextUsed: 41200 }], vm.initialState(), 1));
  const v = U.usageView(oc, { breakdown: false, ask: { state: 'loading' } });
  assert.equal(v.message, '');
  assert.deepEqual([v.model, v.figures], ['Model X', '41.2k / 200k tokens (21%)']);
  assert.deepEqual(v.rows, []);
  assert.deepEqual(v.bar.map((b) => [b.label, Math.round(b.width * 10) / 10]), [['In use: 41.2k', 20.6]]);
  assert.deepEqual(v.kinds, oc.contextBreakdown.split('\n').filter(Boolean));
  assert.ok(v.kinds.length > 0);
  assert.equal(U.usageView(headOf(), {}).message, 'Context usage shows after the first reply.');
  assert.equal(U.usageView({ contextUsed: 1500 }).figures, '1.5k tokens', 'no window, the count alone');
});

test("the dialog's Compact button says what the conversation is doing, as the panel's does", () => {
  const base = { can: true, any: true };
  assert.deepEqual(U.compactButton(base), { label: 'Compact', disabled: false, title: 'Summarize the conversation now to free context', working: false });
  assert.equal(U.compactButton({ ...base, can: false }), null, 'no compact command');
  assert.equal(U.compactButton({ ...base, any: false }), null, 'nothing to compact yet');
  assert.equal(U.compactButton(null), null);
  assert.deepEqual(U.compactButton({ ...base, compacting: true }), { label: 'Compacting…', disabled: true, title: '', working: true });
  assert.equal(U.compactButton({ ...base, queued: true }).label, 'Compact queued');
  assert.deepEqual(U.compactButton({ ...base, waiting: true }), { label: 'Waiting for you', disabled: true, title: 'Answer first, then compact.', working: false });
  assert.deepEqual(U.compactButton({ ...base, done: true }).label, 'Compacted');
  assert.equal(U.compactButton({ ...base, busy: true }).disabled, false, 'a /compact sent while a turn runs waits in the queue');
  assert.deepEqual(U.compactButton({ ...base, busy: true, own: true }), { label: 'Compact', disabled: true, title: 'Compacting waits until the turn ends', working: false },
    'a request of the agent\'s own waits for the turn to end');
  assert.equal(U.compactButton({ ...base, compacting: true, queued: true, waiting: true }).label, 'Compacting…', 'one at a time, in that order');
});

/* ---------- the dialog in a page ---------- */

function page(over = {}) {
  const doc = new Doc();
  global.document = doc;
  const el = (tag, cls, text) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = String(text);
    return e;
  };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const t = { doc, posted: [], compacted: 0, inputFocused: 0, head: headOf(USED, ACCOUNT), ask: null, st: { can: true, any: true, last: 'c1' } };
  const ring = el('button', 'ring');
  doc.body.append(ring);
  t.ring = ring;
  t.usage = U.create({
    el, icon, head: () => t.head, ask: () => t.ask, breakdown: () => true, request: () => t.posted.push('contextUsage'), state: () => t.st,
    near: (p) => p.replace(/^\/w\//, ''), memoryHint: () => '/memory', compact: () => { t.compacted++; }, focusInput: () => { t.inputFocused++; }, ...over,
  });
  t.key = (k, more = {}) => { const ev = doc.event('keydown', { key: k, ...more }); (doc.activeElement || doc.body).dispatchEvent(ev); return ev; };
  t.box = () => doc.querySelector('.cu-box');
  t.buttons = () => t.box().querySelectorAll('button');
  t.text = (sel) => t.box().querySelectorAll(sel).map((e) => e.textContent);
  return t;
}

test('a click on the ring opens the dialog over the page, which asks for the breakdown and draws the panel\'s table', () => {
  const t = page();
  t.ring.focus();
  t.usage.open(t.ring);
  const box = t.box();
  assert.ok(box && t.doc.querySelector('.cl-cover'), 'over the page, in the frame of its other dialogs');
  assert.deepEqual([box.getAttribute('role'), box.getAttribute('aria-modal'), box.getAttribute('aria-label')], ['dialog', 'true', 'Context usage']);
  assert.deepEqual(t.text('.cl-dialog-title'), ['Context usage']);
  assert.deepEqual(t.posted, ['contextUsage'], 'the breakdown is asked for as it opens');
  assert.equal(t.doc.activeElement, box);
  assert.equal(t.usage.isOpen(), true);
  assert.deepEqual(t.text('.cu-compact'), ['Compact']);
  assert.deepEqual([t.text('.cu-model'), t.text('.cu-figures')], [['Opus 5.5'], ['19.9k / 400k tokens (5%)']]);
  assert.deepEqual(box.querySelector('.cu-head').children.map((c) => [c.textContent, c.getAttribute('role')]),
    [['', null], ['Category', 'columnheader'], ['Tokens', 'columnheader'], ['%Share of context', 'columnheader']]);
  assert.equal(box.querySelector('.cu-head .cu-hidden').textContent, 'Share of context', 'the % column is named for a screen reader');
  assert.deepEqual(t.text('.cu-row:not(.cu-head) .cu-name'), ['System prompt', 'System tools', 'Skills', 'Messages', 'Free space', 'Autocompact buffer']);
  assert.equal(box.querySelector('.cu-table').getAttribute('role'), 'table');
  assert.equal(box.querySelectorAll('.cu-seg').length, 5);
  assert.deepEqual(t.text('.cu-section-title'), ['Memory files', 'Custom agents']);
  assert.deepEqual(t.text('.cu-section-hint'), ['/memory']);
  assert.deepEqual(t.text('.cu-detail-name'), ['CLAUDE.md', '~/.claude/CLAUDE.md', 'reviewer']);
});

test('Esc closes the dialog before the page sees it and gives the focus back to the ring; Tab goes round its buttons', () => {
  const t = page();
  t.ring.focus();
  t.usage.open(t.ring);
  const [close, compact] = t.buttons();
  t.key('Tab');
  assert.equal(t.doc.activeElement, close, 'from the dialog to its first button');
  t.key('Tab');
  assert.equal(t.doc.activeElement, compact);
  t.key('Tab');
  assert.equal(t.doc.activeElement, close, 'round again');
  t.key('Tab', { shiftKey: true });
  assert.equal(t.doc.activeElement, compact, 'and back');
  let reached = 0;
  t.doc.body.addEventListener('keydown', () => { reached++; });
  const esc = t.key('Escape');
  assert.equal(esc.stopped, true);
  assert.equal(reached, 0, 'the page does not stop the turn with it');
  assert.equal(t.box(), null);
  assert.equal(t.usage.isOpen(), false);
  assert.equal(t.doc.activeElement, t.ring, 'opened from the keyboard, the focus goes back to the ring');
  assert.equal(t.inputFocused, 0);
});

test('opened by the pointer, closing gives the focus to the message box; a click outside closes it, one inside does not', () => {
  const t = page();
  t.usage.open(null);
  t.box().dispatchEvent(t.doc.event('mousedown'));
  assert.ok(t.box(), 'inside');
  t.buttons()[0].click();
  assert.equal(t.box(), null, 'Close');
  assert.equal(t.inputFocused, 1);
  t.usage.open(null);
  const cover = t.doc.querySelector('.cu-cover');
  cover.dispatchEvent(t.doc.event('mousedown'));
  assert.equal(t.box(), null, 'the page around it');
  assert.equal(t.inputFocused, 2);
});

test('Compact closes the dialog and compacts; while it cannot, the button says why and does nothing', () => {
  const t = page();
  t.usage.open(null);
  t.box().querySelector('.cu-compact').click();
  assert.deepEqual([t.compacted, t.box()], [1, null]);
  t.st = { ...t.st, compacting: true };
  t.usage.open(null);
  const b = t.box().querySelector('.cu-compact');
  assert.deepEqual([b.textContent, b.getAttribute('aria-disabled'), 'working' in b.dataset], ['Compacting…', 'true', true]);
  b.click();
  assert.equal(t.compacted, 1);
  assert.ok(t.box(), 'it stays open');
  t.st = { ...t.st, compacting: false, waiting: true };
  t.usage.refresh();
  assert.equal(t.box().querySelector('.cu-compact').title, 'Answer first, then compact.');
  t.st = { last: 'c1' };
  t.usage.refresh();
  assert.equal(t.box().querySelector('.cu-compact'), null, 'an agent with no compact command has no button');
});

test('the dialog follows the head without drawing again what did not change, and reads the breakdown again after a compaction', () => {
  const t = page();
  t.usage.open(null);
  const body = t.box().querySelector('.cu-body');
  t.usage.refresh();
  assert.equal(t.box().querySelector('.cu-body'), body, 'nothing changed');
  t.head = headOf(ACCOUNT, { ...USED, contextUsed: 25000 });
  t.usage.refresh();
  assert.notEqual(t.box().querySelector('.cu-body'), body);
  assert.deepEqual(t.text('.cu-figures'), ['25k / 400k tokens (6%)']);
  assert.deepEqual(t.posted, ['contextUsage']);
  t.st = { ...t.st, last: 'c2' };
  t.usage.refresh();
  assert.deepEqual(t.posted, ['contextUsage', 'contextUsage'], 'a compaction since it opened');
  t.usage.refresh();
  assert.equal(t.posted.length, 2, 'once for it');
  t.ask = { state: 'failed', reason: 'the program stopped' };
  t.usage.refresh();
  const f = t.box().querySelector('.cu-failed');
  assert.deepEqual([f.textContent, f.getAttribute('role')], ['Couldn’t load context usage: the program stopped', 'alert']);
  t.head = headOf();
  t.ask = null;
  t.usage.refresh();
  assert.deepEqual(t.text('.cu-message'), ['Context usage shows after the first reply.']);
  t.usage.close();
  t.usage.refresh();
  assert.equal(t.box(), null, 'a closed dialog stays closed');
});

test('Show N more shows the rest, keeps the focus on its button and can show fewer again', () => {
  const t = page();
  const files = Array.from({ length: 8 }, (_, i) => ({ path: `/w/f${i}.md`, tokens: (i + 1) * 100 }));
  t.head = { ...t.head, contextDetail: { ...t.head.contextDetail, memoryFiles: files, agents: [] } };
  t.usage.open(null);
  assert.equal(t.box().querySelectorAll('.cu-detail').length, 5);
  const more = t.box().querySelector('.cu-more');
  assert.deepEqual([more.textContent, more.getAttribute('aria-expanded')], ['Show 3 more', 'false']);
  more.focus();
  more.click();
  assert.equal(t.box().querySelectorAll('.cu-detail').length, 8);
  assert.deepEqual([t.doc.activeElement.textContent, t.doc.activeElement.getAttribute('aria-expanded')], ['Show fewer', 'true'], 'the focus stays on it');
  t.doc.activeElement.click();
  assert.equal(t.box().querySelectorAll('.cu-detail').length, 5);
});

/* ---------- the page ---------- */

test('chat.js gives the ring one share and the panel\'s name, and opens the dialog from the ring, /context and the Claude Code part', () => {
  assert.match(PAGE, /const pct = LOOK === 'panel' && CU \? CU\.ringShare\(h\) : typeof h\.contextPct === 'number'/, "a Codex ring keeps the share Codex gives (contextPct)");
  assert.match(PAGE, /el, icon, head: \(\) => head, ask: \(\) => ctxAsk,/);
  assert.doesNotMatch(PAGE, /keeper\(|accountHead|heldAccount/, 'the view keeps the account itself');
  assert.match(PAGE, /ring\.setAttribute\('aria-label', LOOK === 'panel' && CU \? CU\.ringName\(pct\) :/);
  assert.match(PAGE, /const usageCompacts = \(\) => AGENT === 'Claude Code' \|\| agentHas\('compact'\) \|\| caps\.compact === true;/);
  assert.match(PAGE, /const usage = LOOK === 'panel' && CU \? CU\.create\(\{/, 'a Codex page keeps its own meter box');
  const click = /ring\.addEventListener\('click', \(e\) => \{([\s\S]*?)\n  \}\);/.exec(PAGE)[1];
  assert.match(click, /^\s*if \(CH && CH\.ringClick\(e\)\) return;/, 'a Codex ring compacts as Codex\'s meter does');
  assert.match(click, /if \(usage\) \{ openUsage\(e\.detail === 0 \|\| ring\.matches\(':focus-visible'\) \? ring : null\); return; \}/);
  assert.doesNotMatch(click, /\/compact|postMessage/, 'the ring does not compact by itself');
  assert.match(PAGE, /own\(\{ name: 'context', description: 'Show current context usage', icon: 'pie-chart', over: true, run: \(\) => openUsage\(null\) \}\);/);
  assert.match(PAGE, /openContext: \(\) => \{ if \(head\) openUsage\(null\); \}/);
  assert.match(PAGE, /if \(usage\) usage\.refresh\(\);\n\s*askAccount\(h\);/, 'an open dialog follows each new head');
  assert.match(PAGE, /ctxAsk = m\.state === 'loading'[^\n]*\n\s*if \(!ctxBox\.hidden\) \{ fillCtxBox\(\); placeCtxBox\(\); \}\n\s*if \(usage\) usage\.refresh\(\);/, 'and each word of the host on the breakdown');
  assert.match(PAGE, /\/\* Whether the dialog offers to compact follows the agent's commands\. \*\/\n\s*if \(usage\) usage\.refresh\(\);/, 'and the agent\'s commands');
});

test("the box over the ring has the panel's two lines and neither Compact now nor the cost", () => {
  const fill = /function fillCtxBox\(\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(fill, /const m = C\.contextBox\(head, \{ kfmt: KIT && KIT\.kfmt, pct: KIT && KIT\.pct \}\);/);
  assert.match(fill, /const out = \[el\('div', 'ctx-remaining', CU \? CU\.remainingLine\(head\) : m\.remaining\)\];/);
  assert.match(fill, /CU\.hintLine\(!ring\.matches\(':hover'\) && ring\.matches\(':focus-visible'\), usageCompacts\(\)\)/);
  assert.doesNotMatch(fill, /Compact now|ctx-compact|m\.cost|ctx-cost/);
  assert.doesNotMatch(PAGE, /ctxKeepUntil/, 'nothing opens the box from the slash menu any more');
});

test("after a compaction the ring keeps Claude Code's window and the head's count, and the box no stale counts by kind of token", () => {
  /* The compaction's postTokens is not the context the next call sends (the system prompt and the tools are not in it),
     so the head's count stands until a call counts again, as on the panel's ring. */
  const s = vm.reduceAll([MODEL, USED, ACCOUNT, { type: 'compaction', status: 'running' }, { type: 'compaction', status: 'completed', summary: 's', trigger: 'manual', preTokens: 19900, postTokens: 3100 }], vm.initialState(), 1);
  const after = vm.head(s);
  assert.deepEqual([after.contextUsed, U.ringShare(after), U.usageView(after, { breakdown: true }).figures], [19900, 5, '19.9k / 400k tokens (5%)']);
  const fill = /function fillCtxBox\(\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.doesNotMatch(fill, /postTokens/, 'the box does not count what a compaction says it left');
  assert.match(fill, /if \(m\.kinds\.length && !\(usage && caps\.contextUsage\)\) \{/, 'the box leaves out the last call\'s counts by kind of token where the agent gives an account');
});

test('the page asks for the account in a running turn: once for each model it names, its window\'s mark and all, and after each compaction', () => {
  const ask = /function askAccount\(h\) \{([\s\S]*?)\n  \}/.exec(PAGE)[1];
  assert.match(ask, /if \(!usage \|\| !caps\.contextUsage \|\| !h \|\| h\.status === 'idle'\) return;/, 'never for a conversation at rest, whose program it would start');
  assert.match(ask, /const done = lastEntry\(\(e\) => e\.item && e\.item\.kind === 'compaction' && e\.item\.status === 'completed'\);\n\s*const key = `\$\{h\.model \? h\.model\.id : ''\}\|\$\{done \? done\.item\.id : ''\}`;/);
  assert.match(ask, /if \(accountAskedFor === key\) return;\n\s*accountAskedFor = key;\n\s*api\.postMessage\(\{ type: 'contextUsage' \}\);/);
});

function panelWith(contextUsage) {
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.contextUsage = contextUsage;
  let t = 1000;
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, now: () => t });
  panel.fromPage({ type: 'ready' });
  return { panel, chat, tick: (ms) => { t += ms; } };
}
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
async function until(ok, what) {
  const end = Date.now() + 5000;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`gave up waiting for ${what}`);
    await settle(5);
  }
}

test('after a compaction the panel reads the account again however fresh the last one, and the head counts what it says', async () => {
  const asked = [];
  const answers = [41200, 12100];
  const { panel, chat } = panelWith(async (o) => {
    asked.push(o);
    const total = answers[Math.min(asked.length - 1, answers.length - 1)];
    return { model: 'claude-opus-5-5', totalTokens: total, maxTokens: 400000, percentage: 0, autoCompactAt: 367000,
      categories: [{ id: 'messages', name: 'Messages', tokens: total, kind: 'used' }, { id: 'free', name: 'Free space', tokens: 400000 - total, kind: 'free' }], memoryFiles: [], agents: [] };
  });
  try {
    chat.dispatch({ type: 'usage', input: 2, cacheRead: 40000, cacheWrite: 1186, output: 12, contextUsed: 41200 });
    panel.fromPage({ type: 'contextUsage' });
    await until(() => asked.length === 1 && vm.head(chat.state).contextDetail, 'the first answer');
    await settle();
    panel.fromPage({ type: 'contextUsage' });
    await settle();
    assert.equal(asked.length, 1, 'the same size and fresh: not again');
    chat.dispatch({ type: 'compaction', status: 'running' });
    chat.dispatch({ type: 'compaction', status: 'completed', summary: 's', trigger: 'manual', preTokens: 41200, postTokens: 3100 });
    assert.equal(vm.head(chat.state).contextUsed, 41200, 'the compaction leaves the count of the call before it');
    panel.fromPage({ type: 'contextUsage' });
    await until(() => asked.length === 2, 'the answer after the compaction');
    await until(() => vm.head(chat.state).contextUsed === 12100, 'the head taking the account\'s count');
    assert.equal(vm.head(chat.state).contextDetail.categories.find((c) => c.label === 'Messages').tokens, 12100);
    await settle();
    panel.fromPage({ type: 'contextUsage' });
    await settle();
    assert.equal(asked.length, 2, 'that answer is fresh in its turn: the size it left is the one it counted');
  } finally { panel.dispose(); }
});

test("the dialog's look is the theme's", () => {
  const block = (sel) => {
    const i = CSS.indexOf(`${sel} {`);
    assert.ok(i >= 0, sel);
    return CSS.slice(i, CSS.indexOf('}', i) + 1);
  };
  assert.doesNotMatch(CSS, /#[0-9a-f]{3,8}\b|rgba?\(/i, 'no colour of its own');
  assert.match(block('.cl-dialog-box.cu-box'), /width: min\(440px, calc\(100vw - 32px\)\);/, "at most 440px wide, as the panel's");
  assert.match(block('.cu-compact'), /position: absolute;/);
  assert.match(block('.cu-hidden'), /clip: rect\(0 0 0 0\);/, 'the share column\'s name for a screen reader alone');
});

test('Loading context usage… is marked for the ring a Claude Code page draws before it, as the panel\'s new look writes it; the words that say why there is no breakdown are not', () => {
  const t = page();
  t.head = headOf(USED);
  t.ask = { state: 'loading' };
  t.usage.open(t.ring);
  const m = t.box().querySelector('.cu-message');
  assert.deepEqual([m.textContent, m.getAttribute('data-working')], ['Loading context usage…', '']);
  t.head = headOf();
  t.ask = null;
  t.usage.refresh();
  const n = t.box().querySelector('.cu-message');
  assert.deepEqual([n.textContent, n.getAttribute('data-working')], ['Context usage shows after the first reply.', null]);
  t.usage.close();
});
