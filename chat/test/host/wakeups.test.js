// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An OpenCode conversation's wake-up (src/host/wakeups.js) through its gate (src/host/idle-turns.js): sent when due and
   idle, once per due time whatever reopens or reloads it, never into a turn, never after the page closed or the
   conversation was deleted, paused by a stop, and with no timer while none is set. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createIdleTurns, SETTLE_MS } = require('../../src/host/idle-turns');
const { createWakeups, CLAIM_STALE_MS } = require('../../src/host/wakeups');
const { WAKEUP_PREFIX } = require('../../src/opencode/tower-turns');
const workplan = require('../../src/workplan');

const SID = 'ses_fakeWakeConversation01';
const MIN = 60e3;

function clock(start = 1_800_000_000_000) {
  let t = start;
  let seq = 0;
  const due = new Map();
  const timers = {
    setTimeout: (fn, ms) => { const id = ++seq; due.set(id, { at: t + Math.max(0, ms), fn }); return id; },
    clearTimeout: (id) => { due.delete(id); },
  };
  const advance = async (ms) => {
    const end = t + ms;
    for (;;) {
      const next = [...due.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end) break;
      due.delete(next[0]);
      t = next[1].at;
      next[1].fn();
      await new Promise((r) => setImmediate(r));
    }
    t = end;
    await new Promise((r) => setImmediate(r));
  };
  return { now: () => t, timers, advance, pending: () => due.size };
}

function conversation(id = SID) {
  const subs = new Set();
  const conv = {
    id, status: 'idle', sent: [], finish: null,
    on(fn) { subs.add(fn); return () => subs.delete(fn); },
    emit(ev) { for (const fn of [...subs]) fn(ev); },
    send(text) {
      conv.sent.push(text);
      conv.status = 'working';
      conv.emit({ type: 'turnStart' });
      conv.emit({ type: 'userMessage', text });
      return new Promise((resolve) => { conv.finish = (reason = 'endTurn') => { conv.status = 'idle'; conv.finish = null; const end = { type: 'turnEnd', reason }; conv.emit(end); resolve(end); }; });
    },
    /* A turn of the user's, from its start to its end. */
    userTurn() { conv.status = 'working'; conv.emit({ type: 'turnStart' }); conv.emit({ type: 'userMessage', text: 'hi' }); },
    endTurn(reason = 'endTurn') { conv.status = 'idle'; conv.emit({ type: 'turnEnd', reason }); },
  };
  return conv;
}

function setup({ enabled = () => true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-wake-'));
  const c = clock();
  const turns = createIdleTurns({ now: c.now, timers: c.timers });
  const wakeups = createWakeups({ turns, dir: () => dir, enabled, now: c.now, timers: c.timers });
  /* What set_wakeup writes, `setMinutesAgo` before now. */
  const set = ({ every = 5, prompt = 'Check the build.', setMinutesAgo = 0, days = 7, session = SID } = {}) => {
    const at = (c.now() - setMinutesAgo * MIN) / 1000;
    fs.writeFileSync(path.join(dir, `${SID}.wakeup`), JSON.stringify({ session, everyMinutes: every, prompt, setAt: at, expiresAt: at + days * 86400 }));
  };
  const woke = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, `${SID}.woke`), 'utf8')); } catch (_) { return null; } };
  return { dir, c, turns, wakeups, set, woke };
}

test('with no wake-up set nothing is timed, and a due one goes once, with the timer\'s first line, and firedAt written first', async () => {
  const s = setup();
  const conv = conversation();
  s.turns.open(conv);
  await s.c.advance(SETTLE_MS);
  assert.equal(s.c.pending(), 0, 'no wake-up, no timer');
  s.set({ setMinutesAgo: 5 });
  conv.userTurn();
  conv.endTurn();
  await s.c.advance(SETTLE_MS);
  assert.deepEqual(conv.sent, [`${WAKEUP_PREFIX}Check the build.`]);
  const fired = s.woke().firedAt;
  assert.equal(fired > 0 && fired <= s.c.now(), true, 'firedAt is on disk before the message went');
  conv.finish();
  await s.c.advance(4 * MIN);
  assert.equal(conv.sent.length, 1, 'not again before the interval is over');
  await s.c.advance(MIN + SETTLE_MS);
  assert.equal(conv.sent.length, 2, 'and again once it is');
});

