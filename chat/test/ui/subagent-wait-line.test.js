// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line a Claude Code subagent run in the background has on the call that started it says "Waiting for your
 * permission: see the request below" while a request of its own waits, and no longer once it is answered. The line is
 * read from the page's rows of the requests (media/chat.js childWaits()), and an update draws its items in the order
 * they are shown, the call's row first and the request's below it: an answer and the subagent's next steps, which come
 * in one update, would draw the call's row while the request's row is still unanswered, and nothing drew it again. So
 * once a request of a subagent is drawn, asked or answered, the call's row is drawn again (refillChildCalls(), at the
 * end of fill()). The page's part runs here with the rows the view model gives in one update each. Ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const C = require('../../media/composer.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const WAITS = 'Waiting for your permission: see the request below';
const T = 1700000000000;
const AGENT_CALL = 'toolu_bg7k2m';
const EDIT_CALL = 'toolu_bg7k3n';

const FROM = PAGE.indexOf('  /* Whether the subagent `childId` waits on a request of its own that is not answered yet. */');
const TO = PAGE.indexOf('  /* Whether subagent `e` waits on a request of its own', FROM);

/* The page's rows: `upsert` draws an item as the page's upsert() and fill() do, with `refill` false leaving out the
   drawing again of the subagent's call, to show what the page did without it. A call's row keeps the line it says
   (`line`). */
function page(agent = 'Claude Code', { refill = true } = {}) {
  assert.ok(FROM > 0 && TO > FROM, 'the page has childWaits() and refillChildCalls()');
  const nodes = new Map();
  const drawn = [];
  let pg = null;
  const fill = (entry, item) => {
    entry.item = item;
    drawn.push(item.id);
    /* The line as fill() reads it for a call with a subagent. */
    if (item.kind === 'tool' && item.child) entry.line = agent === 'Claude Code' && item.state !== 'running' ? C.backgroundAgentLine(item.child, pg.childWaits(item.child.childId)) : '';
  };
  pg = new Function('nodes', 'AGENT', 'fill', 'turnBroke', `${PAGE.slice(FROM, TO)}\nreturn { childWaits, refillChildCalls };`)(nodes, agent, fill, () => {});
  const upsert = (item) => {
    let entry = nodes.get(item.id);
    if (!entry) { entry = {}; nodes.set(item.id, entry); }
    fill(entry, item);
    if (refill) pg.refillChildCalls(item);
  };
  return { nodes, drawn, upsert, lineOf: (id) => (nodes.get(id) || {}).line };
}

/* The view model's state, and the items an update posts once `evs` have come: those that changed, in the order shown. */
function conversation() {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  return {
    get s() { return s; },
    update(evs) {
      const before = s;
      s = vm.reduceAll(evs, s, evs.length ? evs[evs.length - 1].at : T);
      return vm.changedItems(before, s);
    },
  };
}
const sub = (event, at, more = {}) => ({ type: 'subagent', childId: AGENT_CALL, toolId: AGENT_CALL, title: 'Bump alpha.txt', status: 'running', event, at, ...more });
const request = { kind: 'edit', tool: 'Edit', title: 'Allow Edit?', path: '/w/late/alpha.txt', diff: { path: '/w/late/alpha.txt', before: 'version = 1\n', after: 'version = 2\n' } };

/* The turn that starts the subagent in the background and ends, then the subagent's edit and its request. */
function started(cv) {
  const first = cv.update([
    { type: 'turnStart', turnId: 'turn-1', at: T },
    { type: 'userMessage', text: 'Bump alpha.txt in the background.', at: T },
    { type: 'toolCall', id: AGENT_CALL, name: 'Agent', input: { description: 'Bump alpha.txt', prompt: 'Set the version to 2.', run_in_background: true }, at: T + 1 },
    { type: 'toolResult', id: AGENT_CALL, content: 'Async agent launched successfully.', at: T + 2 },
    { type: 'subagent', childId: AGENT_CALL, toolId: AGENT_CALL, title: 'Bump alpha.txt', status: 'running', at: T + 2 },
    { type: 'turnEnd', turnId: 'turn-1', reason: 'endTurn', at: T + 3 },
  ]);
  const asked = cv.update([
    sub({ type: 'toolCall', id: EDIT_CALL, name: 'Edit', input: { file_path: '/w/late/alpha.txt', old_string: 'version = 1\n', new_string: 'version = 2\n' } }, T + 10),
    { type: 'permission', requestId: 'req-bg1', toolId: EDIT_CALL, request, subagent: { childId: AGENT_CALL, title: 'Bump alpha.txt' }, at: T + 11 },
  ]);
  const call = cv.s.items.find((i) => i.kind === 'tool' && i.toolId === AGENT_CALL);
  const perm = cv.s.items.find((i) => i.kind === 'permission');
  assert.ok(call && call.child && call.child.childId === AGENT_CALL && call.state !== 'running', 'the call that started the subagent shows it');
  assert.ok(perm && perm.subagent && perm.subagent.childId === AGENT_CALL && !perm.decision, "the request is the subagent's and waits");
  return { first, asked, call, perm };
}
/* The answer and the subagent's next steps, as they come together once the program has the answer. */
const answered = (cv) => cv.update([
  { type: 'permissionSettled', requestId: 'req-bg1', decision: 'allowOnce', at: T + 20 },
  sub({ type: 'toolResult', id: EDIT_CALL, content: 'Updated.' }, T + 21),
  sub({ type: 'text', delta: 'alpha.txt is at version 2.' }, T + 22),
  { type: 'subagent', childId: AGENT_CALL, toolId: AGENT_CALL, title: 'Bump alpha.txt', status: 'done', at: T + 23 },
]);

