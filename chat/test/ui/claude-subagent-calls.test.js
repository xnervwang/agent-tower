// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for how a Claude Code page counts and lays out the calls of a turn's subagents, as the Claude Code panel's new
 * look does:
 *
 *   - Focus view's folded row of a run counts the calls of the subagents the run's calls started with the run's own,
 *     their failures too, and names the call that runs last of them all; what the run did is the run's own calls' alone
 *     (media/chat.js focusSubCalls, focusLines `until`; media/focus-view.js lineWords `opts.sub`, rows `subCalls`).
 *     A Codex or an OpenCode page counts as before.
 *   - the steps of the subagents of one model reply are drawn together under the reply's last Agent call's row, in
 *     the order they came, and none under the others (src/ui/view-model.js childStep `n`; media/claude-agent-steps.js
 *     merged, paintAll; media/chat.js paintAgentSteps).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const FV = require('../../media/focus-view.js');
const AS = require('../../media/claude-agent-steps.js');
const vm = require('../../src/ui/view-model');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

/* A run of a command and two Agent calls, the first subagent with a Read that ended and a Bash that runs, the second
   with a Bash that failed, a ToolSearch call and a Read read back from a transcript. */
const step = (id, name, state, at, more = {}) => ({ kind: 'tool', id, name, summary: '', state, result: '', at, n: at, ...more });
const RUN = [
  { id: 'u1', kind: 'user', turn: 't1', text: 'Look the project over.', at: 1 },
  { id: 'b1', kind: 'tool', turn: 't1', name: 'Bash', state: 'running', at: 2 },
  { id: 'a1', kind: 'tool', turn: 't1', name: 'Agent', state: 'running', at: 2,
    child: { childId: 'a1', status: 'running', entries: [{ kind: 'text', text: 'Reading.', at: 3, n: 3 }, step('s1', 'Read', 'done', 4), step('s2', 'Bash', 'running', 6)], dropped: 0 } },
  { id: 'a2', kind: 'tool', turn: 't1', name: 'Agent', state: 'running', at: 2,
    child: { childId: 'a2', status: 'running', entries: [step('s3', 'Bash', 'error', 5), step('s4', 'ToolSearch', 'done', 5), step('s5', 'Read', 'done', 5, { replayed: true })], dropped: 0 } },
];

test('a run\'s subagent calls: the steps that are calls and came live, but ToolSearch and those after the run\'s end', () => {
  const sub = P.focusSubCalls(RUN.slice(1), undefined);
  assert.deepEqual(sub.map((c) => [c.id, c.name, c.state, c.outcome]), [['s1', 'Read', 'done', ''], ['s2', 'Bash', 'running', ''], ['s3', 'Bash', 'error', '']]);
  assert.deepEqual(P.focusSubCalls(RUN.slice(1), 5).map((c) => c.id), ['s1', 's3'], 'none that came after the row that ends the run');
  const ended = [{ ...RUN[2], child: { ...RUN[2].child, status: 'stopped' } }];
  assert.deepEqual(P.focusSubCalls(ended).filter((c) => c.id === 's2').map((c) => [c.state, c.outcome]), [['error', 'interrupted']],
    'a step that still runs once its subagent has ended is a call stopped');
  const said = [{ ...RUN[2], child: { ...RUN[2].child, entries: [step('s6', 'Bash', 'error', 7, { end: 'Declined' }), step('s7', 'Bash', 'error', 8, { end: 'Interrupted' })] } }];
  assert.deepEqual(P.focusSubCalls(said).map((c) => c.outcome), ['declined', 'interrupted']);
  assert.deepEqual(P.focusSubCalls([{ id: 'b', kind: 'tool', name: 'Bash', state: 'done' }]), [], 'none for a call that started no subagent');
});

test('the run\'s line ends where the next row of its turn comes', () => {
  const items = [...RUN, { id: 'x1', kind: 'text', turn: 't1', text: 'Done.', at: 9 }];
  const lines = P.focusLines(items, P.focusHidden(items));
  assert.deepEqual([...lines.values()].map((l) => [l.before, l.calls, l.until]), [['b1', 3, 9]]);
  const open = P.focusLines(RUN, P.focusHidden(RUN));
  assert.equal([...open.values()][0].until, undefined, 'none while the turn has no row after the run');
});

