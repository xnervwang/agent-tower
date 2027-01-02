// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Focus view's folds on an OpenCode page (media/focus-folds.js, which media/chat.js takes in on the pages of the panel
 * look): every step between two replies, its thoughts among its calls, is one row named as the Claude Code panel
 * names a fold, with one time line for the whole fold; a click shows each step under it and tells the host. How long
 * the model thought comes from the rows' durationMs, which OpenCode's events carry live (src/opencode/mapper.js) and a
 * replay takes from the export (src/opencode/times.js), else from the page's own measure of a row it saw while it ran;
 * with neither, a fold of thinking alone is named "Thought".
 *
 * Focus view's part of chat.js runs here as the page has it, cut out and run on a stand-in page with the rows the
 * view-model makes of OpenCode's events.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vmod = require('vm');
const { createMapper } = require('../../src/opencode/mapper');
const times = require('../../src/opencode/times');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');
const FV = require('../../media/focus-view.js');
const FF = require('../../media/focus-folds.js');
const { fakeEl, fakeDocument, matches } = require('./codex-fake-page');
const chatText = require('./page-text');

const PAGE = chatText.script();
const T0 = Date.parse('2026-12-01T10:00:00.000Z');
const chunk = (kind, messageId, text) => ({ sessionUpdate: kind, messageId, content: { type: 'text', text } });
const think = (mid, text) => chunk('agent_thought_chunk', mid, text);
const say = (mid, text) => chunk('agent_message_chunk', mid, text);
const call = (id, title, kind, rawInput) => ({ sessionUpdate: 'tool_call', toolCallId: id, title, kind, status: 'pending', rawInput });
const done = (id, rawOutput, status = 'completed') => ({ sessionUpdate: 'tool_call_update', toolCallId: id, status, rawOutput });

/* The view of a live OpenCode turn: `steps` are [ms after T0, update], or [ms, 'end'] for its end. */
function live(prompt, steps) {
  let t = T0;
  const m = createMapper({ now: () => t });
  let s = vm.reduce(null, { type: 'ui.agent', engine: 'opencode' });
  for (const ev of m.begin('t1', prompt, T0)) s = vm.reduce(s, ev, t);
  for (const [ms, u] of steps) {
    t = T0 + ms;
    for (const ev of u === 'end' ? m.end({ stopReason: 'end_turn' }) : m.update(u)) s = vm.reduce(s, ev, t);
  }
  return s;
}
/* A turn that thinks, reads a file, thinks, runs a command that fails, replies, thinks, edits the file and replies. */
const TURN = [
  [1000, think('msg_a1:reasoning:0', 'Look at the client first.')],
  [3000, call('call_1', 'read', 'read', { filePath: '/w/upload.js' })],
  [3500, done('call_1', { output: 'retry(1)' })],
  [4000, think('msg_a2:reasoning:0', 'Now run the tests.')],
  [6000, call('call_2', 'bash', 'execute', { command: 'npm test', description: 'Run the tests' })],
  [8000, done('call_2', { output: 'Exit code 1', error: 'Exit code 1' }, 'failed')],
  [9000, say('msg_a3', 'The client retries once.')],
  [10000, think('msg_a4:reasoning:0', 'Fix it.')],
  [12000, call('call_3', 'edit', 'edit', { filePath: '/w/upload.js', oldString: 'retry(1)', newString: 'retry(3)' })],
  [12500, done('call_3', { output: 'ok' })],
  [13000, say('msg_a5', 'Done: three tries now.')],
  [14000, 'end'],
];
const PROMPT = 'Find why the upload retries once.';

/* The view of a replayed OpenCode turn that thinks and then replies, its times from an export whose reasoning part has
   its start and end (`timed`) or has none. */
