// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Quiet replies and turns that are not the user's: a turn that answers with a dash or [[quiet]] only is hidden on the
 * page, plays no chime and leaves the conversation read; a turn a scheduled prompt started plays no chime and counts
 * as nobody's, as one another session's message started does.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const C = require('../../media/composer.js');
const { createSessionManager } = require('../../src/host/session-manager');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const T0 = Date.UTC(2026, 10, 23, 12, 0, 0);
const A = '3f2b6c1e-0000-4000-8000-00000000000a';

function run(events) {
  let s = vm.initialState();
  let t = T0;
  for (const ev of events) { t += 1000; s = vm.reduce(s, ev, t); }
  return s;
}
const turn = (...middle) => [{ type: 'turnStart', turnId: 't1', at: T0 }, { type: 'userMessage', text: 'notice', at: T0 }, ...middle,
  { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T0 + 10 }];
const figuresOf = (s) => s.items.find((it) => it.kind === 'figures');

test('a turn that answers with quiet replies only marks its figures quiet, and the head says the latest turn ended quiet', () => {
  for (const reply of ['-', '[[quiet]]', ' — ', '·']) {
    const s = run(turn({ type: 'text', delta: reply }));
    assert.deepEqual([figuresOf(s).quiet, vm.head(s).quietEnd], [true, true], JSON.stringify(reply));
  }
  const thought = run(turn({ type: 'reasoning', delta: 'Nothing to do.' }, { type: 'text', delta: '-' }));
  assert.equal(vm.head(thought).quietEnd, true, 'thinking beside it does not count');
  /* A supervisor that reads a conversation with a tool and then answers with a dash has nothing for the user either. */
  const peeked = run(turn({ type: 'text', delta: 'Reading it.' }, { type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'ls' } }, { type: 'text', delta: '-' }));
  assert.deepEqual([figuresOf(peeked).quiet, vm.head(peeked).quietEnd], [true, true], 'the reply after the last tool call is what counts');
});

test('a turn whose reply after its last tool call says something, that asked the user, or with no reply at all is not quiet', () => {
  const loud = [
    run(turn({ type: 'text', delta: 'Done.' })),
    run(turn({ type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'ls' } })),
    run(turn({ type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'ls' } }, { type: 'text', delta: '-' }, { type: 'text', delta: ' Listed.' })),
    run(turn({ type: 'permission', requestId: 'p1', request: { kind: 'command', tool: 'Bash', summary: 'ls' } }, { type: 'permissionSettled', requestId: 'p1', decision: 'allowOnce' }, { type: 'text', delta: '-' })),
    run(turn({ type: 'text', delta: '-' }, { type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'ls' } }, { type: 'text', delta: 'Listed.' })),
    run(turn()),
  ];
  for (const [i, s] of loud.entries()) assert.deepEqual(['quiet' in figuresOf(s), vm.head(s).quietEnd], [false, false], `case ${i}`);
  const running = run([{ type: 'turnStart', turnId: 't1', at: T0 }, { type: 'text', delta: '-' }]);
  assert.equal(vm.head(running).quietEnd, false, 'not while the turn runs');
  const next = run([...turn({ type: 'text', delta: '-' }), { type: 'turnStart', turnId: 't2', at: T0 + 20 }, { type: 'text', delta: 'Real.' },
    { type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: T0 + 30 }]);
  assert.equal(vm.head(next).quietEnd, false, 'only the latest turn counts');
  assert.equal(vm.isQuietReply('[[quiet]]\n'), true);
  assert.equal(vm.isQuietReply('- done'), false);
});

test('a turn a scheduled prompt started is not the user\'s, unless the user also wrote in it', () => {
  const fired = { type: 'userMessage', text: 'check the build', synthetic: true, origin: 'scheduled', wakeup: 'schedule_wakeup', at: T0 };
  const own = run([{ type: 'turnStart', turnId: 't1', at: T0, unsolicited: true, origin: 'scheduled' }, fired, { type: 'text', delta: 'Green.' },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T0 + 10 }]);
  assert.equal(vm.head(own).byMessage, true);
  assert.equal(own.items.find((it) => it.kind === 'user').fired, 'Scheduled task started');
  const loose = run([fired, { type: 'turnStart', turnId: 't1', at: T0 + 1 }, { type: 'text', delta: 'Green.' }]);
  assert.equal(vm.head(loose).byMessage, true, 'the prompt before its turnStart');
  const typed = run([{ type: 'turnStart', turnId: 't1', at: T0 }, { type: 'userMessage', text: 'and the tests?', at: T0 }, fired]);
  assert.equal(vm.head(typed).byMessage, false, 'the user wrote in that turn');
});

