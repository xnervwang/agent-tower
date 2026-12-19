// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The messages a conversation host that hands over to a newer build carries to the next host (src/agent-host/carried.js),
 * with the fake engine of test/fake-host-queue.js played as Codex's (no suspend(), a queue its program starts by
 * itself), in this process:
 *
 *   - fateOf() reads what a conversation's record says became of a carried message: answered, cut off before it
 *     answered, cut off after it began to answer, failed, followed by another message, in the queue, missing, or not
 *     known for a queue that could not be read; an earlier message of the same words is not taken for it;
 *   - a host whose queued message's turn does not start within turnDueMs hands over and carries the message; the next
 *     host sends it again, once, and a window that sends it again gets the end of that turn;
 *   - a message the user stopped after it was handed is not carried;
 *   - the next host goes on with a turn its record shows cut off: resumed where the conversation can resume it, else
 *     the message sent again, once; one the record shows answered, or begun to answer with no resume, is left as it is;
 *   - what an earlier host carried two minutes or more before is not gone on with, nor is a record that shows a turn
 *     cut off with nothing carried (a host before carried.json).
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const carried = require(path.join(root, 'src', 'agent-host', 'carried.js'));
  const remote = require(path.join(root, 'src', 'agent-host', 'remote.js'));
  const { createQueueCase, HOLD } = require(path.join(root, 'test', 'fake-host-queue.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const OLD = 1000;
  const NEW = 2000;

  /* ── fateOf() ── */
  {
    const T = 1797000000000;
    const u = (text, at, more = {}) => ({ type: 'userMessage', text, at, ...more });
    const end = (reason) => ({ type: 'turnEnd', turnId: 't', reason, at: T + 9000 });
    const m = { text: 'the words', at: T };
    const cases = [
      [[u('the words', T + 500), { type: 'text', delta: 'ok' }, end('endTurn')], 'answered'],
      [[u('the  words', T - 900), end('aborted')], 'cut'],
      [[u('the words', T + 500)], 'cut'],
      [[u('the words', T + 500), { type: 'text', delta: 'half' }, end('aborted')], 'partial'],
      [[u('the words', T + 500), end('error')], 'failed'],
      [[u('the words', T + 500), end('aborted'), u('something else', T + 9500)], 'later'],
      [[u('the words', T - 60000), end('endTurn')], 'missing'],
      [[u('the words', T + 500, { synthetic: true })], 'missing'],
      [[u('the words', 0), end('aborted')], 'cut'],
      [[u('the words', 0), end('aborted'), u('later words', 0)], 'unsure'],
    ];
    eq(cases.map(([evs]) => carried.fateOf(evs, m)), cases.map(([, f]) => f),
      'fateOf: answered, cut off before an answer or with no end, begun to answer, failed, followed by another message, an earlier message of the same words or a synthetic one not taken for it, one with no time only as the last and not known otherwise');
    eq([carried.fateOf([], m, { queued: ['the words'] }), carried.fateOf([], m, { queued: [] }), carried.fateOf([], m, { queued: null })], ['queued', 'missing', 'unsure'],
      'fateOf: not in the record, in the queue, in neither, or with a queue that could not be read');
  }

  /* ── take(): stale and well-formed ── */
  {
    const d = { run: tmp('carried-take') };
    const now = Date.now();
    carried.write(d, { at: now - carried.CARRY_MAX_MS - 1000, conversations: [{ key: 'k', engine: 'opencode', id: 'ses_x', cwd: '/w', messages: [{ text: 'a', at: now - 200000 }] }] });
    const old = carried.take(d, now);
    eq([!!old && old.stale === true, old && old.count, carried.exists(d)], [true, 1, false], 'take(): a file from more than two minutes ago is stale, and taken all the same');
    carried.write(d, { at: now - 1000, from: 'b1', to: 'b2', conversations: [{ key: 'k', engine: 'opencode', id: 'ses_x', cwd: '/w', messages: [{ text: 'a', at: now - 5000, op: 'op1', extra: { images: [] } }] }] });
    const got = carried.take(d, now);
    eq([got && got.stale, got && got.count, got && got.conversations[0].messages[0], carried.take(d, now)], [undefined, 1, { text: 'a', at: now - 5000, extra: { images: [] }, op: 'op1' }, null],
      'take(): a recent one gives its messages once');
    eq(carried.write(d, { at: now, conversations: [{ id: 'ses_y', messages: [] }] }), false, 'write(): nothing to carry writes no file');
  }

  /* A held turn in host h1 with message `words` queued behind it. */
  async function queuedBehind(k, words) {
    const h1 = k.makeHost('b1', OLD);
    await h1.listen();
    const w1 = k.window('b1', 100, OLD);
    const c = await w1.createSession(k.base, {});
    await c.history();
    const key = `opencode:${c.id}`;
    const held = c.send(HOLD);
    await until(() => h1.busy(key));
    const queued = c.send(words);
    await until(() => k.logs.some((l) => /took a message \(queued\)/.test(l)));
    return { h1, w1, c, key, held, queued };
  }
  const said = (k, id, text) => k.fake.records.get(id).events.filter((e) => e.type === 'userMessage' && e.text === text).length;
  const answered = (k, id, text) => k.fake.records.get(id).events.filter((e) => e.type === 'text' && e.delta === `you said ${text}`).length;

  /* ── A queued message whose turn does not start: carried, sent again once by the next host ── */
  {
    const k = setUpCase('carry-missing', { noStart: true, turnDueMs: 300 });
    try {
      const s = await queuedBehind(k, 'the carried words');
      eq(await k.askOver(), { yielding: false }, 'a carried message: the host waits while the turn runs');
      k.convOf(s.h1, s.c.id).endHeld();
      await until(() => s.h1.exited, 5000);
      eq([s.h1.exited === true, k.logs.some((l) => /left 1 message\(s\) of 1 conversation\(s\) that no turn had answered/.test(l)), carried.exists(k.d)], [true, true, true],
        'its turn not started within turnDueMs, the host hands over, carrying the message it took that no turn answered');
      const h2 = k.makeHost('b2', NEW);
      await h2.listen();
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      await until(() => answered(k, s.c.id, 'the carried words') >= 1, 5000);
      await wait(300);
      eq([said(k, s.c.id, 'the carried words'), answered(k, s.c.id, 'the carried words'), carried.exists(k.d)], [1, 1, false],
        'the next host finds it nowhere in the record and sends it again, once, and it is answered once');
      eq(k.logs.some((l) => /a message an earlier host carried over never reached the conversation; it is sent again/.test(l)), true, 'the next host says so in its log, without the words');
      eq(k.logs.some((l) => l.includes('the carried words')), false, 'neither host writes the message\'s words into its log');
    } catch (e) {
      bad(`a carried message sent again: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }

  /* ── The user's stop after the message was handed: nothing carried ── */
  {
    const k = setUpCase('carry-stopped', { noStart: true, turnDueMs: 300 });
    try {
      const s = await queuedBehind(k, 'the stopped words');
      eq(await k.askOver(), { yielding: false }, 'a stopped turn: the host waits while it runs');
      s.c.abort();
      await until(() => s.h1.exited, 5000);
      eq([s.h1.exited === true, k.logs.some((l) => /that no turn had answered/.test(l)), carried.exists(k.d)], [true, false, false],
        'the user stops the turn (its queue waits paused): the host hands over and carries nothing of what was handed before the stop');
    } catch (e) {
      bad(`a stopped turn at a hand-over: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }

  /* The next host of case `k` on a record whose events are `events`, with `messages` carried `ago` ms before (none
     when `messages` is null); what the record holds after it went on. */
  async function nextHost(k, events, messages, { ago = 1000, words = 'the cut words' } = {}) {
    const conv = await k.fake.engine.createSession(k.base);
    const id = conv.id;
    conv.dispose();
    k.fake.records.get(id).events.push(...events);
    if (messages) carried.write(k.d, { at: Date.now() - ago, from: 'b1', to: 'b2', conversations: [{ key: `opencode:${id}`, engine: 'opencode', id, cwd: k.base, messages }] });
    const h2 = k.makeHost('b2', NEW);
    await h2.listen();
    const w2 = k.window('b2', 200, NEW);
    await w2.listSessions();
    await until(() => !!h2.records.get(`opencode:${id}`) || !messages, 3000);
    await wait(500);
    return { id, h2, w2, said: said(k, id, words), answered: answered(k, id, words), resumed: k.counts.resumed };
  }
  const cutAt = Date.now() - 3000;
  const cutTurn = [{ type: 'turnStart', turnId: 'q1', at: cutAt }, { type: 'userMessage', text: 'the cut words', at: cutAt }, { type: 'turnEnd', turnId: 'q1', reason: 'aborted', at: cutAt + 100 }];
  const carriedCut = [{ text: 'the cut words', at: cutAt - 500, op: 'op-cut' }];

  /* ── A turn the record shows cut off: sent again where it cannot be resumed ── */
  {
    const k = setUpCase('carry-cut');
    try {
      const r = await nextHost(k, cutTurn, carriedCut);
      eq([r.said, r.answered], [2, 1], 'a turn the record shows cut off with the program, before it answered: the next host sends the message again, once, and it is answered once');
      const again = await Promise.race([remote.askHost('send', { d: k.d, params: { key: `opencode:${r.id}`, text: 'the cut words', op: 'op-cut', again: true } }), wait(3000).then(() => 'unanswered')]);
      eq([again && again.end && again.end.type, again && again.taken, said(k, r.id, 'the cut words')], ['turnEnd', true, 2],
        'a window that sends it again under its operation id gets that turn\'s end, and nothing is sent');
    } catch (e) {
      bad(`a cut turn sent again: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }

  /* ── The same, where the conversation can resume the turn: resumed, not sent again ── */
  {
    const k = setUpCase('carry-resume', { resumes: true });
    try {
      const r = await nextHost(k, cutTurn, carriedCut);
      eq([r.said, r.resumed], [1, 1], 'where the conversation can resume the turn it is resumed, once, and the message is not sent again');
    } catch (e) {
      bad(`a cut turn resumed: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }

  /* ── Left as they are: answered, begun to answer with no resume, stale, nothing carried ── */
  {
    const answeredTurn = [{ type: 'turnStart', turnId: 'q1', at: cutAt }, { type: 'userMessage', text: 'the cut words', at: cutAt }, { type: 'text', delta: 'done' },
      { type: 'turnEnd', turnId: 'q1', reason: 'endTurn', at: cutAt + 100 }];
    const partialTurn = [{ type: 'turnStart', turnId: 'q1', at: cutAt }, { type: 'userMessage', text: 'the cut words', at: cutAt }, { type: 'text', delta: 'half of it' },
      { type: 'turnEnd', turnId: 'q1', reason: 'aborted', at: cutAt + 100 }];
    for (const [name, events, messages, opts, why] of [
      ['carry-answered', answeredTurn, carriedCut, {}, 'one the record shows answered'],
      ['carry-partial', partialTurn, carriedCut, {}, 'one cut off after it began to answer, which the conversation cannot resume'],
      ['carry-stale', cutTurn, carriedCut, { ago: carried.CARRY_MAX_MS + 5000 }, 'one carried more than two minutes before'],
      ['carry-none', cutTurn, null, {}, 'a turn cut off with nothing carried, as a host before carried.json leaves it'],
    ]) {
      const k = setUpCase(name);
      try {
        const r = await nextHost(k, events, messages, opts);
        eq([r.said, k.counts.resumed], [1, 0], `${why} is left as it is: nothing sent, nothing resumed`);
      } catch (e) {
        bad(`${why}: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
      } finally { await k.tearDown(); }
    }
  }

  function setUpCase(name, options) { return createQueueCase({ root, tmp, wait }, name, options); }
};
