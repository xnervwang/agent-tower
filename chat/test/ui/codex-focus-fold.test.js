// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Focus view on a Codex page folds a turn's work as Codex's panel groups it: the steps between two replies (commands,
 * reads, searches, file changes, web searches, and the thoughts among them, which Codex's panel shows inside its row) are
 * one line, folded, its words Codex's ("Edited 2 files, read 5 files, ran 3 commands"); a click shows each step; and the
 * time line (time, duration, context, model) shows once for the turn, over its last reply, the buttons under it
 * (media/codex-timeline.js focusFold, focusWords; chat.js renderSide, markLines; media/focus-view.js rows()).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const P = require('../../media/chat.js');
const FV = require('../../media/focus-view.js');
const CT = require('../../media/codex-timeline.js');
const { fakeEl, fakeDocument, el, icon } = require('./codex-fake-page');
/* The log's rows as the page walks them (media/chat.js LB). */
const { logRows } = require('./log-rows');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');

const T = 1700000000000;
let n = 0;
const at = () => T + (n += 1000);
const think = (text) => ({ type: 'reasoning', delta: text, at: at() });
const call = (id, name, input) => [{ type: 'toolCall', id, name, input, at: at() }, { type: 'toolResult', id, content: 'ok', isError: false, at: at() }];
const read = (id, file) => call(id, 'shell', { command: `sed -n 1,80p ${file}`, commandActions: [{ type: 'read', command: `sed -n 1,80p ${file}`, name: path.basename(file), path: file }] });
const search = (id, q) => call(id, 'shell', { command: `rg ${q} src`, commandActions: [{ type: 'search', command: `rg ${q} src`, query: q, path: 'src' }] });
const run = (id, cmd) => call(id, 'shell', { command: cmd, commandActions: [{ type: 'unknown', command: cmd }] });
const patch = (id, file) => call(id, 'apply_patch', { patchText: `*** Begin Patch\n*** Update File: ${file}\n@@\n-a\n+b\n*** End Patch`, path: file });
const web = (id, q) => call(id, 'websearch', { query: q });

/* A Codex turn of some twenty-five steps: a narration, twelve steps, a reply, then thirteen steps (thoughts, reads,
   searches, commands, file changes and a web search mixed), then the turn's last reply. */
function turn() {
  n = 0;
  const events = [
    { type: 'userMessage', text: 'Fix the refund importer.', at: at() },
    { type: 'turnStart', turnId: 't1', at: at() },
    { type: 'text', delta: 'I will look at the importers first.', phase: 'commentary', at: at() },
    think('**Finding the importers**\n\nThe importers live under src/import.'),
    ...read('r1', 'src/import/csv.js'), ...read('r2', 'src/import/json.js'), ...search('s1', 'refund'),
    think('**Reading the refund path**'),
    ...read('r3', 'src/refunds.js'), ...run('c1', 'npm test -- refunds'),
    think('**Checking the failing case**'),
    ...read('r1b', 'src/import/csv.js'), ...run('c2', 'node scripts/check.js'),
    think('**Planning the fix**'), ...search('s2', 'parseAmount'),
    { type: 'text', delta: 'The CSV importer drops the sign of a refund. I will fix it there.', at: at() },
    think('**Editing the parser**'),
    ...patch('p1', 'src/import/csv.js'), ...run('c3', 'npm test -- refunds'),
    think('**Fixing the second file**'),
    ...patch('p2', 'src/refunds.js'), ...patch('p1b', 'src/import/csv.js'),
    think('**Looking up the format**'), ...web('w1', 'RFC 4180 negative numbers'),
    ...read('r4', 'docs/format.md'), ...run('c4', 'npm test'),
    think('**Running everything**'), ...run('c5', 'npm run lint'), ...read('r5', 'CHANGELOG.md'),
    { type: 'text', delta: 'The refunds keep their sign now, and the tests and the linter pass.', phase: 'final_answer', at: at() },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: at() },
  ];
  const s = vm.reduceAll(events, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), T + 120000);
  return vm.toView(s).items;
}
/* The ids Focus view hides on a Codex page, as chat.js renderSide works them out. */
function hiddenOf(items) {
  const out = P.focusHidden(items);
  if (typeof CT.focusFold === 'function') CT.focusFold(items, out);
  return out;
}
const textAt = (items, re) => items.find((it) => it.kind === 'text' && re.test(it.text)).id;

