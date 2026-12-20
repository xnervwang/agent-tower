// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/delivery-receipt.js for an Antigravity conversation, with scripted conversations. agy takes a message sent while
 * its turn runs into that turn: its engine shows the message at once with a clientId and gives a userMessageTaken of
 * that clientId once agy answers it (steerSignal), so the message is taken then, and from a view of such a conversation
 * without steerSignal as it shows; one the engine never sent is withdrawn, and is not taken. A message sent after the
 * running turn was stopped waits for the next turn and is shown without a clientId when that turn begins, and is taken
 * as agy begins on it (takenSignal), as one sent to an idle conversation is. Nothing is taken for being in a queue, as
 * OpenCode's is. Last, what Claude Code's and OpenCode's conversations answer while their turn runs is pinned as before.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const { receive } = require(path.join(root, 'src', 'delivery-receipt.js'));
  const T = { waitMs: 400, graceMs: 120, closeMs: 120 };
  const pass = () => new Promise((r) => setImmediate(r));
  const TEXT = 'From the lead: go on.';

  /* A conversation of `engine` whose send() is answered by the check: fire(ev) emits, end(ev) ends the send. */
  function scripted(engine, { status = 'idle', steerSignal = false, takenSignal = false } = {}) {
    const subs = new Set();
    let finish = null;
    const c = {
      engine, status,
      on(fn) { subs.add(fn); return () => subs.delete(fn); },
      fire(ev) { for (const fn of [...subs]) fn(ev); },
      send: () => new Promise((r) => { finish = r; }),
      end(ev) { if (finish) finish(ev); },
    };
    if (steerSignal) Object.defineProperty(c, 'steerSignal', { value: true, enumerable: true });
    if (takenSignal) Object.defineProperty(c, 'takenSignal', { value: true, enumerable: true });
    return c;
  }
  /* An Antigravity conversation as its engine gives it: both signals. */
  const agy = (status) => scripted('antigravity', { status, steerSignal: true, takenSignal: true });
  const hand = (c) => receive(c, () => c.send(TEXT), { engine: c.engine, text: TEXT, ...T });
  /* The userMessage of a message steered into the running turn, and of one that begins a turn. */
  const steered = (clientId) => ({ type: 'userMessage', text: TEXT, at: 1, messageId: clientId, ownId: true, clientId });
  const begins = (messageId) => ({ type: 'userMessage', text: TEXT, at: 1, messageId, ownId: true });

  /* ── Sent while the turn runs ── */
  {
    const c = agy('working');
    const r = hand(c);
    c.fire(steered('steer:a:1'));
    c.fire({ type: 'text', delta: 'still on the turn before' });
    await pass();
    const shown = r.decided;
    c.fire({ type: 'userMessageTaken', clientId: 'steer:a:2' });
    await pass();
    const other = r.decided;
    c.fire({ type: 'userMessageTaken', clientId: 'steer:a:1' });
    eq([shown, other, await r.result], [null, null, { taken: true, how: 'steered' }],
      'Antigravity: a message sent into the running turn is not taken as it shows, by the turn\'s own events or once agy took another message, '
        + 'but once agy took it (a userMessageTaken of its clientId)');
  }
  {
    const c = agy('working');
    const r = hand(c);
    c.fire(steered('steer:a:3'));
    await pass();
    c.end(null);
    await pass();
    c.fire({ type: 'userMessageWithdrawn', messageId: 'steer:a:3', reason: 'unsent' });
    eq(await r.result, { taken: false, reason: 'the conversation let the message go before it started on it' },
      'one the turn ended before sending, whose send() ends with null, is not taken');
  }
  {
    const view = scripted('antigravity', { status: 'working' });
    const rv = hand(view);
    view.fire(steered('steer:a:4'));
    const quiet = scripted('antigravity', { status: 'working', steerSignal: true, takenSignal: true });
    const rq = hand(quiet);
    eq([await rv.result, await rq.result], [{ taken: true, how: 'steered' }, { taken: true, how: 'waiting' }],
      'from a view of a working one without steerSignal it is taken as it shows; and one that shows nothing is not taken for being in a queue');
  }

  /* ── Sent after the running turn was stopped, and to an idle conversation ── */
  {
    const c = agy('working');
    const r = hand(c);
    c.fire(begins('sent:a:t2'));
    c.fire({ type: 'text', delta: 'the stopped turn winds down' });
    await pass();
    const shown = r.decided;
    c.fire({ type: 'userMessageTaken', messageId: 'sent:a:t2' });
    const idle = agy('idle');
    const ri = hand(idle);
    idle.fire(begins('sent:a:t3'));
    await pass();
    const idleShown = ri.decided;
    idle.fire({ type: 'userMessageTaken', messageId: 'sent:a:t3' });
    eq([shown, await r.result, idleShown, await ri.result], [null, { taken: true, how: 'taken' }, null, { taken: true, how: 'taken' }],
      'one shown with no clientId while the stopped turn winds down begins the next turn, and is taken as agy begins on it, as one sent to an idle one is');
  }

  /* ── Claude Code and OpenCode, as before ── */
  {
    const out = {};
    const run = async (name, c, fire) => { const r = hand(c); await fire(c, r); out[name] = await r.result; };
    await run('claudeHeld', scripted('claude', { status: 'working' }), (c) => c.fire({ ...begins('m1'), held: true }));
    await run('claudeWritten', scripted('claude', { status: 'working' }), (c) => c.fire(begins('m2')));
    await run('claudeTaken', scripted('claude', { status: 'working', takenSignal: true }), async (c) => {
      c.fire(begins('m3')); await pass(); c.fire({ type: 'userMessageTaken', messageId: 'm3' });
    });
    await run('claudeWaiting', scripted('claude', { status: 'working' }), () => {});
    await run('openQueued', scripted('opencode', { status: 'working' }), () => {});
    await run('openHeld', scripted('opencode', { status: 'working' }), (c) => c.fire({ ...begins('m4'), held: true }));
    await run('openShown', scripted('opencode', { status: 'working' }), (c) => c.fire(begins('m5')));
    await run('openAnswered', scripted('opencode', { status: 'working' }), (c) => { c.fire(begins('m6')); c.fire({ type: 'text', delta: 'on it' }); });
    await run('openTaken', scripted('opencode', { status: 'working', takenSignal: true }), async (c) => {
      c.fire(begins('m7')); await pass(); c.fire({ type: 'userMessageTaken', messageId: 'm7' });
    });
    await run('openIdleQuiet', scripted('opencode'), (c) => c.fire(begins('m8')));
    eq(out, { claudeHeld: { taken: true, how: 'held' }, claudeWritten: { taken: true, how: 'written' }, claudeTaken: { taken: true, how: 'taken' },
      claudeWaiting: { taken: true, how: 'waiting' }, openQueued: { taken: true, how: 'queued' }, openHeld: { taken: true, how: 'held' },
      openShown: { taken: true, how: 'waiting' }, openAnswered: { taken: true, how: 'answered' }, openTaken: { taken: true, how: 'taken' },
      openIdleQuiet: { taken: true, how: 'quiet' } },
    'a message to a Claude Code or an OpenCode conversation whose turn runs is taken as before: held, written, taken by its signal, '
      + 'queued, answered, or waiting');
  }
};