function replayed(timed) {
  const messages = [
    { id: 'msg_u1', type: 'user', time: { created: T0 }, text: 'Is the cap three?' },
    { id: 'msg_a1', type: 'assistant', time: { created: T0 + 500, completed: T0 + 20000 }, content: [
      { type: 'reasoning', text: 'Check the notes.', time: timed ? { created: T0 + 1000, completed: T0 + 13000 } : undefined },
      { type: 'text', text: 'Yes, three.' }] },
    { id: 'msg_i1', type: 'idle', time: { created: T0 + 20100 }, outcome: 'succeeded' },
  ];
  const m = createMapper({ now: () => T0 + 600000 });
  m.replayStart();
  const events = [];
  const metas = [];
  const give = (u) => { for (const e of m.update(u)) { events.push(e); metas.push({ mid: u.messageId }); } };
  give({ sessionUpdate: 'user_message_chunk', messageId: 'msg_u1', content: { type: 'text', text: 'Is the cap three?' } });
  give(think('msg_a1:reasoning:0', 'Check the notes.'));
  give(say('msg_a1', 'Yes, three.'));
  for (const e of m.replayEnd()) { events.push(e); metas.push({}); }
  const out = times.fillTimes(events, metas, times.lookupOf({ info: {}, messages }));
  return vm.reduceAll([{ type: 'ui.agent', engine: 'opencode' }, ...out], null, T0 + 600000);
}

/* An element of the stand-in page: its document, appendChild, and `:scope > .x` for a child of its own. */
function make(doc, tag) {
  const e = fakeEl(tag);
  e.ownerDocument = doc;
  e.appendChild = (k) => e.append(k);
  const find = e.querySelector.bind(e);
  e.querySelector = (sel) => {
    const m = /^:scope > (.+)$/.exec(sel);
    return m ? e.children.find((c) => matches(c, m[1])) || null : find(sel);
  };
  return e;
}
const cut = (from, to) => {
  const a = PAGE.indexOf(from), b = PAGE.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `chat.js has the part from ${JSON.stringify(from)}`);
  return PAGE.slice(a, b);
};
/*
 * Focus view's part of chat.js on a page of `agent`, with Focus view on and a log row for each of `s.items`: the rows'
 * marks as renderSide sets them, the folds' rows (placeFocusLines) and the messages the page posts to its host. A row
 * in `seen` the page saw while it ran, which ended at the time it gives (chat.js paintThought's thoughtLive, thoughtEnd).
 * A row's time line writes its span, else `at` and its time (stampIn).
 */
function page(agent, s, { seen = {} } = {}) {
  const focus = cut("  /* Whether rows carry Focus view's focus-out mark", "  /* Focus view's rows read again once what the turn in progress does changes");
  const marks = cut("    const focusing = view.focus && (subView === 'all' || subView === 'main');", '    if (CX) CX.paintTimeline();');
  const placing = cut('  function placeFocusLines(out) {', "  /* On a Claude Code page, Focus view's rows of the subagents");
  const agents = cut('  function paintFocusAgents(lines, on) {', '  /* Which run each hidden row is in');
  const runs = cut('  function focusRuns(lines) {', '  function fillOutline(rows) {');
  const said = cut('  const narrationSaid = ', '\n');
  const doc = fakeDocument();
  doc.createElement = (tag) => make(doc, tag);
  const log = make(doc, 'div');
  doc.body.append(log);
  const nodes = new Map();
  const ordered = [];
  for (const it of s.items) {
    const e = { el: make(doc, 'div'), item: it };
    e.el.className = `row row-${it.id}`;
    if (seen[it.id] != null) { e.thoughtLive = true; e.thoughtEnd = seen[it.id]; }
    nodes.set(it.id, e);
    ordered.push(e);
    log.append(e.el);
  }
  const posted = [];
  const ctx = {
    window: { FocusView: FV, FocusFolds: FF }, AGENT: agent, LOOK: agent === 'Codex' ? 'codex' : 'panel', document: doc, P, nodes, ordered, head: { status: s.status },
    view: { focus: true }, subView: 'all', api: { postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))) },
    CFA: null, CL: null, CEW: null, O: { failedCode: () => null }, bgRefused: () => false, paintFocus() {}, paintStopRows() {},
    el: (tag, cls) => { const e = make(doc, tag); if (cls) e.className = cls; return e; },
    stampIn: (target, item, shown) => { target.textContent = shown || `at ${item.at}`; },
    stamp: (ms) => `${ms}`, clock: (ms) => `${ms}`, partsOff: () => [],
  };
  vmod.runInNewContext(`${said}\n${focus}\n${placing}\n${agents}\n${runs}\nfunction renderSide() {\n  const entries = ordered;\n${marks}}\n`
    + 'this.renderSide = renderSide; this.folds = () => focusLinesNow;', ctx);
  ctx.renderSide();
  const rows = () => log.children.filter((c) => /^focus-line\b/.test(c.className));
  const words = (r) => r.children.filter((c) => /\bfocus-words\b/.test(c.className)).map((c) => c.textContent.replace(/\u00a0/g, ' ')).join('');
  const out = (id) => nodes.get(id).el.classList.contains('focus-out');
  return { log, nodes, posted, rows, words, out, folds: () => ctx.folds() };
}
const idsOf = (s, kind) => s.items.filter((it) => it.kind === kind).map((it) => it.id);