test('the folded row counts the subagents\' calls with the run\'s own, their failures too, and names the one running last', () => {
  const own = RUN.slice(1);
  const sub = P.focusSubCalls(own);
  const w = FV.lineWords(own, { sub });
  assert.equal(w.count, '6 tool calls', 'three of the run\'s own and three of its subagents\'');
  assert.equal(w.live, 'Running a command…', 'the call that runs last is the subagent\'s command');
  assert.equal(w.rest, '6 tool calls · 1 failed', 'the subagent\'s command that failed is counted');
  assert.equal(FV.lineWords(own, {}).rest, '3 tool calls', 'without them, the run\'s own calls only, as on a Codex or an OpenCode page');
  const done = own.map((it) => ({ ...it, state: 'done' }));
  const after = FV.lineWords(done, { sub: P.focusSubCalls(done.map((it) => (it.child ? { ...it, child: { ...it.child, status: 'done' } } : it))) });
  assert.deepEqual(after.words, ['Ran a command', 'ran 2 agents'], 'what the run did is its own calls\' alone');
  assert.deepEqual(after.states, [[1, 'failed'], [1, 'stopped']],
    'the subagent\'s command that failed, and the one left running once its subagent ended, are on the row');
  assert.equal(after.text, 'Ran a command, ran 2 agents · 1 failed · 1 stopped');
});

test('rows() gives a run\'s line the calls subCalls(key) names as they are now', () => {
  const made = [];
  const node = (tag) => {
    const n = { tagName: tag, className: '', textContent: '', hidden: false, kids: [], attrs: {}, classList: { toggle() {}, contains: () => false },
      setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; }, getAttribute(k) { return this.attrs[k]; }, addEventListener() {},
      append(...xs) { this.kids.push(...xs); }, remove() {}, before() {}, after() {}, contains: () => false, nextElementSibling: null, previousElementSibling: null, parentNode: {} };
    made.push(n);
    return n;
  };
  const doc = { createElement: node, createTextNode: (t) => ({ text: t }), activeElement: null, hasFocus: () => false };
  const own = RUN.slice(1);
  const entries = new Map(own.map((it) => [it.id, { el: node('div'), item: it }]));
  let sub = [];
  const rows = FV.rows({ doc, entry: (id) => entries.get(id), isOpen: () => false, toggle() {}, post() {}, subCalls: () => sub });
  rows.place(new Map([['b1', { before: 'b1', last: 'a2', ids: own.map((it) => it.id) }]]));
  const rest = () => made.filter((n) => n.className === 'focus-rest').map((n) => n.textContent)[0];
  assert.equal(rest(), '3 tool calls');
  sub = P.focusSubCalls(own);
  rows.paint('b1');
  assert.equal(rest(), '6 tool calls · 1 failed', 'drawn again with the subagents\' calls as they are now');
});

test('a Claude Code page gives the line its runs\' subagent calls, a Codex or an OpenCode page none', () => {
  assert.match(PAGE, /subCalls: AGENT === 'Claude Code' \? \(key\) => \{\n\s*const line = focusLinesNow\.get\(key\);\n\s*return line \? P\.focusSubCalls\(line\.rows\.map/);
  assert.match(PAGE, /const lines = out \? P\.focusLines\(ordered\.map\(\(e\) => e\.item\), out\) : new Map\(\);\n\s*focusLinesNow = lines;/);
});

/* The subagent events of a turn with two Agent calls of one reply, whose steps come in turn. */
test('the view model marks each step with where it came among the steps of all the conversation\'s subagents', () => {
  const sub = (childId, event) => ({ type: 'subagent', childId, title: childId, status: 'running', toolId: childId, event, at: 5 });
  const s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'toolCall', id: 'k1', name: 'Agent', input: { description: 'One' }, replyId: 'm1', at: 2 },
    { type: 'toolCall', id: 'k2', name: 'Agent', input: { description: 'Two' }, replyId: 'm1', at: 2 },
    sub('k1', { type: 'toolCall', id: 'r1', name: 'Read', input: { file_path: '/w/a' } }),
    sub('k2', { type: 'text', delta: 'Two speaks.' }),
    sub('k1', { type: 'toolResult', id: 'r1', content: 'x', isError: false }),
    sub('k1', { type: 'text', delta: 'One speaks.' }),
    sub('k2', { type: 'text', delta: ' Still two.' })]);
  const childOf = (id) => s.items.find((it) => it.kind === 'tool' && it.toolId === id).child;
  assert.deepEqual(childOf('k1').entries.map((e) => [e.kind, e.n, e.at]), [['tool', 0, 5], ['text', 2, 5]]);
  assert.deepEqual(childOf('k2').entries.map((e) => [e.text, e.n]), [['Two speaks. Still two.', 1]], 'words that go on a step keep its place');
});

