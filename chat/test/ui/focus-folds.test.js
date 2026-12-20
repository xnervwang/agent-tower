// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Focus view's folds as the Claude Code panel makes them (media/focus-folds.js): every step between two rows Focus view
 * keeps is one fold with one row, its thoughts among its calls; the row's name in the panel's four forms; one time line
 * for the whole fold; what the row says while the fold runs and once it has settled; and what a click records.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../media/chat.js');
const FV = require('../../media/focus-view.js');
const FF = require('../../media/focus-folds.js');
const { fakeEl, fakeDocument } = require('./codex-fake-page');

const read = (id, path, at) => ({ id, kind: 'tool', turn: 't1', name: 'Read', state: 'done', file: { path }, at, doneAt: at + 1000, callFigures: `ctx ${at / 1000}% · stand-in-1` });
const bash = (id, at, extra = {}) => ({ id, kind: 'tool', turn: 't1', name: 'Bash', state: 'done', at, doneAt: at + 2000, callFigures: `ctx ${at / 1000}% · stand-in-1`, ...extra });
const thought = (id, at, ms, turn = 't1') => ({ id, kind: 'reasoning', turn, text: `Thinking about step ${id}.`, at, durationMs: ms, rowModel: `ctx ${at / 1000}% · stand-in-1` });
/* A turn of fifteen steps: thoughts with words among commands and reads, a failed command, two replies between them. */
const TURN = [
  { id: 'u1', kind: 'user', turn: 't1', text: 'Find why the upload retries once.', at: 1000 },
  thought('k1', 2000, 1200),
  bash('c1', 4000),
  thought('k2', 7000, 800),
  read('r1', '/w/upload.js', 8000),
  bash('c2', 10000, { state: 'error', result: 'Exit code 1' }),
  thought('k3', 13000, 400),
  bash('c3', 14000),
  read('r2', '/w/retry.js', 17000),
  { id: 'x1', kind: 'text', turn: 't1', text: 'The client retries once; the notes say three times.', at: 19000 },
  thought('k4', 20000, 2000),
  { id: 'e1', kind: 'tool', turn: 't1', name: 'Edit', state: 'done', file: { path: '/w/retry.js' }, change: { path: '/w/retry.js', added: 2, removed: 1 }, at: 23000, doneAt: 23500, callFigures: 'ctx 23% · stand-in-1' },
  bash('c4', 24000),
  { id: 'x2', kind: 'text', turn: 't1', text: 'Done: three tries now.', at: 27000 },
  { id: 'f1', kind: 'figures', turn: 't1' },
];
const exitCode = () => true;
const hiddenOf = (items) => FF.folded(items, P.focusHidden(items));

test('every thought folds with the calls: a fold runs from one reply to the next, thinking and calls alike, and a reply ends it', () => {
  const before = P.focusHidden(TURN);
  assert.ok(!before.has('k1'), 'the shared rule keeps a thought with words in a row of its own');
  const hidden = hiddenOf(TURN);
  for (const id of ['k1', 'k2', 'k3', 'k4']) assert.ok(hidden.has(id), `${id} folds away`);
  assert.ok(!hidden.has('x1') && !hidden.has('x2') && !hidden.has('u1'), 'your message and the replies stay');
  const lines = FF.lines(TURN, hidden);
  assert.deepEqual([...lines.keys()], ['k1', 'k4'], 'one fold before the first reply, one before the second');
  const a = lines.get('k1');
  assert.deepEqual(a.rows, ['k1', 'c1', 'k2', 'r1', 'c2', 'k3', 'c3', 'r2'], 'no break between a thought and a call');
  assert.deepEqual([a.calls, a.steps, a.failed, a.thoughts.length], [5, 8, 1, 3]);
  assert.deepEqual(a.ids, ['c1', 'r1', 'c2', 'c3', 'r2'], 'its calls in order, for the words');
  assert.equal(a.thinkingMillis, 2400, 'how long its thoughts took in all');
  assert.equal(a.until, 19000, 'the reply after it ends it');
  assert.deepEqual(lines.get('k4').rows, ['k4', 'e1', 'c4']);
  assert.deepEqual([a.progress, lines.get('k4').progress], ['settled', 'settled']);
  assert.equal(P.focusLines(TURN, before).size, 4, 'the shared runs split at each thought kept in view');
});