test('the steps between two replies are one line, and the thoughts among them fold with them', () => {
  const items = turn();
  const steps = items.filter((it) => it.kind === 'tool' || it.kind === 'reasoning');
  assert.ok(steps.length >= 24, `a turn of some twenty-five steps (${steps.length})`);
  const hidden = hiddenOf(items);
  for (const it of steps) assert.ok(hidden.has(it.id), `step ${it.id} (${it.kind}) is folded`);
  const lines = P.focusLines(items, hidden);
  const order = items.map((it) => it.id);
  const mid = order.indexOf(textAt(items, /drops the sign/));
  const last = order.indexOf(textAt(items, /keep their sign/));
  const between = [...lines.values()].filter((l) => order.indexOf(l.before) > mid && order.indexOf(l.last) < last);
  assert.equal(between.length, 1, 'the thirteen steps between the two replies are one line, as Codex\'s panel has one row there');
  assert.equal(lines.size, 2, 'and the turn has a line before its first reply and one between the two');
  const [first, second] = [...lines.values()];
  assert.equal(second.ids.length, 9, 'the line between the replies holds the nine calls between them');
  assert.ok(second.rows.filter((id) => items.find((it) => it.id === id).kind === 'reasoning').length >= 4, 'and their thoughts');
  const narration = items.find((it) => it.phase === 'commentary').id;
  assert.ok(!hidden.has(narration) && !first.rows.includes(narration), 'the narration stays in view, as Codex\'s panel keeps each of its messages');
});

test("a line's words are Codex's: what was done, in Codex's order, files counted once", () => {
  const items = turn();
  const lines = [...P.focusLines(items, hiddenOf(items)).values()];
  const words = (line) => {
    const calls = line.ids.map((id) => items.find((it) => it.id === id));
    const w = typeof CT.focusWords === 'function' ? CT.focusWords(line.before, calls, {}) : null;
    return (w || FV.lineWords(calls)).text;
  };
  assert.equal(words(lines[0]), 'Read 3 files, searched files 2 times, ran 2 commands', 'the file read twice counted once');
  assert.equal(words(lines[1]), 'Edited 2 files, read 2 files, ran 3 commands, searched the web');
});

test("while a step runs the line says what it does, and while the model thinks, Working, with no count after it", () => {
  assert.equal(typeof CT.focusWords, 'function');
  const done = { id: 'a', name: 'shell', state: 'done', at: 1, actions: [{ type: 'unknown' }] };
  const reading = { id: 'b', name: 'shell', state: 'running', at: 2, actions: [{ type: 'read', path: 'src/refunds.js', name: 'refunds.js' }] };
  const cmd = { id: 'c', name: 'shell', state: 'running', at: 3 };
  assert.equal(CT.focusWords('', [done, reading]).text, 'Reading refunds.js');
  assert.equal(CT.focusWords('', [done, cmd]).text, 'Running 2 commands');
  assert.equal(CT.focusWords('', [cmd]).text, 'Running command');
  assert.equal(CT.focusWords('', [done, { id: 'p', name: 'apply_patch', state: 'running', at: 4 }]).text, 'Editing files');
  assert.equal(CT.focusWords('', [done, { id: 'w', name: 'websearch', state: 'running', at: 4 }]).text, 'Searching the web');
  assert.equal(CT.focusWords('', [done], { thinking: true }).text, 'Working');
  assert.equal(CT.focusWords('', [done, { ...done, id: 'a2' }]).text, 'Ran 2 commands');
  assert.equal(CT.focusWords('', [{ id: 't', name: 'todowrite', state: 'done' }]).text, 'Worked', 'a run Codex\'s panel names nothing of says Worked');
  assert.equal(CT.focusWords('', [{ ...cmd, permissionItem: 'q1' }]), null, 'a step waiting for your answer keeps the page\'s own words');
  const w = CT.focusWords('', [done, { ...done, id: 'e', state: 'error' }]);
  assert.deepEqual([w.text, w.states, w.state], ['Ran 2 commands', [], 'error'], 'no count of failures follows');
});

