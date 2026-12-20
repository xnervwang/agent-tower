// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code message's row takes the time the program recorded the message at, as the Claude Code panel takes the
 * time of the program's replay of it: the page shows the message as it sends it (ui.sending), the engine's userMessage
 * takes that row's place at the page's time, and the userMessageTime the engine gives once the replay says when the
 * program recorded it moves the row to that time (view-model userMessageTime). The view drawn again from the same
 * events, as after a window reload, which has no ui.sending, gives the row the same time and each reply the same delay.
 * The page measures the delays of the turn's rows drawn before the move from the new time (chat.js sentMoved(),
 * delaysAgain()); another agent's page and another engine's view are left as they were.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vmod = require('vm');
const vm = require('../../src/ui/view-model');
const KIT = require('../../media/kit.js');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const PAGE = chatText.script();
const TEXT = 'Read the README first.';
const users = (s) => s.items.filter((i) => i.kind === 'user' && i.hidden !== true).map((i) => ({ at: i.at, messageId: i.messageId || null, sending: !!i.sending }));

/* The engine's events of a turn whose program recorded the message at 4000, after the page sent it at 1000. */
const TURN = [
  { type: 'turnStart', turnId: 't1', at: 1100 },
  { type: 'userMessage', text: TEXT, messageId: 'm-1', at: 3900 },
  { type: 'text', delta: 'Reading it.', at: 6000 },
  { type: 'userMessageTime', messageId: 'm-1', at: 4000 },
  { type: 'text', delta: ' Done.', at: 9000 },
  { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 9100 },
];

test('a Claude Code message sent from the page ends at the time the program recorded it, as when the view is drawn again', () => {
  let live = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'ui.sending', text: TEXT }], vm.initialState(), 1000);
  assert.deepEqual(users(live), [{ at: 1000, messageId: null, sending: true }], 'shown as it is sent, at the page\'s time');
  live = vm.reduceAll(TURN.slice(0, 3), live, 6000);
  assert.deepEqual(users(live), [{ at: 1000, messageId: 'm-1', sending: false }], 'the userMessage takes the row at the time the page sent it');
  live = vm.reduceAll(TURN.slice(3), live, 9100);
  assert.deepEqual(users(live), [{ at: 4000, messageId: 'm-1', sending: false }], 'then the time the program recorded it at');
  const again = vm.reduceAll(TURN, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' }), 9100);
  assert.deepEqual(users(again), users(live), 'drawn again from the same events, the row has the same time');
  const times = (s) => s.items.filter((i) => i.hidden !== true).map((i) => [i.kind, i.at]);
  assert.deepEqual(times(again), times(live), 'and so has every other row');
});

test('a time for another message, a time that is not a time, and another engine\'s view change nothing', () => {
  const base = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...TURN.slice(0, 3)], vm.initialState(), 6000);
  for (const ev of [{ type: 'userMessageTime', messageId: 'm-2', at: 4000 }, { type: 'userMessageTime', messageId: 'm-1', at: 0 },
    { type: 'userMessageTime', messageId: 'm-1', at: 'soon' }, { type: 'userMessageTime', at: 4000 }]) {
    assert.deepEqual(users(vm.reduce(base, ev, 6000)), users(base), JSON.stringify(ev));
  }
  const same = vm.reduce(base, { type: 'userMessageTime', messageId: 'm-1', at: 3900 }, 6000);
  assert.equal(same, base, 'the time it has already leaves the view as it is');
  const other = vm.reduceAll([{ type: 'ui.agent', engine: 'opencode' }, ...TURN], vm.initialState(), 9100);
  assert.deepEqual(users(other), [{ at: 3900, messageId: 'm-1', sending: false }], "an OpenCode view keeps the message's time");
});

/* A stand-in for the nodes of a row's time line: its text, the node after it, and its classes. */
function node(cls = '') {
  const n = { textContent: '', cls, next: null, prev: null, isConnected: true };
  n.classList = { contains: (c) => n.cls.split(' ').includes(c),
    toggle: (c, on) => { n.cls = on ? `${n.cls} ${c}`.trim() : n.cls.split(' ').filter((x) => x !== c).join(' '); return on; } };
  Object.defineProperty(n, 'nextElementSibling', { get: () => n.next });
  n.after = (x) => { x.next = n.next; x.prev = n; n.next = x; };
  n.remove = () => { if (n.prev) n.prev.next = n.next; };
  return n;
}