test("the fold's name is the panel's: N tool calls with · N failed, Thinking… or Thought for Ns for thinking alone, N hidden steps for the rest", () => {
  assert.equal(FF.titleOf({ toolCallCount: 1, errorCount: 0 }), '1 tool call');
  assert.equal(FF.titleOf({ toolCallCount: 12, errorCount: 0 }), '12 tool calls');
  assert.equal(FF.titleOf({ toolCallCount: 12, errorCount: 3 }), '12 tool calls \u00b7 3 failed');
  assert.equal(FF.titleOf({ toolCallCount: 1234, errorCount: 0 }), '1,234 tool calls');
  const think = { toolCallCount: 0, errorCount: 0, thinkingOnly: true, hiddenRenderableCount: 1 };
  assert.equal(FF.titleOf({ ...think, thinkingStreaming: true, thinkingMillis: null }), 'Thinking\u2026');
  assert.equal(FF.titleOf({ ...think, thinkingStreaming: false, thinkingMillis: 2400 }), 'Thought for 2s');
  assert.equal(FF.titleOf({ ...think, thinkingStreaming: false, thinkingMillis: 300 }), 'Thought for 1s', 'at least a second');
  assert.equal(FF.titleOf({ ...think, thinkingStreaming: false, thinkingMillis: null }), 'Thought', 'when how long is not known');
  assert.equal(FF.titleOf({ toolCallCount: 0, errorCount: 0, thinkingOnly: false, hiddenRenderableCount: 2 }), '2 hidden steps');
  assert.equal(FF.titleOf({ toolCallCount: 0, errorCount: 0, thinkingOnly: false, hiddenRenderableCount: 0 }), '1 hidden step');
});

test('a fold of thinking alone is named by how long it thought and has no dot; with another hidden step it is N hidden steps', () => {
  const items = [
    { id: 'u2', kind: 'user', turn: 't2', text: 'And the cap?', at: 1000 },
    thought('k5', 2000, 2400, 't2'),
    { id: 'x3', kind: 'text', turn: 't2', text: 'No cap.', at: 5000 },
    { id: 'u3', kind: 'user', turn: 't3', text: 'Go on.', at: 6000 },
    thought('k6', 7000, undefined, 't3'),
    { id: 'h1', kind: 'aside', turn: 't3', label: 'Hook feedback', text: 'Carry on.', at: 8000 },
    { id: 'x4', kind: 'text', turn: 't3', text: 'Going on.', at: 9000 },
    { id: 'u4', kind: 'user', turn: 't4', text: 'Once more.', at: 10000 },
    { id: 'n1', kind: 'aside', turn: 't4', label: 'Hook feedback', text: 'Again.', at: 11000 },
    { id: 'x5', kind: 'text', turn: 't4', text: 'Again.', at: 12000 },
  ];
  const lines = FF.lines(items, hiddenOf(items));
  assert.deepEqual([...lines.keys()], ['k5', 'k6'], 'a fold holding neither a call nor a thought gets no row, as before');
  const only = lines.get('k5');
  assert.equal(only.thinkingOnly, true);
  const w = FF.words([], only, {});
  assert.deepEqual([w.text, w.live, w.dot, w.state, w.collapse], ['Thought for 2s', '', false, 'done', 'Collapse Thought for 2s']);
  const mixed = lines.get('k6');
  assert.deepEqual([mixed.thinkingOnly, mixed.steps], [false, 2]);
  const m = FF.words([], mixed, {});
  assert.deepEqual([m.text, m.dot], ['2 hidden steps', true]);
});

