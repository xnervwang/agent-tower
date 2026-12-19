// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation host asked to hand over to a newer build while a turn runs with a message queued behind it, the turn
 * ending as the host waits for it, with the fake engine of test/fake-host-engine.js in this process, each case on its
 * own set of folders (test/fake-host-queue.js). The engine is played as Codex's: it cannot leave its programs to the next host (no suspend()), a
 * message sent while a turn runs waits in the program's queue (a `queue` event lists it), and the program starts it as
 * a turn of its own a moment after the turn before it has ended, which the host hears only as that turn's turnStart:
 *
 *   - the queued message starts a turn as Codex starts one (its turnStart, then the queue read without it): the host
 *     hands over only once that turn has ended, and the message is answered once;
 *   - the queue read without the message comes back before its turnStart, as on a slow machine: the same;
 *   - a queue the user's stop paused starts nothing by itself: the host hands over at once;
 *   - a queued message whose turn does not start at all is waited for only so long (turnDueMs);
 *   - an engine that leaves its programs but drops the messages held behind its turn (suspendDropsHeld, as OpenCode's),
 *     whose conversation says when its program took a message (takenSignal): a held message taken up holds the
 *     hand-over until the program has taken it;
 *   - a host without the capability to wait for a queued message (a release before it): a window of a newer build asks
 *     it to hand over only once no conversation whose engine cannot leave its programs is busy.
 *
 * The moments are fixed by the checks: a turn is held until the check lets it end, and the turn that takes a queued
 * message starts by itself after it, as the program would.
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const { createQueueCase, HOLD } = require(path.join(root, 'test', 'fake-host-queue.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  /* What a send gave: nothing for a message sent, null for one dropped, else the turn's end. */
  const what = (end) => (typeof end === 'string' ? end : end === undefined ? 'sent' : end === null ? 'dropped' : end.type);
  const OLD = 1000;
  const NEW = 2000;

  const setUp = (name, options) => createQueueCase({ root, tmp, wait }, name, options);

  /* A held turn in host h1 of build b1 with message `words` queued behind it, a newer build asking h1 to hand over. */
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

  /* ── The queued message starts its turn as Codex starts one ── */
  for (const listFirst of [false, true]) {
    const label = listFirst ? 'the queue read without the queued message comes back before its turn starts' : 'the queued message\'s turn starts as Codex starts it';
    const k = setUp(listFirst ? 'queued-list-first' : 'queued-started', { listFirst, startMs: listFirst ? 40 : 0 });
    try {
      const s = await queuedBehind(k, 'the queued words');
      eq(s.asked, { yielding: false }, `${label}: while a turn of an engine that cannot leave its programs runs with a message queued behind it, a newer build's request has the host wait`);
      k.convOf(s.h1, s.c.id).endHeld();
      const heldEnd = await late(s.held, 3000);
      const queuedEnd = await late(s.queued, 5000);
      await until(() => s.h1.exited, 5000);
      eq([what(heldEnd), what(queuedEnd), k.counts.queuedStarted, k.counts.queuedAnswered, k.counts.queuedCut], ['turnEnd', 'turnEnd', 1, 1, 0],
        `${label}: the turn ends, and the turn the program starts for the queued message runs to its end, answered once, before the host goes`);
      eq(s.h1.exited === true, true, `${label}: then the host hands over`);
    } catch (e) {
      bad(`${label}: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }

  /* ── A queue the user's stop paused starts nothing: the host hands over at once ── */
  {
    const k = setUp('queued-paused');
    try {
      const s = await queuedBehind(k, 'the paused words');
      eq(s.asked, { yielding: false }, 'a paused queue: the host waits while the turn runs');
      k.convOf(s.h1, s.c.id).abort();
      await until(() => s.h1.exited, 3000);
      eq([s.h1.exited === true, k.counts.queuedStarted], [true, 0], 'once the user stops the turn and its queue waits paused, the host hands over, with nothing started');
    } catch (e) {
      bad(`a paused queue at a hand-over: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }

  /* ── A queued message whose turn never starts is waited for only so long ── */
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

  /* ── suspendDropsHeld, with takenSignal: a held message taken up holds until its program took it ── */
  {
    const k = setUp('held-taken-up', { suspends: true, dropsHeld: true, taken: true, holdsBack: true, replyMs: 2000 });
    try {
      const s = await queuedBehind(k, 'the held words');
      eq(s.asked, { yielding: false }, 'a message held behind the turn of an engine whose suspend() drops it: the host waits');
      const conv = k.convOf(s.h1, s.c.id);
      conv.endHeld();
      await until(() => k.counts.queuedStarted === 1, 3000);
      await wait(150);
      eq([s.h1.exited || false, k.counts.suspended], [false, 0], 'its program takes the message up for the next turn, without saying yet that it took it: the host still waits');
      conv.giveTaken();
      await until(() => s.h1.exited, 3000);
      eq([s.h1.exited === true, k.counts.suspended], [true, 1], 'once the program took it, the host hands over and suspends its engine');
    } catch (e) {
      bad(`a held message taken up at a hand-over: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }

  /* ── A host without the capability: the newer window asks it only once no such conversation is busy ── */
  {
    const k = setUp('older-host', { capabilities: ['yield'] });
    try {
      const s = await queuedBehind(k, 'the words for an older host', { ask: false });
      const w2 = k.window('b2', 200, NEW, { oldYieldCheckMs: 100 });
      await w2.listSessions();
      await wait(400);
      const asked = k.logs.filter((l) => /asks the host to hand over/.test(l)).length;
      eq([asked, s.h1.exited || false], [0, false], 'a window of a newer build does not ask a host that lacks the capability to hand over while a turn of an engine that cannot leave its programs runs');
      k.convOf(s.h1, s.c.id).endHeld();
      const queuedEnd = await late(s.queued, 5000);
      await until(() => s.h1.exited, 5000);
      eq([what(queuedEnd), k.counts.queuedAnswered, k.counts.queuedCut, s.h1.exited === true], ['turnEnd', 1, 0, true],
        'once that turn and the one its queued message started are over, the window asks, and the host hands over with the message answered once');
    } catch (e) {
      bad(`an older host with a queued message: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }
};