test("while the model thinks between calls the line says its last thought's title, as Codex's panel does", () => {
  const items = turn();
  const lines = [...P.focusLines(items, hiddenOf(items)).entries()];
  const [key, line] = lines[1];
  const calls = line.ids.map((id) => items.find((it) => it.id === id));
  assert.equal(CT.focusWords(key, calls, { thinking: true }).text, 'Running everything', 'the bold line of the run\'s last thought');
  assert.equal(CT.focusWords(lines[0][0], lines[0][1].ids.map((id) => items.find((it) => it.id === id)), { thinking: true }).text, 'Planning the fix');
  const plain = [{ id: 'u', kind: 'user', turn: 't' }, { id: 'a', kind: 'tool', turn: 't', name: 'shell', state: 'done' },
    { id: 'k', kind: 'reasoning', turn: 't', text: 'No title in these words.' }];
  CT.focusFold(plain, P.focusHidden(plain));
  assert.equal(CT.focusWords('a', [plain[1]], { thinking: true }).text, 'Working', 'Working when the thought has no title');
});

test("a run of one step is that step's own words, as Codex's panel draws a row left with one step", () => {
  const input = (command, actions) => JSON.stringify({ command: `/bin/bash -lc '${command}'`, commandActions: actions });
  assert.equal(CT.focusWords('', [{ id: 'c', name: 'shell', state: 'done', input: input('npm test', [{ type: 'unknown', command: 'npm test' }]), actions: [{ type: 'unknown' }] }]).text, 'Ran npm test');
  assert.equal(CT.focusWords('', [{ id: 'r', name: 'shell', state: 'done', actions: [{ type: 'read', path: 'src/refunds.js', name: 'refunds.js' }] }]).text, 'Read src/refunds.js');
  assert.equal(CT.focusWords('', [{ id: 's', name: 'shell', state: 'done', actions: [{ type: 'search', query: 'total', path: 'src' }] }]).text, 'Searched for total in src');
  assert.equal(CT.focusWords('', [{ id: 'l', name: 'shell', state: 'done', actions: [{ type: 'listFiles' }] }]).text, 'Listed files');
  assert.equal(CT.focusWords('', [{ id: 'p', name: 'apply_patch', state: 'done', change: { path: 'src/import/csv.js' } }]).text, 'Edited csv.js');
  assert.equal(CT.focusWords('', [{ id: 'w', name: 'websearch', state: 'done', input: '{"query":"RFC 4180"}' }]).text, 'Searched the web for RFC 4180');
  assert.equal(CT.focusWords('', [{ id: 'x', name: 'shell', state: 'error', actions: [{ type: 'unknown' }] }]).text, 'Ran a command', 'one that failed keeps the count');
});

test("a one-step run's command says how long it ran as Codex's panel writes it, and one left in the background that it started there", () => {
  const input = JSON.stringify({ command: "/bin/bash -lc 'npm test'", commandActions: [{ type: 'unknown', command: 'npm test' }] });
  const ran = (ms, more = {}) => CT.focusWords('', [{ id: 'c', name: 'shell', state: 'done', input, actions: [{ type: 'unknown' }], display: { durationMs: ms }, ...more }]).text;
  assert.equal(ran(3400), 'Ran npm test in 3s');
  assert.equal(ran(75000), 'Ran npm test in 1m 15s');
  assert.equal(ran(120000), 'Ran npm test in 2m 0s');
  assert.equal(ran(3 * 3600000 + 5000), 'Ran npm test in 3h 0m 5s');
  assert.equal(ran(400), 'Ran npm test', 'under a second, no time');
  assert.equal(ran(null, { at: 1000, doneAt: 9000 }), 'Ran npm test in 8s', 'from its start and end when Codex gives no duration');
  const bg = { id: 'w', name: 'shell', state: 'running', at: 5, input: JSON.stringify({ command: 'npm run watch' }), actions: [{ type: 'unknown' }] };
  const w = CT.focusWords('', [bg], { goOn: new Set(['w']) });
  assert.deepEqual([w.text, w.live, w.goesOn], ['Started background terminal with npm run watch', '', true]);
  assert.equal(CT.focusWords('', [{ ...bg, input: '{}' }], { goOn: new Set(['w']) }).text, 'Started background terminal');
  assert.equal(CT.focusWords('', [bg]).text, 'Running command', 'while it runs in the turn, what it does');
});