test('one that falls due during a turn waits for the turn to end and settle: it is queued, never sent into the turn', async () => {
  const s = setup();
  const conv = conversation();
  s.set({ setMinutesAgo: 4 });
  s.turns.open(conv);
  await s.c.advance(SETTLE_MS);
  conv.userTurn();
  await s.c.advance(10 * MIN);
  assert.deepEqual(conv.sent, []);
  conv.endTurn();
  await s.c.advance(SETTLE_MS - 1);
  assert.deepEqual(conv.sent, []);
  await s.c.advance(1);
  assert.equal(conv.sent.length, 1);
});

test('the page closed: nothing is sent, nothing is timed; opened again it sends what is due once, and a reload does not send again', async () => {
  const s = setup();
  const conv = conversation();
  s.set({ every: 5, setMinutesAgo: 0 });
  const page = s.turns.open(conv);
  await s.c.advance(MIN);
  assert.equal(s.c.pending(), 1, 'one timer waits for the due time');
  page.release();
  assert.equal(s.c.pending(), 0, 'none once the page closed');
  await s.c.advance(60 * MIN);
  assert.deepEqual(conv.sent, [], 'twelve due times passed while no page showed it');
  const again = s.turns.open(conv);
  await s.c.advance(SETTLE_MS);
  assert.equal(conv.sent.length, 1, 'one message for all of them');
  conv.finish();
  again.release();
  /* A reload: a new window, a new gate and the same files. */
  const s2Turns = createIdleTurns({ now: s.c.now, timers: s.c.timers });
  createWakeups({ turns: s2Turns, dir: () => s.dir, now: s.c.now, timers: s.c.timers });
  const reloaded = conversation();
  s2Turns.open(reloaded);
  await s.c.advance(SETTLE_MS + MIN);
  assert.deepEqual(reloaded.sent, [], 'sent already: the next is not due for another few minutes');
  await s.c.advance(4 * MIN);
  assert.equal(reloaded.sent.length, 1);
});

test('stopping a turn pauses it until a turn starts again', async () => {
  const s = setup();
  const conv = conversation();
  s.set({ setMinutesAgo: 1 });
  s.turns.open(conv);
  await s.c.advance(SETTLE_MS);
  conv.userTurn();
  conv.endTurn('aborted');
  assert.equal(s.woke().pausedAt > 0, true);
  await s.c.advance(30 * MIN);
  assert.deepEqual(conv.sent, []);
  assert.equal(s.wakeups.list(SID)[0].paused, true);
  assert.equal(s.wakeups.list(SID)[0].nextAt, 0);
  conv.userTurn();
  assert.equal(s.woke().pausedAt, undefined, 'a new turn resumes it');
  conv.endTurn();
  await s.c.advance(SETTLE_MS);
  assert.equal(conv.sent.length, 1);
});

test('a window closing stops its gates first, so the stop it makes of the running turn pauses nothing', async () => {
  const s = setup();
  const conv = conversation();
  s.set({ setMinutesAgo: 1 });
  s.turns.open(conv);
  conv.userTurn();
  s.turns.dispose();
  conv.endTurn('aborted');
  assert.equal(s.woke(), null);
});