/* The page's writing of rows' times and delays, run on its own with the page's kit, on the page of `agent`. */
function pageTime(agent) {
  const cut = (from, to) => {
    const a = PAGE.indexOf(from), b = PAGE.indexOf(to, a);
    assert.ok(a >= 0 && b > a, `chat.js has the part from ${JSON.stringify(from)}`);
    return PAGE.slice(a, b);
  };
  const times = cut("  const p2 = (n) => String(n).padStart(2, '0');", '  const DAYS = [');
  const rows = cut("  /* The time each turn's message was sent", "  /* The figures over a call's row");
  const ctx = { KIT, AGENT: agent, LOOK: agent === 'Codex' ? 'codex' : 'panel', hook: pageHook({ AGENT: agent }), el: (tag, cls) => node(cls) };
  vmod.runInNewContext(`${times}\n${rows}\nthis.stampIn = stampIn; this.turnSent = turnSent; this.sentMoved = sentMoved; this.delaysAgain = delaysAgain;`, ctx);
  return ctx;
}

test('the page measures the delays of the rows drawn before the message moved from its new time, on a Claude Code page only', () => {
  assert.match(PAGE, /const retimed = sentMoved\(prev, item\);\n\s*entry\.time\.textContent = stamp\(item\.at\);\n\s*if \(item\.turn != null && item\.at\) turnSent\.set\(item\.turn, item\.at\);\n\s*if \(retimed\) delaysAgain\(item\.turn\);/,
    "a message's row asks before it keeps its turn's time whether that time moved, and measures the turn's delays again after");
  const delay = (time) => (time.next && time.next.classList.contains('elapsed') ? time.next.textContent : '');
  const draw = (agent) => {
    const P = pageTime(agent);
    const sent = { kind: 'user', turn: 't1', at: 1000 };
    P.turnSent.set('t1', sent.at);
    const reply = node('time'), call = node('time'), later = node('time');
    P.stampIn(reply, { kind: 'text', turn: 't1', at: 6000 });
    P.stampIn(call, { kind: 'tool', turn: 't1', at: 7000 }, '00:00:07→00:00:08');
    P.stampIn(later, { kind: 'text', turn: 't2', at: 8000 });
    const drawn = [delay(reply), delay(call)];
    const moved = { ...sent, at: 4000 };
    const retimed = P.sentMoved(sent, moved);
    P.turnSent.set('t1', moved.at);
    if (retimed) P.delaysAgain('t1');
    return { drawn, retimed, after: [delay(reply), delay(call), delay(later)], call: call.textContent };
  };
  const cc = draw('Claude Code');
  assert.deepEqual(cc.drawn, ['5s', ''], 'drawn from the time the page sent the message; the call, its time a span, has none');
  assert.deepEqual([cc.retimed, cc.after, cc.call], [true, ['2s', '', ''], '00:00:07→00:00:08'],
    "measured again from the time the program recorded it; the call's time line still shows no delay, and another turn's rows keep theirs");
  const other = draw('OpenCode');
  assert.deepEqual([other.retimed, other.after], [false, ['5s', '', '']], "another agent's page leaves the delays as they were");
  const P = pageTime('Claude Code');
  P.turnSent.set('t1', 1000);
  assert.deepEqual([
    P.sentMoved(null, { kind: 'user', turn: 't1', at: 4000 }),
    P.sentMoved({ kind: 'user', turn: 't1', at: 1000 }, { kind: 'user', turn: 't1', at: 1000 }),
    P.sentMoved({ kind: 'user', turn: 't0', at: 500 }, { kind: 'user', turn: 't1', at: 4000 }),
    P.sentMoved({ kind: 'user', turn: 't1', at: 900 }, { kind: 'user', turn: 't1', at: 4000 }),
  ], [false, false, false, false], 'a row drawn first, one whose time stayed, one that moved to another turn, and one a later message of the turn took the turn\'s time from are no move');
});