/* The log as the page draws it in Focus view, with rows() given the page's own words, and `open` the runs shown. */
function stand(items, open) {
  const doc = fakeDocument();
  doc.createElement = (tag) => fakeEl(tag);
  const log = fakeEl('div');
  doc.body.append(log);
  const rows = {};
  for (const it of items) { rows[it.id] = { el: fakeEl('div'), item: it }; rows[it.id].el.className = `row-${it.id}`; log.append(rows[it.id].el); }
  const lines = FV.rows({ doc, entry: (id) => rows[id] || null, isOpen: (key) => open.has(key), toggle() {}, post() {}, wordsOf: CT.focusWords });
  return { log, lines };
}

test('drawn, the line between the replies says Codex\'s words, folded, and opened its Collapse row comes after its last step', () => {
  const items = turn();
  const map = P.focusLines(items, hiddenOf(items));
  const keys = [...map.keys()];
  const s = stand(items, new Set());
  s.lines.place(map);
  const drawn = s.log.children.filter((c) => /^focus-line/.test(c.className));
  assert.deepEqual(drawn.map((c) => c.textContent), ['Read\u00a03\u00a0files, searched\u00a0files\u00a02\u00a0times, ran\u00a02\u00a0commands', 'Edited\u00a02\u00a0files, read\u00a02\u00a0files, ran\u00a03\u00a0commands, searched\u00a0the\u00a0web']);
  assert.deepEqual(drawn.map((c) => c.getAttribute('aria-expanded')), ['false', 'false'], 'folded, as Codex\'s panel folds its rows');
  const o = stand(items, new Set([keys[1]]));
  o.lines.place(map);
  const order = o.log.children.map((c) => c.className.split(' ')[0]);
  const lastStep = `row-${map.get(keys[1]).last}`;
  assert.equal(order[order.indexOf(lastStep) + 1], 'focus-end', 'the Collapse row follows the last of its steps');
  assert.ok(map.get(keys[1]).rows.every((id) => order.indexOf(`row-${id}`) > order.indexOf('focus-line', order.indexOf('row-' + textAt(items, /drops the sign/)))), 'every step of it is under its line');
});

test('the page folds a Codex turn so and words its lines so', () => {
  assert.match(PAGE, /if \(out && LOOK === 'codex' && window\.CodexTimeline\) window\.CodexTimeline\.focusFold\(items, out\);\n\s*focusOut = out;/);
  assert.match(PAGE, /const CX_WORDS = LOOK === 'codex' && window\.CodexTimeline \? window\.CodexTimeline\.focusWords : null;/);
  assert.match(PAGE, /wordsOf: FF \? [^\n]* : CX_WORDS,/, 'a Codex page gives its lines Codex\'s words (media/focus-view.js rows() wordsOf)');
  const pages = PAGE.match(/const FOLD_PAGES = new Set\(\[[^\]]*\]\);/);
  assert.ok(pages, 'chat.js names the pages that take the folds in');
  assert.doesNotMatch(pages[0], /Codex/, 'not the Claude Code panel\'s folds (media/focus-folds.js), whose thought-only folds and stamped rows Codex\'s panel does not have');
});

test('a thought with no call by it folds away with no line, as Codex\'s panel draws no thought', () => {
  const items = [
    { id: 'u', kind: 'user', turn: 't' },
    { id: 'k', kind: 'reasoning', turn: 't', text: '**Thinking it over**' },
    { id: 'x', kind: 'text', turn: 't', text: 'Done.' },
  ];
  const hidden = hiddenOf(items);
  assert.ok(hidden.has('k'));
  assert.equal(P.focusLines(items, hidden).size, 0);
});

