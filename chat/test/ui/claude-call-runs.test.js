// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a Claude Code call that may already have run when a refusal ended it, and for a call cancelled together
 * with another call of the same reply, as the engine reports them (src/engines/claude/mapper.js ranOutcome): the state
 * keeps `cut` (src/ui/view-model.js), the first row ends in Interrupted and the cancelled one in Stopped, and a later
 * toolEnd changes a call's end in place. When a call's result is only the program's stop line and no kind is recorded,
 * the call ends with no word, or with Stopped if it changes files (media/claude-end-words.js declinedWord). When a page
 * is drawn again from the conversation's events, a call that was stopped before its request was answered ends in
 * Declined (host/claude-drawn-again.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../media/chat.js');
const CEW = require('../../media/claude-end-words.js');
const vm = require('../../src/ui/view-model');
const { drawnAgain } = require('../../src/host/claude-drawn-again');

const NO = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";
const STOP_LINE = '[Request interrupted by user for tool use]';
const edit = { file_path: '/p/a.js', old_string: 'return 1;', new_string: 'return 2;' };

function tools(events, engine = 'claude') {
  const st = vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'userMessage', text: 'go', at: 1 },
    ...events, { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 99 }], vm.initialState(), 99);
  return st.items.filter((it) => it.kind === 'tool');
}

test('the state records that a call may have run, on a Claude Code page only', () => {
  const events = [
    { type: 'toolCall', id: 'c1', name: 'Edit', input: edit, at: 2 },
    { type: 'toolResult', id: 'c1', content: NO, isError: true, outcome: 'interrupted', cut: true, at: 3 },
    { type: 'toolCall', id: 'c2', name: 'Bash', input: { command: 'npm test' }, at: 4 },
    { type: 'toolResult', id: 'c2', content: NO, isError: true, outcome: 'interrupted', at: 5 },
    { type: 'toolCall', id: 'c3', name: 'Bash', input: { command: 'git push' }, at: 6 },
    { type: 'toolResult', id: 'c3', content: NO, isError: true, outcome: 'declined', cut: true, at: 7 },
  ];
  assert.deepEqual(tools(events).map((it) => [it.outcome, it.cut]), [['interrupted', true], ['interrupted', undefined], ['declined', undefined]]);
  assert.deepEqual(tools(events, 'opencode').map((it) => it.cut), [undefined, undefined, undefined]);
});

test('a call that may have run ends in Interrupted; another call of the same reply that was cancelled with it ends in Stopped', () => {
  const [cut, cancelled] = tools([
    { type: 'toolCall', id: 'c1', name: 'Edit', input: edit, at: 2 },
    { type: 'toolResult', id: 'c1', content: NO, isError: true, outcome: 'interrupted', cut: true, at: 3 },
    { type: 'toolCall', id: 'c2', name: 'Bash', input: { command: 'npm test' }, at: 4 },
    { type: 'toolResult', id: 'c2', content: NO, isError: true, outcome: 'interrupted', at: 5 },
  ]);
  assert.deepEqual(P.outcomeOf('Claude Code', cut), { label: 'Interrupted', reason: '' });
  assert.deepEqual(P.outcomeOf('Claude Code', cancelled), { label: 'Stopped', reason: '' });
  assert.equal(P.endedOut('Claude Code', cut, P.outcomeOf('Claude Code', cut)), '', 'its box shows nothing of the program\'s sentence');
});

test('a toolEnd changes the end of a call whose result came before, on a Claude Code page only', () => {
  const events = [
    { type: 'toolCall', id: 'c1', name: 'Edit', input: edit, at: 2 },
    { type: 'toolCall', id: 'c2', name: 'Edit', input: edit, at: 2 },
    { type: 'toolResult', id: 'c2', content: NO, isError: true, outcome: 'interrupted', cut: true, beforeRun: true, at: 3 },
    { type: 'toolResult', id: 'c1', content: NO, isError: true, outcome: 'interrupted', cut: true, at: 4 },
    { type: 'toolEnd', id: 'c2', outcome: 'interrupted', at: 4 },
  ];
  const [first, second] = tools(events);
  assert.deepEqual([second.outcome, second.cut, second.beforeRun], ['interrupted', undefined, undefined]);
  assert.deepEqual([P.outcomeOf('Claude Code', first).label, P.outcomeOf('Claude Code', second).label], ['Interrupted', 'Stopped']);
  const [, other] = tools(events, 'opencode');
  assert.equal(other.outcome, 'interrupted');
  const [, declined] = tools([...events, { type: 'toolEnd', id: 'c2', outcome: 'declined', cut: true, at: 5 }]);
  assert.deepEqual([declined.outcome, declined.cut], ['declined', undefined], 'cut is only for an interrupted call');
});

test('with no recorded kind, a result that is only the stop line gives no end word, except Stopped for a call that changes files', () => {
  const unrecorded = (name, result) => ({ kind: 'tool', name, state: 'error', result, outcome: 'declined', unrecorded: true });
  assert.equal(CEW.declinedWord(unrecorded('Bash', STOP_LINE), 'Declined'), '');
  assert.equal(CEW.declinedWord(unrecorded('Write', STOP_LINE), 'Declined'), 'Stopped');
  assert.equal(CEW.declinedWord(unrecorded('Edit', NO), 'Declined'), 'Not applied');
  assert.equal(CEW.declinedWord(unrecorded('Edit', `${NO} Correction to the text above: this call was stopped while running, not refused before it ran. It may have run in part or in full, and its changes may have been written. No permission prompt was involved.`), 'Declined'), 'Stopped');
  assert.equal(CEW.declinedWord(unrecorded('mcp__tracker__get_issue', STOP_LINE), 'Declined'), 'Failed');
  const [row] = tools([
    { type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'npm run build' }, at: 2 },
    { type: 'toolResult', id: 'c1', content: STOP_LINE, isError: true, outcome: 'declined', unrecorded: true, at: 3 },
  ]);
  assert.equal(P.endedOut('Claude Code', row, P.outcomeOf('Claude Code', row)), '', 'its box shows nothing');
});