test('steps with neither a call nor a thought get a row when one of them is something to open, and none for notices alone', () => {
  const at = (n) => n * 1000;
  const turn = (t, rows, n0) => [{ id: `u-${t}`, kind: 'user', turn: t, text: 'Go on.', at: at(n0) }, ...rows, { id: `x-${t}`, kind: 'text', turn: t, text: 'Done.', at: at(n0 + 9) }];
  const ended = { id: 'n-end', kind: 'notice', turn: 't6', level: 'info', system: true, unsolicited: true, text: 'Background command "npm test" completed', at: at(12) };
  const items = [
    ...turn('t5', [{ id: 'p1', kind: 'other', turn: 't5', otherKind: 'ideDiagnostics', title: 'Found 2 new problems', text: 'retry.js:3 unused', state: 'done', at: at(2) }], 1),
    ...turn('t6', [ended,
      { id: 'n-own', kind: 'notice', turn: 't6', level: 'info', text: 'Claude Code started this turn on its own.', at: at(13) },
      { id: 'm-peer', kind: 'user', turn: 't6', text: 'The build is green.', sender: { kind: 'session', title: 'Docs pass' }, origin: 'peer', at: at(14) },
      { id: 'm-rep', kind: 'user', turn: 't6', text: 'Report: three files read.', sender: { kind: 'subagent', title: 'Explore' }, origin: 'subagent-report', at: at(15) },
      { id: 'h-hook', kind: 'aside', turn: 't6', label: 'Hook feedback', text: 'Carry on.', at: at(16) }], 11),
    ...turn('t7', [{ id: 'n-w', kind: 'notice', turn: 't7', level: 'warning', text: 'Rate limit: retrying.', at: at(22) },
      { id: 'd1', kind: 'dialog', turn: 't7', dialogKind: 'mcpForm', title: 'MCP server "notes" asks for a folder', state: 'done', at: at(23) }], 21),
  ];
  const lines = FF.lines(items, hiddenOf(items));
  assert.deepEqual([...lines.keys()], ['p1', 'n-w'], 'a row for the problems an edit brought, and for a notice with an answered form; none for notices alone');
  assert.deepEqual([FF.words([], lines.get('p1'), {}).text, FF.words([], lines.get('p1'), {}).dot], ['1 hidden step', true]);
  assert.equal(FF.words([], lines.get('n-w'), {}).text, '2 hidden steps', 'every step of it counted');
  for (const id of ['n-end', 'n-own', 'm-peer', 'm-rep', 'h-hook']) assert.ok(hiddenOf(items).has(id), `${id} folds away with no row`);
});

test('a background command that ends between two turns leaves no row over your next message', () => {
  const items = [
    { id: 'u1', kind: 'user', turn: 't1', text: 'Start the watcher.', at: 1000 },
    bash('c1', 2000),
    { id: 'x1', kind: 'text', turn: 't1', text: 'Started it.', at: 5000 },
    { id: 'n1', kind: 'notice', turn: 't1', level: 'info', system: true, unsolicited: true, text: 'Background command "watch" completed', at: 8000 },
    { id: 'u2', kind: 'user', turn: 't2', text: 'Anything new?', at: 9000 },
    { id: 'x2', kind: 'text', turn: 't2', text: 'No.', at: 10000 },
  ];
  const lines = FF.lines(items, hiddenOf(items));
  assert.deepEqual([...lines.keys()], ['c1'], 'the notice before your message gets no row of its own');
  assert.ok(!lines.get('c1').rows.includes('n1'), 'nor joins the row before the reply');
});

test('while the turn runs its row says the step it is at; once it settles, what was done, the failures after a dot', () => {
  const live = TURN.slice(0, 13).map((it) => (it.id === 'c4' ? { ...it, state: 'running', doneAt: null } : it));
  const lines = FF.lines(live, hiddenOf(live), { busy: true });
  const b = lines.get('k4');
  assert.equal(b.progress, 'live');
  const calls = (line, items) => items.filter((it) => line.ids.includes(it.id));
  assert.equal(FF.words(calls(b, live), b, { exitCode }).text, 'Running a command\u2026 2 tool calls', 'the call running now');
  const thinking = live.map((it) => (it.id === 'c4' ? { ...it, state: 'done', doneAt: 26000 } : it)).concat(thought('k7', 26500, null));
  const t = FF.lines(thinking, hiddenOf(thinking), { busy: true });
  assert.deepEqual(t.get('k4').rows, ['k4', 'e1', 'c4', 'k7'], 'a thought after the calls joins their fold');
  assert.equal(FF.words(calls(t.get('k4'), thinking), t.get('k4'), { exitCode, thinking: true }).text, 'Thinking\u2026 2 tool calls');
  assert.equal(FF.words(calls(t.get('k4'), thinking), t.get('k4'), { exitCode, thinking: false }).text, '2 tool calls',
    'between two steps, with no reply after it yet, the count, as the panel writes a fold that has not settled');
  const a = lines.get('k1');
  assert.equal(FF.words(calls(a, live), a, { exitCode }).text, 'Read 2 files, ran 3 commands \u00b7 1 failed', 'a fold a reply came after says what it did');
  const done = FF.lines(TURN, hiddenOf(TURN));
  assert.equal(FF.words(calls(done.get('k4'), TURN), done.get('k4'), { exitCode }).text, 'Ran a command, edited a file +2 \u22121', 'settled, what was done');
  const one = FF.lines(live.slice(0, 2), hiddenOf(live.slice(0, 2)), { busy: true }).get('k1');
  assert.equal(FF.words([], one, { thinking: true }).text, 'Thinking\u2026', 'thinking alone, while it thinks');
});