test('merged() lays the steps of a reply\'s subagents out in the order they came, without those of one in the background', () => {
  const one = { child: { entries: [{ kind: 'tool', id: 'r1', name: 'Read', state: 'done', n: 0 }, { kind: 'text', text: 'One speaks.', n: 3 }], dropped: 0 } };
  const two = { child: { entries: [{ kind: 'text', text: 'Two speaks.', n: 1 }, { kind: 'tool', id: 'b1', name: 'Bash', state: 'error', n: 2 }], dropped: 1 } };
  const away = { child: { entries: [{ kind: 'text', text: 'Away.', n: 0 }], dropped: 0 }, background: true };
  const m = AS.merged([one, away, two]);
  assert.deepEqual(m.entries.map((e) => e.text || e.id), ['r1', 'Two speaks.', 'b1', 'One speaks.']);
  assert.equal(m.dropped, 1);
  assert.deepEqual(AS.merged([{ child: { entries: [{ kind: 'text', text: 'B' }, { kind: 'text', text: 'C' }] } }, { child: { entries: [{ kind: 'text', text: 'A', n: 0 }] } }]).entries.map((e) => e.text),
    ['A', 'B', 'C'], 'a step without its place after those with one, in the members\' order');
  assert.equal(AS.merged([away]), null);
});

test('paintAll() draws the reply\'s subagents\' steps under one row and hides the box of a row that has none to draw', () => {
  const doc = { defaultView: null };
  doc.createElement = (tag) => {
    const n = { tagName: tag, ownerDocument: doc, kids: [], hidden: false, open: false, dataset: {}, textContent: '', classes: new Set(), isConnected: false, offsetParent: null,
      style: { setProperty() {} }, get className() { return [...this.classes].join(' '); }, set className(v) { this.classes = new Set(String(v).split(/\s+/).filter(Boolean)); },
      get classList() { const s = this; return { add: (c) => s.classes.add(c), contains: (c) => s.classes.has(c), toggle: (c, on) => (on ? s.classes.add(c) : s.classes.delete(c)) }; },
      get children() { return this.kids; }, get lastElementChild() { return this.kids[this.kids.length - 1] || null; },
      append(...xs) { for (const x of xs) { if (x.parentNode) x.parentNode.kids.splice(x.parentNode.kids.indexOf(x), 1); x.parentNode = this; this.kids.push(x); } },
      replaceChildren(...xs) { this.kids = []; this.append(...xs); } };
    return n;
  };
  const rowOf = () => ({ el: doc.createElement('div') });
  const first = rowOf();
  const last = rowOf();
  const one = { child: { entries: [{ kind: 'text', text: 'One speaks.', n: 1 }], dropped: 0 } };
  const two = { child: { entries: [{ kind: 'text', text: 'Two speaks.', n: 0 }], dropped: 0 } };
  AS.paintAll(first, [one], { doc });
  assert.equal(first.el.lastElementChild.hidden, false, 'a row drew its own subagent\'s steps');
  AS.paintAll(first, [], { doc });
  assert.equal(first.el.lastElementChild.hidden, true, 'and hides them once the reply\'s last row draws them');
  assert.equal(AS.paintAll(last, [one, two], { doc }), true);
  assert.deepEqual(last.el.lastElementChild.children.map((r) => r.classes.has('step-text')), [true, true]);
  assert.ok(last.el.classes.has(AS.ROW));
});

test('a Claude Code page draws each reply\'s subagents\' steps under its last Agent call\'s row, and each one\'s own while the filter shows one subagent', () => {
  assert.match(PAGE, /if \(CAS\) paintAgentSteps\(entry, item\);/);
  assert.match(PAGE, /rows = \[\.\.\.set\]\.sort\(\(a, b\) => \(a\.el\.compareDocumentPosition\(b\.el\) & Node\.DOCUMENT_POSITION_FOLLOWING \? -1 : 1\)\);/);
  assert.match(PAGE, /for \(const e of rows\) if \(e !== last\) CAS\.paintAll\(e, \[\], d\);\n\s*CAS\.paintAll\(last, rows\.map/);
  assert.match(PAGE, /const reply = item && typeof item\.replyId === 'string' && subView !== 'all' && subView !== 'main' \? '' :/,
    'while one subagent\'s rows show, each call draws its own subagent\'s steps');
  assert.match(PAGE, /if \(CAS && CLR && NEW_LOOK && wasOne !== \(v !== 'all' && v !== 'main'\)\) \{/, 'and they are drawn again as the filter goes to one subagent or back');
});