test('when a page is drawn again, a call stopped with its request still open ends in Declined, in both its toolResult and its toolEnd', () => {
  const events = [
    { type: 'toolResult', id: 'c1', content: NO, isError: true, outcome: 'interrupted', cut: true, beforeRun: true, at: 3 },
    { type: 'toolEnd', id: 'c2', outcome: 'interrupted', cut: true, beforeRun: true, at: 4 },
    { type: 'toolResult', id: 'c3', content: NO, isError: true, outcome: 'interrupted', cut: true, at: 5 },
  ];
  assert.deepEqual(drawnAgain(events).map((e) => [e.type, e.outcome, e.cut, e.beforeRun]),
    [['toolResult', 'declined', undefined, undefined], ['toolEnd', 'declined', undefined, undefined], ['toolResult', 'interrupted', true, undefined]]);
});

/* Just enough of a document for paintAgent() (as in claude-running-rows.test.js): elements with classes, attributes,
   children in order and a parent. */
function fakeRow() {
  const doc = {};
  const make = (tag) => ({
    tagName: tag.toUpperCase(), ownerDocument: doc, attrs: new Map(), childNodes: [], parentNode: null, hidden: false, title: '', _text: '', classes: new Set(),
    get className() { return [...this.classes].join(' '); },
    set className(v) { this.classes = new Set(String(v).split(/\s+/).filter(Boolean)); },
    get classList() { const n = this; return { add: (...c) => c.forEach((x) => n.classes.add(x)), remove: (...c) => c.forEach((x) => n.classes.delete(x)), contains: (c) => n.classes.has(c),
      toggle: (c, on) => { const v = on === undefined ? !n.classes.has(c) : !!on; if (v) n.classes.add(c); else n.classes.delete(c); return v; } }; },
    get textContent() { return this.childNodes.length ? this.childNodes.map((c) => c.textContent).join('') : this._text; },
    set textContent(v) { this.childNodes = []; this._text = String(v); },
    get previousSibling() { const p = this.parentNode; if (!p) return null; const i = p.childNodes.indexOf(this); return i > 0 ? p.childNodes[i - 1] : null; },
    setAttribute(k, v) { this.attrs.set(k, String(v)); }, getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; },
    removeAttribute(k) { this.attrs.delete(k); }, addEventListener() {},
    append(...kids) { for (const k of kids) { if (k.parentNode) k.parentNode.childNodes.splice(k.parentNode.childNodes.indexOf(k), 1); k.parentNode = this; this.childNodes.push(k); } },
    after(k) { const p = this.parentNode; if (k.parentNode) k.parentNode.childNodes.splice(k.parentNode.childNodes.indexOf(k), 1); k.parentNode = p; p.childNodes.splice(p.childNodes.indexOf(this) + 1, 0, k); },
    querySelector(sel) { const cls = sel.replace(/^\./, ''); const walk = (n) => { for (const c of n.childNodes) { if (c.classes && c.classes.has(cls)) return c; const f = walk(c); if (f) return f; } return null; }; return walk(this); },
  });
  doc.createElement = make;
  doc.createElementNS = (ns, tag) => make(tag);
  const el = make('div'); el.className = 'tool tl';
  const head = make('div'); head.className = 'tool-head';
  const lead = make('span'); lead.className = 'tool-lead';
  const summary = make('span'); summary.className = 'tool-summary'; summary.textContent = 'Count the readers';
  const state = make('span'); state.className = 'tool-state';
  lead.append(summary);
  head.append(lead, state);
  el.append(head, make('div'));
  return { el, head, summary, state };
}

test("an Agent call whose result is only the stop line shows no end word or subagent state, and keeps its transcript icon", () => {
  const CR = require('../../media/claude-running-rows.js');
  const stopped = { childId: 'toolu_fake_9', title: 'Count the readers', status: 'stopped', since: 1000, ended: 4000, entries: [], dropped: 0, last: '' };
  const r = fakeRow();
  CR.paintAgent(r, { name: 'Agent', state: 'error', child: stopped }, { said: '', ended: true, show: () => {} });
  const end = r.head.querySelector('.agent-end');
  const link = r.head.querySelector('.agent-report');
  assert.deepEqual([end.hidden, end.textContent, link.hidden, r.el.classList.contains('agent-declined'), r.el.classList.contains(CR.SAID)], [true, '', false, false, true],
    'the empty end word still takes its place, which keeps the icon at the right of the row');
  const other = fakeRow();
  CR.paintAgent(other, { name: 'Agent', state: 'error', child: stopped }, { said: '', show: () => {} });
  assert.equal(other.head.querySelector('.agent-end').textContent, 'Stopped', 'without `ended`, the row shows the subagent\'s status');
  const declined = fakeRow();
  CR.paintAgent(declined, { name: 'Agent', state: 'error', child: stopped }, { said: 'Declined', ended: true, show: () => {} });
  assert.deepEqual([declined.head.querySelector('.agent-report').hidden, declined.el.classList.contains('agent-declined')], [true, true], 'a declined one has no transcript to open');
});