test("a fold whose turn has no call running is provisionally settled once a message of yours comes after it", () => {
  const items = TURN.slice(0, 13);
  const lines = FF.lines(items, hiddenOf(items), { busy: true });
  assert.equal(lines.get('k4').progress, 'live', 'the turn of the last row with one is the one in progress');
  assert.equal(lines.get('k1').progress, 'live', 'every fold of that turn');
  const next = [...items, { id: 'u9', kind: 'user', turn: 't9', text: 'Also log it.', at: 26000 }];
  assert.equal(FF.lines(next, hiddenOf(next), { busy: true }).get('k4').progress, 'settled', 'a turn after it is the one in progress');
  const steer = [...TURN.slice(0, 13), { id: 'u9', kind: 'user', turn: 't1', text: 'Also log it.', at: 26000 }];
  assert.equal(FF.lines(steer, hiddenOf(steer), { busy: true }).get('k4').progress, 'provisionallySettled');
  const running = steer.map((it) => (it.id === 'c4' ? { ...it, state: 'running' } : it));
  assert.equal(FF.lines(running, hiddenOf(running), { busy: true }).get('k4').progress, 'live', 'not while a call of the turn still runs');
});

test('the fold has one time line: from its first step, a span once it has ended, with the figures of its newest step', () => {
  const lines = FF.lines(TURN, hiddenOf(TURN));
  const byId = new Map(TURN.map((it) => [it.id, it]));
  const s = FF.stampOf(lines.get('k1'), (id) => byId.get(id), false);
  assert.deepEqual([s.at, s.end, s.item.id], [2000, 18000, 'r2'], 'from the first thought to the end of the last read');
  const live = FF.stampOf(lines.get('k1'), (id) => byId.get(id), true);
  assert.equal(live.end, null, 'while live, no end: the time and the delay after your message');
  const running = FF.stampOf({ rows: ['k4', 'c4'] }, (id) => (id === 'c4' ? { ...byId.get('c4'), state: 'running' } : byId.get(id)), false);
  assert.equal(running.end, null, 'nor while a step still runs');
  assert.equal(FF.stampOf({ rows: ['q'] }, () => ({ id: 'q', kind: 'tool' }), false), null, 'no time, no line');
});

test("the time line's end takes how long a thought took as the fold's name does, from opts.thoughtMs", () => {
  const items = [
    { id: 'u5', kind: 'user', turn: 't5', text: 'Check the cap.', at: 1000 },
    bash('c5', 2000, { turn: 't5' }),
    { id: 'k8', kind: 'reasoning', turn: 't5', text: 'The notes say three.', at: 5000 },
    { id: 'x6', kind: 'text', turn: 't5', text: 'The cap is three.', at: 13000 },
  ];
  const byId = new Map(items.map((it) => [it.id, it]));
  const thoughtMs = (it) => (it.id === 'k8' ? 7000 : null);
  const fold = FF.lines(items, hiddenOf(items), { thoughtMs }).get('c5');
  assert.equal(fold.thinkingMillis, 7000);
  assert.equal(FF.stampOf(fold, (id) => byId.get(id), false, { thoughtMs }).end, 12000, 'the thought ends 7s after it started');
  assert.equal(FF.stampOf(fold, (id) => byId.get(id), false).end, 5000, 'without it, the durationMs the row has, none here');
});