test("a narration between steps stays in view and parts them, as Codex's panel keeps each of its messages on a row of its own", () => {
  const items = [
    { id: 'u', kind: 'user', turn: 't', text: 'Go.' },
    { id: 'a', kind: 'tool', turn: 't', name: 'shell', state: 'done' },
    { id: 'k', kind: 'reasoning', turn: 't', text: '**Reading on**' },
    { id: 'c', kind: 'text', turn: 't', phase: 'commentary', text: 'Now the second file.' },
    { id: 'b', kind: 'tool', turn: 't', name: 'shell', state: 'done' },
    { id: 'x', kind: 'text', turn: 't', phase: 'final_answer', text: 'Done.' },
  ];
  const hidden = hiddenOf(items);
  assert.ok(!hidden.has('c') && hidden.has('k'));
  assert.deepEqual([...P.focusLines(items, hidden).keys()], ['a', 'b'], 'one line before the narration and one after it');
  const only = [{ id: 'u', kind: 'user', turn: 't' }, { id: 'a', kind: 'tool', turn: 't', name: 'shell', state: 'done' }, { id: 'c', kind: 'text', turn: 't', phase: 'commentary', text: 'All done.' }];
  assert.ok(!hiddenOf(only).has('c'), 'and the narration a turn ends with');
});

test("a turn's change card, which comes after the turn's first file change, does not part the steps around it into two lines", () => {
  n = 0;
  const diff = 'diff --git a/src/import/csv.js b/src/import/csv.js\n--- a/src/import/csv.js\n+++ b/src/import/csv.js\n@@ -1 +1 @@\n-a\n+b\n';
  const files = [{ path: 'src/import/csv.js', kind: 'update', added: 1, removed: 1 }, { path: 'src/refunds.js', kind: 'update', added: 1, removed: 1 }];
  const events = [
    { type: 'userMessage', text: 'Fix the refund importer.', at: at() },
    { type: 'turnStart', turnId: 't1', at: at() },
    ...read('r1', 'src/import/csv.js'), ...run('c1', 'npm test -- refunds'),
    { type: 'text', delta: 'The CSV importer drops the sign of a refund.', phase: 'commentary', at: at() },
    think('**Editing the parser**'),
    ...patch('p1', 'src/import/csv.js'),
    /* Where a read-back turn has its card, as Codex sends it live: after the turn's first file change. */
    { type: 'other', kind: 'turn/diff/updated', id: 'diff:t1', status: 'done', title: 'Changed 2 files (+2 -2)', text: diff, detail: { files }, at: at() },
    ...patch('p2', 'src/refunds.js'), ...run('c2', 'npm test'),
    { type: 'text', delta: 'The refunds keep their sign now, and the tests pass.', phase: 'final_answer', at: at() },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: at() },
  ];
  const items = vm.toView(vm.reduceAll(events, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), T + 120000)).items;
  const card = items.find((it) => it.kind === 'other' && it.otherKind === 'turn/diff/updated');
  assert.ok(card && card.files.length === 2, 'the turn has its change card');
  const hidden = hiddenOf(items);
  assert.ok(!hidden.has(card.id), 'which Focus view keeps');
  const lines = [...P.focusLines(items, hidden).entries()];
  assert.equal(lines.length, 2, 'one line before the narration and one after it, as Codex\'s panel has one row on either side');
  const [key, line] = lines[1];
  assert.ok(!line.rows.includes(card.id), 'the card is no row of the line');
  assert.equal(CT.focusWords(key, line.ids.map((id) => items.find((it) => it.id === id))).text, 'Edited 2 files, ran a command');
});

/* chat.js markLines on its own, on a Codex page whose log holds `rows`. */
function marker(rows) {
  const from = PAGE.indexOf('  function markLines() {');
  const body = PAGE.slice(from, PAGE.indexOf('\n  }\n', from) + 4);
  const log = el('main', '');
  log.root = true;
  log.append(...rows);
  Object.defineProperty(log, 'firstElementChild', { get: () => log.children[0] || null });
  for (const r of rows) {
    r.hasAttribute = (k) => Object.prototype.hasOwnProperty.call(r.attrs, k);
    r.toggleAttribute = (k, on) => { if (on) r.attrs[k] = ''; else delete r.attrs[k]; return !!on; };
  }
  return new Function('document', 'log', 'earlierEl', 'statusEl', 'queuedEl', 'AGENT', 'P', 'cardRows', 'remarkRows', 'LB',
    `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${body}\nreturn markLines;`)({ body: el('body', 'cx-tl') }, log, null, null, null, 'Codex', P, new WeakMap(), () => new Set(), logRows(log));
}