test("an OpenCode page, of the panel look, is among the pages whose Focus view folds a turn's thinking with its calls", () => {
  assert.match(PAGE, /const FF = LOOK === 'panel' && window\.FocusFolds \? window\.FocusFolds : null;/);
});

test("the rows OpenCode's events give carry how long each thought took, live and replayed", () => {
  const s = live(PROMPT, TURN);
  assert.deepEqual(s.items.filter((it) => it.kind === 'reasoning').map((it) => it.durationMs), [2500, 4000, 2500],
    'live: from the first chunk to the event that ended it');
  assert.equal(replayed(true).items.find((it) => it.kind === 'reasoning').durationMs, 12000, 'replayed: from the export');
  assert.equal(replayed(false).items.find((it) => it.kind === 'reasoning').durationMs, undefined, 'an export without times gives none');
});

test('on an OpenCode page the steps between two replies are one row, its thoughts among its calls, named as the panel names a fold', () => {
  const s = live(PROMPT, TURN);
  const [k1, k2, k3] = idsOf(s, 'reasoning');
  const [r1, c1, e1] = idsOf(s, 'tool');
  const p = page('OpenCode', s);
  const folds = p.folds();
  assert.deepEqual([...folds.keys()], [k1, k3], 'one fold before each reply');
  assert.deepEqual(folds.get(k1).rows, [k1, r1, k2, c1], 'a thought does not break a fold');
  assert.deepEqual(folds.get(k3).rows, [k3, e1]);
  const rows = p.rows();
  assert.equal(rows.length, 2, 'two rows for the turn');
  assert.deepEqual(rows.map(p.words), ['Read a file, ran a command \u00b7 1 failed', 'Edited a file +1 \u22121'], 'once settled, what the calls did');
  for (const id of [k1, r1, k2, c1, k3, e1]) assert.ok(p.out(id), `${id} folds away`);
  for (const id of [...idsOf(s, 'user'), ...idsOf(s, 'text')]) assert.ok(!p.out(id), `${id} stays`);
  const other = page('Codex', s);
  assert.equal(other.rows().length, 3, 'a Codex page keeps a row for each run of calls between two thoughts');
  assert.ok(![k1, k2, k3].some(other.out), 'and each thought with words in a row of its own');
});

test("on an OpenCode page Focus view keeps the conversation's latest todo list out of its fold, as a Claude Code page keeps its TodoWrite", () => {
  const todos = (first) => [{ content: 'Read the client', status: first }, { content: 'Fix the retry', status: 'pending' }];
  const s = live(PROMPT, [
    [1000, call('call_1', 'read', 'read', { filePath: '/w/upload.js' })],
    [1500, done('call_1', { output: 'retry(1)' })],
    [2000, call('call_2', 'todowrite', 'other', { todos: todos('in_progress') })],
    [2200, done('call_2', { output: '[]' })],
    [3000, call('call_3', 'todowrite', 'other', { todos: todos('completed') })],
    [3200, done('call_3', { output: '[]' })],
    [4000, say('msg_a1', 'The client retries once.')],
    [5000, 'end'],
  ]);
  const [read, older, latest] = idsOf(s, 'tool');
  assert.ok(Array.isArray(s.items.find((it) => it.id === latest).todos), "OpenCode's todowrite gives its row the list");
  const p = page('OpenCode', s);
  assert.ok(!p.out(latest), 'the latest todo list stays in view');
  assert.ok(p.out(older) && p.out(read), 'an earlier list and the read fold away');
  assert.deepEqual(p.rows().map(p.words), ['Read a file'], 'the fold before it names the read; a todo list call, as on a Claude Code page, says nothing of its own');
  const codex = page('Codex', s);
  assert.ok(codex.out(latest), "a Codex page folds a plan update as Codex's panel does");
});