test('a click on the row records the panel\'s focus_fold_toggled fields', () => {
  const a = FF.lines(TURN, hiddenOf(TURN)).get('k1');
  assert.deepEqual(FF.toggled(a, true, []), { event: 'focus_fold_toggled', expanded: true, tool_call_count: 5, hidden_step_count: 8, error_count: 1 });
  assert.deepEqual(FF.toggled(a, false, [{ id: 's1', state: 'error' }, { id: 's2', state: 'done' }]),
    { event: 'focus_fold_toggled', expanded: false, tool_call_count: 7, hidden_step_count: 10, error_count: 2 }, "a subagent's calls count too");
});

/* rows() over the turn's log with the folds' words and one time line each. */
function stand(open = new Set()) {
  const doc = fakeDocument();
  doc.createElement = (tag) => fakeEl(tag);
  const log = fakeEl('div');
  doc.body.append(log);
  const rows = {};
  for (const it of TURN) { rows[it.id] = { el: fakeEl('div'), item: it }; rows[it.id].el.className = `row-${it.id}`; log.append(rows[it.id].el); }
  const lines = FF.lines(TURN, hiddenOf(TURN));
  const stamps = [];
  const r = FV.rows({ doc, entry: (id) => rows[id] || null, isOpen: (key) => open.has(key), toggle() {}, post() {}, exitCode,
    wordsOf: (key, calls, o) => FF.words(calls, lines.get(key), o),
    stamp: (key, box) => { stamps.push(key); box.textContent = `stamp of ${key}`; } });
  r.place(lines);
  return { log, stamps };
}

test("each fold is one row, with its one time line first, its words, and no row of its own for a thought", () => {
  const s = stand();
  const folds = s.log.children.filter((c) => c.className.startsWith('focus-line'));
  assert.equal(folds.length, 2, 'two rows for the turn of fifteen steps');
  assert.deepEqual(folds.map((f) => f.children[0].className), ['meta focus-stamp', 'meta focus-stamp'], 'the time line first in the row');
  assert.deepEqual(folds.map((f) => f.children.filter((c) => /\bmeta\b/.test(c.className)).length), [1, 1], 'once per row');
  assert.deepEqual(folds.map((f) => f.children[1].textContent), ['Read\u00a02\u00a0files, ran\u00a03\u00a0commands\u00a0· 1 failed', 'Ran\u00a0a\u00a0command, edited\u00a0a\u00a0file\u00a0+2\u00a0\u22121']);
  assert.deepEqual([...new Set(s.stamps)], ['k1', 'k4']);
  assert.ok(!folds.some((f) => /\bno-dot\b/.test(f.className)), 'a fold with calls has its dot');
});

test('without the hooks rows() draws as before: no time line in the row', () => {
  const doc = fakeDocument();
  doc.createElement = (tag) => fakeEl(tag);
  const log = fakeEl('div');
  doc.body.append(log);
  const rows = {};
  for (const it of TURN) { rows[it.id] = { el: fakeEl('div'), item: it }; log.append(rows[it.id].el); }
  const hidden = P.focusHidden(TURN);
  FV.rows({ doc, entry: (id) => rows[id] || null, isOpen: () => false, toggle() {}, post() {}, exitCode }).place(P.focusLines(TURN, hidden));
  const folds = log.children.filter((c) => c.className.startsWith('focus-line'));
  assert.equal(folds.length, 4, 'a row for each run of calls between two thoughts kept in view');
  assert.ok(folds.every((f) => !f.children.some((c) => /\bmeta\b/.test(c.className))));
});

/* ---- how a page takes the folds in (media/chat.js, chat/src/ui/page-files.js, chat/src/ui/chat-panel.js) ---- */
const fs = require('fs');
const path = require('path');
const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const SHEET = fs.readFileSync(path.join(MEDIA, 'focus-folds.css'), 'utf8');
const HOST = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'chat-panel.js'), 'utf8');
const FILES = require('../../src/ui/page-files.js');

test('the page loads the folds after focus-view.js and before chat.js, their sheet after chat.css', () => {
  const list = JSON.stringify(FILES);
  const at = (name) => list.indexOf(`"${name}"`);
  assert.ok(at('focus-folds.js') > at('focus-view.js') && at('focus-folds.js') < at('chat.js'), 'focus-folds.js between them');
  assert.ok(at('focus-folds.css') > at('chat.css'), 'focus-folds.css after chat.css');
});