test("a reply's time line goes over its words on a Codex page, its buttons under them", () => {
  assert.match(PAGE, /\n {8}entry\.el\.append\(meta, entry\.body\);\n {8}break;/, 'a Codex reply is made with its time line first, as on every page');
  assert.doesNotMatch(PAGE, /META_OVER/, 'no condition says which pages');
  const reply = el('div', 'msg reply tl');
  reply.append(el('div', 'md', 'Done.'), el('div', 'meta'), el('div', 'reply-acts'));
  /* The stand-in's querySelector knows simple selectors alone; markLines asks for a child (':scope > .md'). */
  const find = reply.querySelector.bind(reply);
  reply.querySelector = (sel) => { const m = /^:scope > \.([\w-]+)$/.exec(sel); return m ? reply.children.find((c) => c.classList.contains(m[1])) || null : find(sel); };
  marker([el('div', 'msg user'), reply])();
  assert.deepEqual(reply.children.map((c) => c.className), ['meta', 'md', 'reply-acts'], 'and the lines drawn down the log keep it there');
  marker([el('div', 'msg user'), reply])();
  assert.deepEqual(reply.children.map((c) => c.className), ['meta', 'md', 'reply-acts'], 'each time they are drawn');
});

test("a Codex reply's time line stays over the heading only a screen reader reads, and that heading right before its words, however often either is put back", () => {
  /* The stand-in's elements, with the parentElement codex-messages.js reads. */
  const pel = (...a) => Object.defineProperty(el(...a), 'parentElement', { get() { return this.parent; } });
  const CM = require('../../media/codex-messages.js').create({ el: pel, icon });
  const reply = pel('div', 'msg reply tl');
  const words = pel('div', 'md', 'Line 1 of the answer.');
  /* Words with no links and no review comments: the stand-in knows no attribute selectors. */
  words.querySelectorAll = () => [];
  reply.append(pel('div', 'meta'), words, pel('div', 'reply-acts'));
  const find = reply.querySelector.bind(reply);
  reply.querySelector = (sel) => { const m = /^:scope > \.([\w-]+)$/.exec(sel); return m ? reply.children.find((c) => c.classList.contains(m[1])) || null : find(sel); };
  const order = () => reply.children.map((c) => c.className);
  const want = ['meta', 'cx-role-heading', 'md', 'reply-acts'];
  CM.fileLinks(words);
  assert.deepEqual(order(), want, 'the heading goes in right before the words');
  marker([el('div', 'msg user'), reply])();
  assert.deepEqual(order(), want, 'the lines drawn down the log leave both where they are');
  CM.fileLinks(words);
  marker([el('div', 'msg user'), reply])();
  assert.deepEqual(order(), want, 'and so each time the reply and the lines are drawn again');
});

test('in Focus view a Codex turn keeps one time line, its last reply\'s; the steps and the replies before it show none', () => {
  const at = CSS.indexOf('body.focus-view[data-look="codex"] #log :is(.tool.tl, .msg.reply.tl:not(.last-reply):not(:has(> .reply-acts))) > .meta,');
  assert.ok(at >= 0, 'the steps\' and the earlier replies\' time lines');
  const rule = CSS.slice(at, CSS.indexOf('}', at));
  assert.match(rule, /details\.reasoning > summary > :is\(\.time, \.elapsed, \.call-figures\) \{\n\s*display: none;/, 'and the thoughts\' times and models');
  assert.match(CSS, /body\[data-look="codex"\] \.msg\.reply\.tl:not\(\.remark\) > \.meta \{\n\s*height: 20px;\n\s*margin: 0 0 3px;\n\s*line-height: 20px;/, 'the time line keeps its gap to the words, under it now, one line high');
  assert.doesNotMatch(CSS, /padding-left: var\(--meta-start\)/, 'no room for the buttons before the time line, which no longer shares their row');
});