test('the page plays no chime at the end of a quiet turn, and still chimes for a request in it', () => {
  const busy = { status: 'working', pending: 0 };
  assert.equal(C.chimeKind(busy, { status: 'idle', pending: 0, quietEnd: true }), null);
  assert.equal(C.chimeKind(busy, { status: 'idle', pending: 0, quietEnd: false }), 'done');
  assert.equal(C.chimeKind(busy, { status: 'idle', pending: 0, byMessage: true }), null, 'a scheduled prompt\'s turn, as another conversation\'s');
  assert.equal(C.chimeKind(busy, { status: 'working', pending: 1, waitingFor: 'permission', quietEnd: true }), 'permission');
  assert.match(PAGE, /byMessage: h\.byMessage === true, quietEnd: h\.quietEnd === true \}/, 'chimeFor passes the head\'s quietEnd on');
});

test('the page hides a quiet reply, and the figures of a quiet turn, and puts no figures on a quiet reply', () => {
  assert.match(PAGE, /if \(item\.kind === 'text'\) entry\.el\.classList\.toggle\('quiet', item\.quiet === true\);/);
  assert.match(PAGE, /last\.item\.kind === 'text' && last\.item\.quiet !== true && last\.meta/);
  assert.match(PAGE, /entry\.row\.classList\.toggle\('quiet', item\.quiet === true \|\| notesOnly\(item\.turn\)\);/);
  assert.match(CSS, /\.msg\.reply\.quiet,\s*\.figures-row\.quiet \{\s*display: none;\s*\}/);
});

function manager(looking = false) {
  const convs = [];
  const m = createSessionManager({
    info: async (id) => ({ id, cwd: '/w', status: 'idle' }),
    makeConversation: async () => {
      const listeners = new Set();
      const c = { on(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, fire(ev) { for (const fn of [...listeners]) fn(ev); }, dispose() {} };
      convs.push(c);
      return c;
    },
    isLooking: () => looking,
    now: () => 5000,
  });
  return { m, convs };
}

test('a quiet turn leaves the conversation read and its last reply time as they were', async () => {
  const { m, convs } = manager();
  await m.open(A);
  const c = convs[0];
  c.fire({ type: 'turnStart', turnId: 't1', at: 10 });
  c.fire({ type: 'text', delta: 'Here it is.' });
  c.fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 20 });
  assert.deepEqual([m.snapshot(A).unseen, m.snapshot(A).lastReplyAt], [true, 20]);
  m.seen(A);
  c.fire({ type: 'turnStart', turnId: 't2', at: 30 });
  c.fire({ type: 'text', delta: '[[qu' });
  c.fire({ type: 'text', delta: 'iet]]' });
  c.fire({ type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: 40 });
  assert.deepEqual([m.snapshot(A).unseen, m.snapshot(A).lastReplyAt], [false, 20], 'the quiet turn changes neither');
  c.fire({ type: 'turnStart', turnId: 't3', at: 50 });
  c.fire({ type: 'toolCall', id: 'x', name: 'Bash', input: {} });
  c.fire({ type: 'text', delta: '-' });
  c.fire({ type: 'turnEnd', turnId: 't3', reason: 'endTurn', at: 60 });
  assert.deepEqual([m.snapshot(A).unseen, m.snapshot(A).lastReplyAt], [false, 20], 'a turn whose reply after its last tool call is a dash is quiet too');
  c.fire({ type: 'turnStart', turnId: 't3b', at: 55 });
  c.fire({ type: 'text', delta: '-' });
  c.fire({ type: 'toolCall', id: 'y', name: 'Bash', input: {} });
  c.fire({ type: 'text', delta: 'Listed.' });
  c.fire({ type: 'turnEnd', turnId: 't3b', reason: 'endTurn', at: 60 });
  assert.deepEqual([m.snapshot(A).unseen, m.snapshot(A).lastReplyAt], [true, 60], 'one that says something after its last tool call is not');
  c.fire({ type: 'turnStart', turnId: 't4', at: 70 });
  c.fire({ type: 'text', delta: `-${' '.repeat(80)}` });
  c.fire({ type: 'turnEnd', turnId: 't4', reason: 'endTurn', at: 80 });
  assert.equal(m.snapshot(A).lastReplyAt, 80, 'a reply longer than a quiet one could be is not checked further');
});

test('a turn a scheduled prompt or another session\'s message started ends with lastTurnByUser false', async () => {
  for (const origin of ['scheduled', 'peer']) {
    const { m, convs } = manager();
    await m.open(A);
    const c = convs[0];
    c.fire({ type: 'turnStart', turnId: 't1', at: 10, unsolicited: true, origin });
    c.fire({ type: 'userMessage', text: 'go', synthetic: true, origin, at: 11 });
    c.fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 20 });
    assert.equal(m.snapshot(A).lastTurnByUser, false, origin);
    c.fire({ type: 'turnStart', turnId: 't2', at: 30, unsolicited: true, origin: 'task-notification' });
    c.fire({ type: 'userMessage', text: 'done', synthetic: true, origin: 'task-notification', at: 31 });
    c.fire({ type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: 40 });
    assert.equal('lastTurnByUser' in m.snapshot(A), false, `${origin}: a background task's end still counts as the user's`);
  }
});
