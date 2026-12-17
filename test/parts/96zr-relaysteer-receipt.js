// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/delivery-receipt.js for a Codex conversation, with scripted conversations: a message steered into the running turn
 * of one whose steerSignal is true is taken once its engine says Codex took it there (a userMessageTaken of its
 * clientId), not as it shows; and a send() that ends with a turnEnd saying Codex has the message (`kept`), or that this is
 * not known (`unsure`), answers so. Each ends with what a message Codex did not get still answers: not taken.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const { receive, outcomeOf } = require(path.join(root, 'src', 'delivery-receipt.js'));
  const T = { waitMs: 400, graceMs: 120, closeMs: 120 };
  const pass = () => new Promise((r) => setImmediate(r));
  const TEXT = 'From the lead: go on.';

  /* A Codex conversation whose send() is answered by the check: fire(ev) emits, end(ev) ends the send. */
  function scripted({ status = 'idle', steerSignal = true } = {}) {
    const subs = new Set();
    let finish = null;
    const c = {
      engine: 'codex', status,
      on(fn) { subs.add(fn); return () => subs.delete(fn); },
      fire(ev) { for (const fn of [...subs]) fn(ev); },
      send: () => new Promise((r) => { finish = r; }),
      end(ev) { if (finish) finish(ev); },
    };
    if (steerSignal) Object.defineProperty(c, 'steerSignal', { value: true, enumerable: true });
    return c;
  }
  const hand = (c) => receive(c, () => c.send(TEXT), { engine: 'codex', text: TEXT, ...T });
  const shown = (clientId = 'c1') => ({ type: 'userMessage', text: TEXT, at: 1, clientId });

  /* ── Steered into the running turn ── */
  {
    const c = scripted({ status: 'working' });
    const r = hand(c);
    c.fire(shown());
    c.fire({ type: 'text', delta: 'still working on the turn before' });
    await pass();
    eq(r.decided, null, 'Codex with steerSignal: a message steered into the running turn is not taken as it shows, nor by the turn\'s own events');
    c.fire({ type: 'userMessageTaken', clientId: 'c2' });
    await pass();
    eq(r.decided, null, 'nor once Codex took another message into the turn');
    c.fire({ type: 'userMessageTaken', clientId: 'c1' });
    eq(await r.result, { taken: true, how: 'steered' }, 'it is taken once Codex took it into the turn (a userMessageTaken of its clientId)');
  }
  {
    const c = scripted({ status: 'working' });
    const r = hand(c);
    c.fire(shown());
    await pass();
    r.cancel('the conversation host stopped before the conversation started on it', { stopping: true });
    eq(await r.result, { taken: false, unsure: true, reason: 'the conversation host stopped before the conversation started on it' },
      'shown, and the host stopping before Codex answered its turn/steer, with send() giving no end: neither taken nor not taken');
  }
  {
    const c = scripted({ status: 'working' });
    const r = hand(c);
    c.fire(shown());
    await pass();
    r.cancel('the conversation host stopped before the conversation started on it', { stopping: true });
    c.end({ type: 'turnEnd', turnId: '', reason: 'error', at: 2, error: { kind: 'unavailable', message: 'The Codex engine has been closed' } });
    eq(outcomeOf(await r.result), { outcome: 'notReceived', reason: 'the conversation host stopped before the conversation started on it' },
      'and not received when its send() then ends in an error: the engine closed before the turn/steer went out');
  }
  {
    const c = scripted({ status: 'working' });
    const r = hand(c);
    c.fire(shown());
    c.fire({ type: 'turnStart', turnId: 't2', at: 2 });
    eq(await r.result, { taken: true, how: 'started' }, 'one Codex would not take into the turn is taken once a turn starts for it');
  }
  {
    const c = scripted({ status: 'working' });
    const r = hand(c);
    c.fire(shown());
    c.fire({ type: 'queue', items: [{ id: 'q1', text: TEXT, mine: true }] });
    eq(await r.result, { taken: true, how: 'queued' }, 'or once Codex\'s queue lists it');
  }
  {
    const c = scripted({ status: 'working', steerSignal: false });
    const r = hand(c);
    c.fire(shown());
    eq(await r.result, { taken: true, how: 'steered' }, 'a working Codex conversation without steerSignal (a window\'s view of one) is taken as it shows the message, as before');
  }

  /* ── send() ending with what the engine knows of the message ── */
  {
    const c = scripted();
    const r = hand(c);
    c.fire(shown());
    c.end({ type: 'turnEnd', turnId: '', reason: 'error', at: 2, kept: true,
      error: { kind: 'unavailable', message: 'Codex recorded the message, but its app-server exited before it answered (codex app-server exited (code 0)); it is not sent again' } });
    eq(await r.result, { taken: true, how: 'kept' }, 'a send() that ends in an error that says Codex has the message (kept) is taken');
  }
  {
    const c = scripted();
    const r = hand(c);
    c.fire(shown());
    c.end({ type: 'turnEnd', turnId: '', reason: 'error', at: 2, unsure: true, error: { kind: 'unavailable', message: 'whether it recorded the message is not known' } });
    eq(await r.result, { taken: false, unsure: true, reason: 'it is not known whether the conversation took the message: whether it recorded the message is not known' },
      'one that says whether Codex has it is not known (unsure) is neither, with the reason');
  }
  {
    const c = scripted();
    const r = hand(c);
    c.fire(shown());
    c.end({ type: 'turnEnd', turnId: '', reason: 'error', at: 2, error: { kind: 'unavailable', message: 'the thread is busy' } });
    eq(await r.result, { taken: false, reason: 'the conversation could not start on it: the thread is busy' }, 'and one that says neither is not taken, as before');
  }
};