test("an update with the answer and the subagent's next steps has the call first, its request after it", () => {
  const cv = conversation();
  const { call, perm } = started(cv);
  const items = answered(cv);
  const at = (id) => items.findIndex((i) => i.id === id);
  assert.ok(at(call.id) >= 0 && at(perm.id) >= 0, 'both change in the one update');
  assert.ok(at(call.id) < at(perm.id), "the call's row is drawn before the request's");
  /* Without drawing the call again, its line is read while the request still waits on the page, and stays. */
  const was = page('Claude Code', { refill: false });
  const cv2 = conversation();
  const { first, asked } = started(cv2);
  for (const it of [...first, ...asked]) was.upsert(it);
  for (const it of answered(cv2)) was.upsert(it);
  assert.equal(was.lineOf(call.id), WAITS, 'what the page showed: the line still says it waits');
});

test('the call says it waits while its request waits, and not once the request is answered, though both come in one update', () => {
  const cv = conversation();
  const p = page();
  const { first, asked, call } = started(cv);
  for (const it of first) p.upsert(it);
  for (const it of asked) p.upsert(it);
  assert.equal(p.lineOf(call.id), WAITS, 'asked in the update that brought its step: the call is drawn again once the request is');
  for (const it of answered(cv)) p.upsert(it);
  assert.equal(cv.s.items.find((i) => i.id === call.id).child.last, 'alpha.txt is at version 2.');
  assert.equal(p.lineOf(call.id), '', 'answered: the line is the subagent\'s own again');
});

test("a question is the same; another subagent's request and another agent's page draw no call again", () => {
  const p = page();
  const call = { id: 'i2', kind: 'tool', state: 'done', toolId: AGENT_CALL, child: { childId: AGENT_CALL, status: 'running', last: '' } };
  const other = { id: 'i3', kind: 'tool', state: 'done', toolId: 'toolu_bg9z', child: { childId: 'toolu_bg9z', status: 'running', last: '' } };
  p.upsert(call);
  p.upsert(other);
  assert.equal(p.lineOf('i2'), 'Working in the background');
  p.upsert({ id: 'i4', kind: 'question', requestId: 'q-bg1', decision: null, subagent: { childId: AGENT_CALL, title: 'Bump alpha.txt' } });
  assert.equal(p.lineOf('i2'), WAITS);
  assert.equal(p.lineOf('i3'), 'Working in the background', "the other subagent's call says what it did");
  p.drawn.length = 0;
  p.upsert({ id: 'i4', kind: 'question', requestId: 'q-bg1', decision: 'answered', subagent: { childId: AGENT_CALL, title: 'Bump alpha.txt' } });
  assert.deepEqual(p.drawn, ['i4', 'i2'], 'only the call of that subagent is drawn again');
  assert.equal(p.lineOf('i2'), 'Working in the background');
  const codex = page('Codex');
  codex.upsert(call);
  codex.drawn.length = 0;
  codex.upsert({ id: 'i5', kind: 'permission', requestId: 'r-bg2', decision: null, subagent: { childId: AGENT_CALL, title: '' } });
  assert.deepEqual(codex.drawn, ['i5'], 'not on a Codex page, whose call has no such line');
});

test('the page draws the call again at the end of fill(), once the row it drew is drawn, and the line itself is read as before', () => {
  const fill = PAGE.slice(PAGE.indexOf('  function fill(entry, item) {'), PAGE.indexOf('  function upsert(item) {'));
  assert.match(fill, /else if \(view\.pin\) schedulePin\(\);\n(?:\s*\/\*.*\*\/\n)?\s*refillChildCalls\(item\);\n {2}\}\n/);
  assert.match(PAGE, /const lineOf = hook\('agentGoesOn'\);\n\s*const line = lineOf \? lineOf\(item\) : '';/);
  assert.match(PAGE, /function agentGoesOn\(item\) \{\n\s*return item\.state !== 'running' \? C\.backgroundAgentLine\(item\.child, childWaits\(item\.child\.childId\)\) : '';/);
});
