// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation host is asked to hand over to a newer build while a turn runs with a message queued behind it, and the
 * turn ends while the host waits for it. The checks use the fake engine of test/fake-host-engine.js in this process,
 * each case with its own set of folders from test/fake-host-queue.js. The fake engine behaves like Codex's: it cannot
 * leave its programs to the next host (no suspend()), a message sent while a turn runs waits in the program's queue (a
 * `queue` event lists it), and the program starts it as a new turn a moment after the running turn ends; the host
 * learns of it only from that turn's turnStart:
 *
 *   - the queued message's turn starts in Codex's order (its turnStart, then the queue read without it): the host hands
 *     over only once that turn has ended, and the message is answered once;
 *   - the queue read without the message comes back before its turnStart, as on a slow machine: the same;
 *   - a queue paused by the user's stop starts nothing by itself: the host hands over at once;
 *   - the host waits at most turnDueMs for the turn of a queued message to start;
 *   - an engine that leaves its programs but drops the messages held behind its turn (suspendDropsHeld, as OpenCode's),
 *     whose conversation reports when its program has taken a message (takenSignal): the hand-over waits until the
 *     program says it has taken a held message;
 *   - a host without the capability to wait for a queued message (an older release): a window of a newer build asks it
 *     to hand over only once every conversation whose engine cannot leave its programs is idle;
 *   - such a host lists the conversation as idle between the end of a turn and the turn its program then starts for the
 *     message queued behind it, and would hand over in that moment once asked. The window does not ask then: with its
 *     own message it waits for that message's turn, and with another window's it waits until the conversation has
 *     stayed idle a while; with its own message in a queue the user's stop paused, it asks after oldYieldDueMs, as long
 *     as a host waits for such a turn.
 *
 * A turn is held until the check lets it end; the turn that takes a queued message then starts by itself, as the
 * program would start it.
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const { createQueueCase, HOLD } = require(path.join(root, 'test', 'fake-host-queue.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  /* Names a send's result: undefined for a message sent, null for one dropped, otherwise the turn's end. */
  const what = (end) => (typeof end === 'string' ? end : end === undefined ? 'sent' : end === null ? 'dropped' : end.type);
  const OLD = 1000;
  const NEW = 2000;

  const setUp = (name, options) => createQueueCase({ root, tmp, wait }, name, options);

  /* Sets up a held turn in host h1 of build b1, with message `words` queued behind it, and a newer build asking h1 to
     hand over. */
  async function queuedBehind(k, words, { ask = true } = {}) {
    const h1 = k.makeHost('b1', OLD);
    await h1.listen();
    const w1 = k.window('b1', 100, OLD);
    const c = await w1.createSession(k.base, {});
    await c.history();
    const key = `opencode:${c.id}`;
    const held = c.send(HOLD);
    await until(() => h1.busy(key));
    const queued = c.send(words);
    await until(() => k.logs.some((l) => /took a message \((queued|held)\)/.test(l)));
    const asked = ask ? await k.askOver() : null;
    return { h1, w1, c, key, held, queued, asked };
  }
  const late = (p, ms) => Promise.race([p, wait(ms).then(() => 'unanswered')]);

  /* ── Codex's order: the turnStart, then the queue read without the message ── */
  for (const listFirst of [false, true]) {
    const label = listFirst ? 'the queue read without the queued message comes back before its turn starts' : 'the queued message\'s turn starts in Codex\'s order';
    const k = setUp(listFirst ? 'queued-list-first' : 'queued-started', { listFirst, startMs: listFirst ? 40 : 0 });
    try {
      const s = await queuedBehind(k, 'the queued words');
      eq(s.asked, { yielding: false }, `${label}: a newer build's request makes the host wait while the turn runs with a message queued`);
      k.convOf(s.h1, s.c.id).endHeld();
      const heldEnd = await late(s.held, 3000);
      const queuedEnd = await late(s.queued, 5000);
      await until(() => s.h1.exited, 5000);
      eq([what(heldEnd), what(queuedEnd), k.counts.queuedStarted, k.counts.queuedAnswered, k.counts.queuedCut], ['turnEnd', 'turnEnd', 1, 1, 0],
        `${label}: the queued message's turn ends and is answered once before the host exits`);
      eq(s.h1.exited === true, true, `${label}: then the host hands over`);
    } catch (e) {
      bad(`${label}: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }

  /* ── A queue paused by the user's stop ── */
  {
    const k = setUp('queued-paused');
    try {
      const s = await queuedBehind(k, 'the paused words');
      eq(s.asked, { yielding: false }, 'a paused queue: the host waits while the turn runs');
      k.convOf(s.h1, s.c.id).abort();
      /* The host hands over at once; the conversation's dispose() answers the queued send with null, as Codex's does, so
         the host does not wait its ANSWERS_WAIT_MS (3 s) for that answer before it closes, which it would say it does. */
      await until(() => s.h1.exited, 5000);
      const waited = k.logs.some((l) => /writing the answers to \d+ send\(s\) of the windows before closing/.test(l));
      const queuedEnd = await late(s.queued, 2000);
      eq([s.h1.exited === true, k.counts.queuedStarted, waited, what(queuedEnd)], [true, 0, false, 'sent'],
        'once the user stops the turn, the host hands over at once, nothing starts, and the queued send is answered');
    } catch (e) {
      bad(`a paused queue at a hand-over: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }

  /* ── A queued message whose turn never starts ── */
  {
    const k = setUp('queued-never', { noStart: true, turnDueMs: 400 });
    try {
      const s = await queuedBehind(k, 'the words that never start');
      const at = Date.now();
      k.convOf(s.h1, s.c.id).endHeld();
      await until(() => s.h1.exited, 5000);
      const took = Date.now() - at;
      eq([s.h1.exited === true, took >= 300], [true, true], 'with no turn starting for a queued message, the host waits for it a while and then hands over');
    } catch (e) {
      bad(`a queued message that never starts: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }

  /* ── An engine with suspendDropsHeld and takenSignal ── */
  {
    /* The turn that takes the held message answers only once the check lets it (holdsReply). */
    const k = setUp('held-taken-up', { suspends: true, dropsHeld: true, taken: true, holdsBack: true, holdsReply: true });
    try {
      const s = await queuedBehind(k, 'the held words');
      eq(s.asked, { yielding: false }, 'a message held behind the turn of an engine whose suspend() drops it: the host waits');
      const conv = k.convOf(s.h1, s.c.id);
      conv.endHeld();
      await until(() => k.counts.queuedStarted === 1, 3000);
      await wait(150);
      eq([s.h1.exited || false, k.counts.suspended], [false, 0], 'the program has taken the message for the next turn but not yet reported it: the host still waits');
      conv.giveTaken();
      conv.endOwn();
      await late(s.queued, 5000);
      await until(() => s.h1.exited, 5000);
      eq([s.h1.exited === true, k.counts.suspended], [true, 1], 'once the program took it, the host hands over and suspends its engine');
    } catch (e) {
      bad(`a held message taken up at a hand-over: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }

  /* ── A host without the capability ── */
  {
    const k = setUp('older-host', { capabilities: ['yield'] });
    try {
      const s = await queuedBehind(k, 'the words for an older host', { ask: false });
      const w2 = k.window('b2', 200, NEW, { oldYieldCheckMs: 100, oldYieldSettleMs: 300 });
      await w2.listSessions();
      await wait(400);
      const asked = k.logs.filter((l) => /asks the host to hand over/.test(l)).length;
      eq([asked, s.h1.exited || false], [0, false], 'a newer window does not ask such a host to hand over while an engine that cannot leave its programs has a turn running');
      k.convOf(s.h1, s.c.id).endHeld();
      const queuedEnd = await late(s.queued, 5000);
      await until(() => s.h1.exited, 5000);
      eq([what(queuedEnd), k.counts.queuedAnswered, k.counts.queuedCut, s.h1.exited === true], ['turnEnd', 1, 0, true],
        'once both turns are over, the window asks, and the host hands over with the message answered once');
    } catch (e) {
      bad(`an older host with a queued message: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }

  /* ── An older host in the gap before a queued message's turn ── */
  const asks = (k) => k.logs.filter((l) => /asks the host to hand over/.test(l)).length;
  /* A turn held in older host h1 of build b1, a window w2 of a newer build that watches it with the waits set in
     `looks` (oldYieldCheckMs, oldYieldSettleMs, oldYieldDueMs), and message `words` queued behind the turn from w2's
     page (`own`) or from the older window w1's. */
  async function olderHostQueue(k, words, own, looks) {
    const h1 = k.makeHost('b1', OLD);
    await h1.listen();
    const w1 = k.window('b1', 100, OLD);
    const c1 = await w1.createSession(k.base, {});
    await c1.history();
    const key = `opencode:${c1.id}`;
    const held = c1.send(HOLD);
    await until(() => h1.busy(key));
    const w2 = k.window('b2', 200, NEW, looks);
    await w2.listSessions();
    let from = c1;
    if (own) { from = await w2.session(c1.id); await from.history(); }
    const queued = from.send(words);
    await until(() => k.logs.some((l) => /took a message \(queued\)/.test(l)));
    return { h1, c1, held, queued };
  }
  for (const own of [true, false]) {
    const label = own ? 'the window\'s own queued message' : 'another window\'s queued message';
    /* The queued turn starts 600 ms after the previous turn ends; the window looks every 40 ms. With its
       own message it waits for that message's turn even when the wait for the conversation to stay idle is shorter.
       With another window's message the window's clock stands still from the end of the turn until the queued turn has
       started, so that the gap is shorter than the window's wait however slow this machine is. */
    const k = setUp(own ? 'older-gap-own' : 'older-gap-other', { capabilities: ['yield'], startMs: 600 });
    let frozen = null;
    const clock = () => (frozen !== null ? frozen : Date.now());
    try {
      const s = await olderHostQueue(k, `the words in the gap (${own ? 'own' : 'other'})`, own, { oldYieldCheckMs: 40, oldYieldSettleMs: own ? 100 : 1000, now: clock });
      eq(asks(k), 0, `${label}: the window does not ask the older host while the turn ahead of the message runs`);
      if (!own) frozen = Date.now();
      k.convOf(s.h1, s.c1.id).endHeld();
      await until(() => k.counts.queuedStarted === 1, 3000);
      eq([k.counts.queuedStarted, asks(k), s.h1.exited || false], [1, 0, false],
        `${label}: in the gap before the queued message's turn, the window does not ask the older host to hand over`);
      frozen = null;
      const queuedEnd = await late(s.queued, 5000);
      await until(() => s.h1.exited, 5000);
      eq([what(queuedEnd), k.counts.queuedAnswered, k.counts.queuedCut, asks(k), s.h1.exited === true], ['turnEnd', 1, 0, 1, true],
        `${label}: once the queued message's turn is over and the conversation stays idle, the window asks and the host hands over`);
    } catch (e) {
      bad(`an older host between two turns, ${label}: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }
  {
    const k = setUp('older-paused-own', { capabilities: ['yield'] });
    try {
      const s = await olderHostQueue(k, 'the paused words of the window', true, { oldYieldCheckMs: 40, oldYieldSettleMs: 100, oldYieldDueMs: 800 });
      const at = Date.now();
      k.convOf(s.h1, s.c1.id).abort();
      await until(() => asks(k) > 0, 4000);
      const took = Date.now() - at;
      await until(() => s.h1.exited, 5000);
      eq([took >= 700, s.h1.exited === true, k.counts.queuedStarted], [true, true, 0],
        'the window\'s own message in a queue the user\'s stop paused: the window asks the older host once it has waited oldYieldDueMs, and the host hands over');
    } catch (e) {
      bad(`an older host with a paused queue: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }
};