test("chat.js takes the folds in on the pages FOLD_PAGES names, and on the others keeps its runs of calls", () => {
  assert.match(PAGE, /const FOLD_PAGES = new Set\(\[[^\]]*\]\);\n\s*const FF = FOLD_PAGES\.has\(AGENT\) && window\.FocusFolds \? window\.FocusFolds : null;/);
  assert.match(PAGE, /const out = focusing \? \(FF \? FF\.folded\(items, P\.focusHidden\(items\)\) : P\.focusHidden\(items\)\) : null;/, 'every thought folds away there');
  assert.match(PAGE, /FF \? FF\.lines\(items, out, \{ busy: !!head && head\.status !== 'idle', thoughtMs: foldThoughtMs \}\) : P\.focusLines\(items, out\)/, 'one fold for every step between two kept rows');
  assert.match(PAGE, /\(e\.item\.kind === 'reasoning' && \(\(!!FF && e\.item\.narration !== true\) \|\| !P\.thoughtSaid\(e\.item\)\)\)/, 'a thought but a narration is hidden from its first drawing there');
  assert.match(PAGE, /wordsOf: FF \? \(key, calls, o\) => \{ const line = focusLinesNow\.get\(key\); return line \? FF\.words\(calls, line, o\) : null; \} : null,/);
  assert.match(PAGE, /stamp: FF \? \(key, box\) => paintFoldStamp\(box, focusLinesNow\.get\(key\)\) : null,/, 'one time line in each fold row');
  assert.match(PAGE, /function paintFoldStamp\(box, line\) \{[\s\S]*?stampIn\(time, \{ at: s\.at, turn: line\.turn \}, s\.end != null \? `\$\{stamp\(s\.at\)\}→\$\{clock\(s\.end\)\}` : ''\);[\s\S]*?if \(figs\.dataset\.key !== key\) \{ figs\.dataset\.key = key; P\.figuresInto\(figs, \{ text, durationMs: 0 \}, partsOff\(\)\); \}/,
    'the time and the delay while it runs, a span once it has ended, the figures written again only once they change');
  assert.match(PAGE, /if \(FF\) foldToggled\(key\);/);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'focusFoldToggled', \.\.\.FF\.toggled\(line, focusOpen\.has\(key\), focusSubOf\(key\) \|\| \[\]\) \}\)/, 'a click records the fold\'s counts');
  assert.match(PAGE, /FF\.stampOf\(line, \(id\) => \{ const e = nodes\.get\(id\); return e && e\.item; \}, line\.progress === 'live', \{ thoughtMs: foldThoughtMs \}\)/,
    'the time line measures a thought as the fold\'s name does');
  assert.match(HOST, /case 'focusFoldToggled': \{[\s\S]*?this\.logLine\(`focus_fold_toggled\$\{id \? ` of \$\{id\}` : ''\}: expanded=\$\{msg\.expanded === true\} tool_call_count=\$\{n\(msg\.tool_call_count\)\} hidden_step_count=\$\{n\(msg\.hidden_step_count\)\} error_count=\$\{n\(msg\.error_count\)\}`\);/,
    'the host writes it to its log');
});

test("a fold row's time line is a line of its own over its words, and a fold of thinking alone has no dot", () => {
  const text = SHEET.replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (sel) => { const at = text.indexOf(`${sel} {`); assert.ok(at >= 0, sel); return text.slice(at, text.indexOf('}', at)); };
  const line = rule('body .focus-line.tl.stamped > .meta.focus-stamp');
  for (const d of ['display: block;', 'flex: 0 0 100%;', 'height: 20px;', 'margin: 0 0 3px;', 'line-height: 20px;', 'font-size: var(--at-stamp-size);',
    'color: var(--at-ink-read);', 'opacity: var(--at-stamp-opacity);', 'white-space: nowrap;', 'text-overflow: ellipsis;']) assert.ok(line.includes(d), d);
  assert.match(rule('.focus-line.stamped'), /flex-wrap: wrap;/, 'the words go on under it');
  assert.match(rule('body .focus-line.tl.no-dot::before'), /visibility: hidden;/, 'the words keep their place');
});