test("the fold's time line is in its row alone, once, from its first step to the end of its last", () => {
  const s = live(PROMPT, TURN);
  const p = page('OpenCode', s);
  const rows = p.rows();
  assert.deepEqual(rows.map((r) => r.children.filter((c) => /\bmeta\b/.test(c.className)).length), [1, 1], 'one time line in each row');
  assert.deepEqual(rows.map((r) => [r.children[0].className, r.children[0].hidden, /\bstamped\b/.test(r.className)]),
    [['meta focus-stamp', false, true], ['meta focus-stamp', false, true]], 'first in the row, a line of its own');
  const time = (r) => r.children[0].children.find((c) => c.className.split(' ').includes('time')).textContent;
  assert.deepEqual(rows.map(time), [`${T0 + 1000}\u2192${T0 + 8000}`, `${T0 + 10000}\u2192${T0 + 12500}`],
    "the first thought's start to the end of the failed command; the last thought's start to the end of the edit");
  for (const id of p.folds().get(idsOf(s, 'reasoning')[0]).rows) assert.ok(p.out(id), `the time line of ${id} folds away with its row`);
});

test('while the turn runs the fold has the time it started at and says what the model does now', () => {
  const s = live(PROMPT, TURN.slice(0, 4));
  assert.equal(s.status, 'working');
  const p = page('OpenCode', s);
  const [row] = p.rows();
  const rest = (r) => r.children.find((c) => /\bfocus-rest\b/.test(c.className)).textContent.replace(/\u00a0/g, ' ');
  assert.deepEqual([p.words(row), rest(row)], ['Thinking\u2026', '1 tool call'], 'thinking after its call, the calls counted after it');
  assert.equal(row.children[0].children.find((c) => c.className.split(' ').includes('time')).textContent, `at ${T0 + 1000}`, 'no span yet');
  const running = page('OpenCode', live(PROMPT, [...TURN.slice(0, 5), [7000, { sessionUpdate: 'tool_call_update', toolCallId: 'call_2', status: 'in_progress' }]]));
  const [now] = running.rows();
  assert.deepEqual([running.words(now), rest(now)], ['Running a command\u2026', '2 tool calls'], 'the call running now');
});

test('a click opens the fold to show each step under it, ended by Collapse, and tells the host; another folds it again', () => {
  const s = live(PROMPT, TURN);
  const p = page('OpenCode', s);
  const [k1] = idsOf(s, 'reasoning');
  const steps = p.folds().get(k1).rows;
  p.rows()[0].click();
  assert.deepEqual(p.posted, [{ type: 'focusFoldToggled', event: 'focus_fold_toggled', expanded: true, tool_call_count: 2, hidden_step_count: 4, error_count: 1 }]);
  assert.ok(steps.every((id) => !p.out(id)), 'every step shows, its thoughts too');
  const last = p.nodes.get(steps[steps.length - 1]).el;
  assert.ok(/^focus-end\b/.test(last.nextElementSibling.className), 'Collapse after the last of them');
  assert.equal(p.rows()[0].getAttribute('aria-expanded'), 'true');
  assert.ok(p.out(p.folds().get(idsOf(s, 'reasoning')[2]).rows[0]), 'the other fold stays folded');
  p.rows()[0].click();
  assert.deepEqual(p.posted.map((m) => [m.type, m.expanded]), [['focusFoldToggled', true], ['focusFoldToggled', false]]);
  assert.ok(steps.every(p.out), 'folded again');
  assert.ok(!/^focus-end\b/.test((last.nextElementSibling || { className: '' }).className), 'and no Collapse');
});

test('a fold of thinking alone is named by how long the model thought, as the events or the page measured it, else Thought', () => {
  const name = (s, o) => { const p = page('OpenCode', s, o); const rows = p.rows(); assert.equal(rows.length, 1); return [p.words(rows[0]), /\bno-dot\b/.test(rows[0].className)]; };
  const streamed = live('Think, then answer.', [[1000, think('msg_a1:reasoning:0', 'Let me look.')], [6000, think('msg_a1:reasoning:0', ' Still looking.')], [13000, say('msg_a1', 'Here it is.')], [14000, 'end']]);
  assert.deepEqual(name(streamed), ['Thought for 12s', true], 'live, as the mapper timed it');
  assert.deepEqual(name(replayed(true)), ['Thought for 12s', true], 'replayed, from the export');
  const bare = replayed(false);
  assert.deepEqual(name(bare), ['Thought', true], 'with no time known');
  const k = idsOf(bare, 'reasoning')[0];
  const at = bare.items.find((it) => it.id === k).at;
  assert.deepEqual(name(bare, { seen: { [k]: at + 7000 } }), ['Thought for 7s', true], 'from the page\'s own measure of a row it saw run');
});