test('removed (the agent map\'s Remove, clear_wakeup, or the conversation deleted) while it waits: nothing goes', async () => {
  const s = setup();
  const conv = conversation();
  s.set({ setMinutesAgo: 10 });
  s.turns.open(conv);
  conv.userTurn();
  conv.endTurn();
  fs.unlinkSync(path.join(s.dir, `${SID}.wakeup`));
  await s.c.advance(2 * SETTLE_MS);
  assert.deepEqual(conv.sent, [], 'cleared by the tool');
  s.set({ setMinutesAgo: 10 });
  conv.userTurn();
  conv.endTurn();
  assert.equal(await s.wakeups.remove(SID), true);
  await s.c.advance(2 * SETTLE_MS);
  assert.deepEqual(conv.sent, [], 'removed from the map');
  assert.deepEqual(s.wakeups.list(SID), []);
  s.set({ setMinutesAgo: 10 });
  conv.userTurn();
  conv.endTurn();
  const gone = workplan.removePlan(SID, s.dir);
  assert.equal(gone.includes(`${SID}.wakeup`), true, 'deleting the conversation takes its wake-up with its plan');
  await s.c.advance(2 * SETTLE_MS);
  assert.deepEqual(conv.sent, []);
});

test('an expired one is deleted and not sent; one naming another session is not this conversation\'s', async () => {
  const s = setup();
  const conv = conversation();
  s.set({ setMinutesAgo: 8 * 24 * 60, days: 7 });
  s.turns.open(conv);
  await s.c.advance(SETTLE_MS);
  assert.deepEqual(conv.sent, []);
  assert.equal(fs.existsSync(path.join(s.dir, `${SID}.wakeup`)), false);
  s.set({ setMinutesAgo: 10, session: 'ses_someOtherConversation' });
  conv.userTurn();
  conv.endTurn();
  await s.c.advance(2 * SETTLE_MS);
  assert.deepEqual(conv.sent, []);
});

test('while another window holds the claim it is left to that window; a claim left behind is taken over once stale', async () => {
  const s = setup();
  const conv = conversation();
  s.set({ setMinutesAgo: 10 });
  const claimDir = path.join(s.dir, `${SID}.waking`);
  fs.mkdirSync(claimDir);
  /* Its age is told by the folder's time against the window's clock, the test's here. */
  const fresh = s.c.now() / 1000;
  fs.utimesSync(claimDir, fresh, fresh);
  s.turns.open(conv);
  await s.c.advance(SETTLE_MS);
  assert.deepEqual(conv.sent, []);
  const old = (s.c.now() - 2 * CLAIM_STALE_MS) / 1000;
  fs.utimesSync(claimDir, old, old);
  await s.c.advance(CLAIM_STALE_MS);
  assert.equal(conv.sent.length, 1);
  assert.equal(fs.existsSync(claimDir), false);
});

test('while wake-ups are off none is sent, paused or deleted, and the map says it is not armed', async () => {
  let on = false;
  const s = setup({ enabled: () => on });
  const conv = conversation();
  s.set({ setMinutesAgo: 10 });
  s.turns.open(conv);
  await s.c.advance(2 * SETTLE_MS);
  conv.userTurn();
  conv.endTurn('aborted');
  await s.c.advance(2 * SETTLE_MS);
  assert.deepEqual([conv.sent, s.woke()], [[], null]);
  assert.equal(s.c.pending(), 0);
  const [w] = s.wakeups.list(SID);
  assert.deepEqual([w.open, w.armed, w.prompt, w.everyMinutes], [true, false, 'Check the build.', 5]);
  on = true;
  s.wakeups.refresh();
  await s.c.advance(0);
  assert.equal(conv.sent.length, 1, 'turned on again, the due one goes');
});

test('onDidChange tells the map of a wake-up set in a turn, sent and removed', async () => {
  const s = setup();
  const conv = conversation();
  const heard = [];
  s.wakeups.onDidChange((ev) => heard.push(ev.sessionId));
  s.turns.open(conv);
  s.set({ setMinutesAgo: 10 });
  conv.userTurn();
  conv.endTurn();
  assert.equal(heard.length >= 1, true, 'set in the turn');
  const n = heard.length;
  await s.c.advance(SETTLE_MS);
  assert.equal(heard.length > n, true, 'sent');
  await s.wakeups.remove(SID);
  assert.equal(heard.every((id) => id === SID), true);
});
