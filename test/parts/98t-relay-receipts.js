// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/delivery-receipt.js: whether a conversation took a message handed to it, from what it does next, with scripted
 * conversations of each agent. Then the conversation host's deliver() (module-api.js) answering from the receipt, and a
 * message a window that went away had handed on through the host found there rather than sent twice.
 */
const path = require('path');

module.exports = async ({ eq, root, wait }) => {
  const { receive, outcomeOf, sameText } = require(path.join(root, 'src', 'delivery-receipt.js'));
  const { createModuleApi } = require(path.join(root, 'src', 'agent-host', 'module-api.js'));
  const T = { waitMs: 400, graceMs: 120, closeMs: 120 };

  /* A conversation whose send() is answered by the check: fire(ev) emits, end(ev) ends the send. */
  function scripted(engine, { status = 'idle', queued = null } = {}) {
    const subs = new Set();
    let finish = null;
    const c = {
      engine, status,
      on(fn) { subs.add(fn); return () => subs.delete(fn); },
      fire(ev) { for (const fn of [...subs]) fn(ev); },
      send: () => new Promise((r) => { finish = r; }),
      end(ev) { if (finish) finish(ev); },
      listeners: () => subs.size,
    };
    if (queued) c.queued = queued;
    return c;
  }
  const hand = (c, text = 'From the lead: go on.', o = {}) => receive(c, () => c.send(text), { engine: c.engine, text, ...T, ...o });
  const msg = (text = 'From the lead: go on.', extra = {}) => ({ type: 'userMessage', text, at: 1, ...extra });

  /* ── Claude Code, whose engine does not say when its program takes a message (no takenSignal) ── */
  {
    const c = scripted('claude', { status: 'working' });
    const r = hand(c);
    c.fire(msg('From the lead:\n go on.', { messageId: 'm1', held: true }));
    eq(await r.result, { taken: true, how: 'held' }, 'Claude Code: the userMessage its engine gives as it writes the message to the program during a turn, held, says it was taken, white space aside');
    eq(c.listeners(), 0, 'and the receipt stops listening once it knows');
  }
  {
    const c = scripted('claude');
    const r = hand(c);
    c.fire({ type: 'turnStart', turnId: 't1', at: 1 });
    c.fire(msg());
    eq(await r.result, { taken: true, how: 'written' },
      'a message that begins a turn is taken as its engine writes it to the program, which hands it to the next process when this one exits before taking it');
  }
  {
    const c = scripted('claude');
    const r = hand(c);
    c.fire(msg());
    await new Promise((resolve) => setImmediate(resolve));
    c.end(null);
    eq([await r.result, await r.done], [{ taken: true, how: 'written' }, { taken: true, how: 'written' }],
      'and its send() ending with nothing after that, as when the host hands over and leaves the program to run it, does not undo it');
  }
  {
    const c = scripted('claude');
    const r = hand(c);
    c.fire(msg());
    c.end({ type: 'turnEnd', turnId: 't1', reason: 'error', at: 2, error: { kind: 'exited', message: 'Claude Code is not running.' } });
    eq(await r.result, { taken: false, reason: 'the conversation could not start on it: Claude Code is not running.' },
      'one whose turn ends in an error as it is written (the program was gone) is not taken, and the error is the reason');
  }
  {
    const c = scripted('claude');
    const r = hand(c);
    c.fire({ type: 'turnStart', turnId: 't1', at: 1 });
    c.fire({ type: 'userMessageWithdrawn', messageId: 'm9', reason: 'unsent' });
    c.end({ type: 'turnEnd', turnId: 't1', reason: 'error', at: 2, error: { kind: 'notFound', message: 'Claude Code was not found.' } });
    eq((await r.result).taken, false, 'a program that could not start: its turn ends in an error and the message is not taken');
  }
  {
    const c = scripted('claude', { status: 'working' });
    const r = hand(c);
    c.fire(msg('From the lead: go on.', { messageId: 'm2' }));
    c.fire({ type: 'userMessageWithdrawn', messageId: 'm2', reason: 'unsent' });
    eq(await r.result, { taken: false, reason: 'the conversation was let go before it started on the message' }, 'a withdrawal of its message before anything took it says it was not taken');
  }
  {
    const c = scripted('claude');
    const r = hand(c);
    r.cancel('the conversation host stopped before the conversation started on it');
    eq(await r.result, { taken: false, reason: 'the conversation host stopped before the conversation started on it' },
      'let go of before its engine wrote the message, it is not taken, at once, for the reason given');
  }
  {
    const c = scripted('claude');
    const r = hand(c);
    r.cancel('its tab was closed', { unsure: true });
    eq(await r.result, { taken: false, unsure: true, reason: 'its tab was closed' }, 'a window that lets go of a view of a conversation running elsewhere does not know: unsure');
    eq(outcomeOf(await r.result), { outcome: 'uncertain', reason: 'its tab was closed' }, "which deliver() answers as 'uncertain'");
  }
  {
    const c = scripted('claude');
    const r = hand(c);
    r.cancel('the window closed', { unsure: true });
    c.end(null);
    eq(await r.result, { taken: false, unsure: true, reason: 'the window closed' },
      'nor when its send() then ends with nothing, as it does when the window closes its connection after the message went to the host');
  }
  {
    const c = scripted('claude');
    const r = hand(c);
    r.cancel('the window closed', { unsure: true });
    c.end({ type: 'turnEnd', turnId: 't1', reason: 'error', at: 2, error: { kind: 'exited', message: 'Claude Code exited on SIGKILL.' } });
    eq(await r.result, { taken: false, reason: 'the window closed' }, 'while one that ends in an error then was not taken');
  }
  {
    const c = scripted('claude', { queued: () => [{ messageId: 'q1', text: 'other' }, { messageId: 'q2', text: 'From the lead: go on.' }] });
    const r = hand(c);
    c.fire({ type: 'queue', messageIds: ['q1', 'q2'] });
    eq(await r.result, { taken: true, how: 'queued' }, 'a queue its program keeps that lists the message (read through queued()) says it was taken');
  }

  /* ── Claude Code, whose engine says when its program takes a message that begins a turn (takenSignal) ── */
  {
    const pass = () => new Promise((resolve) => setImmediate(resolve));
    const signalling = () => { const c = scripted('claude'); c.takenSignal = true; return c; };
    {
      const c = signalling();
      const r = hand(c);
      c.fire(msg('From the lead: go on.', { messageId: 'm1', at: 5 }));
      await pass();
      const before = r.decided;
      c.fire({ type: 'userMessageTaken', messageId: 'm1' });
      eq([before, await r.result], [null, { taken: true, how: 'taken' }],
        "a message that begins a turn is not taken as it is written, but at the engine's userMessageTaken of its messageId, as the program takes it");
    }
    {
      const c = signalling();
      const r = hand(c);
      c.fire(msg('From the lead: go on.', { messageId: 'm1', at: 5 }));
      await pass();
      c.fire(msg('From the lead: go on.', { messageId: 'm1', at: 5 }));
      c.fire({ type: 'userMessageTaken', messageId: 'm9' });
      await pass();
      eq(r.decided, null, 'its userMessage given again, or a userMessageTaken of another message, is not that');
      r.cancel('done looking', { unsure: true });
    }
    {
      const c = signalling();
      const r = hand(c);
      c.fire(msg('From the lead: go on.', { messageId: 'm1' }));
      await pass();
      c.end({ type: 'turnEnd', turnId: 't1', reason: 'error', at: 2, error: { kind: 'exited', message: 'Claude Code exited with code 1.' } });
      eq(await r.result, { taken: false, reason: 'the conversation could not start on it: Claude Code exited with code 1.' },
        'one whose turn ends in an error before that (two processes in a row exited without taking it) is not taken, and the error is the reason');
    }
    {
      const c = signalling();
      const r = hand(c);
      c.fire(msg('From the lead: go on.', { messageId: 'm1' }));
      await pass();
      c.fire({ type: 'userMessageWithdrawn', messageId: 'm1', reason: 'unsent' });
      c.end({ type: 'turnEnd', turnId: 't1', reason: 'error', at: 2, error: { kind: 'notStarted', message: 'OpenCode did not start: no such session' } });
      eq(await r.result, { taken: false, reason: 'the conversation could not start on it: OpenCode did not start: no such session' },
        'withdrawn as unsent before its turn ends (the engine gives the message back as no program took it), the end that follows gives the reason');
    }
    {
      const c = signalling();
      const r = hand(c);
      c.fire(msg('From the lead: go on.', { messageId: 'm1' }));
      await pass();
      c.fire({ type: 'userMessageWithdrawn', messageId: 'm1', reason: 'unsent' });
      eq(await r.result, { taken: false, reason: 'the conversation was let go before it started on the message' }, 'and with no end after it, the withdrawal says it was not taken');
    }
    {
      const c = signalling();
      const r = hand(c);
      c.fire(msg('From the lead: go on.', { messageId: 'm1' }));
      await pass();
      c.end({ type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 2 });
      eq(await r.result, { taken: false, reason: 'the conversation was stopped before it started on the message' }, 'as is one whose turn was stopped before that');
    }
    {
      const c = signalling();
      const r = hand(c);
      c.fire(msg('From the lead: go on.', { messageId: 'm1' }));
      await pass();
      c.end(null);
      eq(await r.result, { taken: true, how: 'left' },
        'one whose send() ends with nothing before that, as when the host hands over and leaves the program to run it, is taken');
    }
    {
      const c = signalling();
      const r = hand(c);
      c.fire(msg('From the lead: go on.', { messageId: 'm1' }));
      r.cancel('the window closed', { unsure: true });
      c.end(null);
      eq(await r.result, { taken: false, unsure: true, reason: 'the window closed' },
        'and a window that let go of a view of it before that does not know, its send() ending with nothing or not');
    }
    {
      const c = signalling();
      c.status = 'working';
      const r = hand(c);
      c.fire(msg('From the lead: go on.', { messageId: 'm2', held: true }));
      eq(await r.result, { taken: true, how: 'held' }, 'one written during a turn is taken as it is written, held, as before');
    }
    {
      const c = signalling();
      c.unsent = () => [{ text: 'From the lead: go on.', running: true }];
      const r = hand(c);
      c.fire(msg('From the lead: go on.', { messageId: 'm1' }));
      await pass();
      r.cancel('the conversation host stopped before the conversation started on it', { stopping: true, now: true });
      eq(await r.result, { taken: false, reason: 'the conversation host stopped before the conversation started on it' },
        'let go of for the next host while its engine lists it as never written to a program (unsent(): the program exited before taking it and no next process had it yet), it is not taken, for whoever sends it again');
    }
    {
      const c = signalling();
      c.unsent = () => [];
      const r = hand(c);
      c.fire(msg('From the lead: go on.', { messageId: 'm1' }));
      await pass();
      r.cancel('the conversation host stopped before the conversation started on it', { stopping: true, now: true });
      eq(await r.result, { taken: false, unsure: true, reason: 'the conversation host stopped before the conversation started on it' },
        'one it does not list is not known either way');
    }
  }

  /* ── Codex ── */
  {
    const c = scripted('codex', { status: 'working' });
    const r = hand(c);
    c.fire(msg());
    eq(await r.result, { taken: true, how: 'steered' }, 'Codex: a message to a working conversation is steered into its turn');
  }
  {
    const c = scripted('codex');
    const r = hand(c);
    c.fire(msg());
    c.fire({ type: 'turnStart', turnId: 'c1', at: 1 });
    eq(await r.result, { taken: true, how: 'started' }, 'to an idle one it is taken once Codex begins the turn');
  }
  {
    const c = scripted('codex');
    const r = hand(c);
    c.fire(msg());
    c.end({ type: 'turnEnd', turnId: '', reason: 'error', at: 2, error: { kind: 'unavailable', message: 'codex app-server exited (SIGKILL)' } });
    eq(await r.result, { taken: false, reason: 'the conversation could not start on it: codex app-server exited (SIGKILL)' }, 'and not when its app-server exited as it came');
  }
  {
    const c = scripted('codex');
    const r = hand(c);
    c.fire(msg());
    r.cancel('the conversation host let go of it');
    eq(await r.result, { taken: true, how: 'handed' }, 'let go of after it showed the message, a Codex conversation has handed it to the app-server, which goes on');
  }
  {
    const c = scripted('codex');
    const r = hand(c);
    c.fire(msg());
    r.cancel('the conversation host stopped', { stopping: true });
    eq(await r.result, { taken: false, unsure: true, reason: 'the conversation host stopped' }, 'but not when the programs stop with the host: unsure');
  }
  {
    const c = scripted('codex', { status: 'working' });
    const r = hand(c, 'Queue this one.');
    c.fire({ type: 'queue', items: [{ id: 'x', text: 'Queue this one.', mine: true }] });
    eq(await r.result, { taken: true, how: 'queued' }, "a queue event of Codex's that lists it says it was taken");
  }

  /* ── OpenCode ── */
  {
    const c = scripted('opencode');
    const r = hand(c);
    c.fire({ type: 'turnStart', turnId: 'o1', at: 1 });
    c.fire(msg());
    c.end({ type: 'turnEnd', turnId: 'o1', reason: 'aborted', at: 2 });
    eq(await r.result, { taken: false, reason: 'the conversation was stopped before it started on the message' }, 'OpenCode: a turn stopped before OpenCode answered did not take it');
  }
  {
    const c = scripted('opencode');
    const r = hand(c);
    c.fire(msg());
    c.fire({ type: 'reasoning', delta: '...' });
    eq(await r.result, { taken: true, how: 'answered' }, 'one OpenCode answers is taken');
  }
  {
    const c = scripted('opencode', { status: 'working' });
    const r = hand(c);
    eq(await r.result, { taken: true, how: 'queued' }, 'one sent while its turn runs waits in its queue for the next turn: taken after the grace, with nothing against it');
  }
  {
    const c = scripted('opencode', { status: 'working' });
    const r = hand(c);
    c.end(null);
    eq((await r.result).taken, false, 'unless the conversation drops it first');
  }
  {
    const c = scripted('opencode');
    const r = hand(c);
    r.cancel('the conversation host let go of it', { now: true });
    eq(await r.result, { taken: false, reason: 'the conversation host let go of it' }, 'let go of for the next host (its object dropped), it is not taken, at once');
  }

  /* ── Any agent ── */
  {
    const c = scripted('claude', { status: 'working' });
    const r = hand(c);
    const t0 = Date.now();
    eq([await r.result, Date.now() - t0 >= T.waitMs - 20], [{ taken: true, how: 'waiting' }, true], 'with no sign either way by waitMs the conversation keeps it: taken, waiting');
    c.end({ type: 'turnEnd', turnId: 't3', reason: 'endTurn', at: 3 });
    eq(await r.done, { taken: true, how: 'ran' }, 'and `done` waits on until its turn ran');
  }
  {
    const c = scripted('claude');
    const r = hand(c);
    c.fire(msg('From the lead: go on.', { synthetic: true }));
    c.end(null);
    eq(await r.result, { taken: false, reason: 'the conversation let the message go before it started on it' }, 'a synthetic userMessage is not the message; a send that ends with nothing did not take it');
  }
  {
    const c = scripted('opencode');
    const r = receive(c, () => Promise.resolve(), { engine: 'opencode', text: 'x', ...T });
    eq(await r.result, { taken: true, how: 'sent' }, 'a send that ends with nothing at all, not even null, gives no receipt: taken as sent, as before receipts');
  }
  {
    const c = scripted('claude');
    const r = receive(c, () => { throw new Error('the conversation is closed'); }, { engine: 'claude', text: 'x', ...T });
    eq(await r.result, { taken: false, reason: 'the conversation could not start on it: the conversation is closed' }, 'a send that throws did not take it');
  }
  eq([outcomeOf({ taken: true, how: 'held' }), outcomeOf(undefined), outcomeOf(3), outcomeOf({ taken: false, reason: 'gone' })],
    [{ outcome: 'submitted' }, { outcome: 'submitted' }, { outcome: 'submitted' }, { outcome: 'notReceived', reason: 'gone' }],
    'the answers: taken is submitted, as is a send that gives no receipt; not taken is notReceived with its reason');
  eq([sameText('a  b\n', 'ab'), sameText('a', 'b')], [true, false], 'texts are the same message whatever their white space');

  /* ── The host's deliver() ── */
  {
    const id = '7c000000-0000-4000-8000-0000000000d1';
    const conv = scripted('claude');
    const rec = { key: `claude:${id}`, id, engine: 'claude', conv, clients: new Set(), handed: [], handedSeq: 0 };
    let handedNow = null;
    const inner = { records: new Map([[rec.key, rec]]), backend: () => null, stateOf: () => 'stopped', log: () => {}, actions: { run: async () => ({ outcome: 'noWindow' }) },
      send: () => { throw new Error('send() is not used when hand() is there'); },
      hand: (key, text) => { handedNow = receive(conv, () => conv.send(text), { engine: 'claude', text, ...T }); return handedNow; } };
    const { api } = createModuleApi(inner);
    const p = api.deliver(rec.key, 'Run the tests.');
    await wait(10);
    conv.end({ type: 'turnEnd', turnId: 't1', reason: 'error', at: 1, error: { kind: 'exited', message: 'Claude Code exited with code 3.' } });
    eq(await p, { outcome: 'notReceived', reason: 'the conversation could not start on it: Claude Code exited with code 3.' },
      "deliver() answers from the conversation's receipt: a program that stopped as the message came gives notReceived, with why");

    /* A window that shows it went away while it delivered, after it had handed the message on through the host. */
    rec.clients.add('page');
    const sent = [];
    inner.hand = (key, text) => { sent.push(text); return receive(conv, () => conv.send(text), { engine: 'claude', text, ...T }); };
    inner.actions.run = async () => {
      const got = receive(conv, () => new Promise(() => {}), { engine: 'claude', text: 'Run the tests.', ...T });
      rec.handed.push({ seq: ++rec.handedSeq, text: 'Run the tests.', got });
      conv.fire(msg('Run the tests.', { messageId: 'w1', held: true }));
      return { outcome: 'notHere', reason: 'that window went away' };
    };
    eq([await api.deliver(rec.key, 'Run the tests.'), sent], [{ outcome: 'submitted', reason: '' }, []],
      'a window that went away after it handed the message on through the host: the host finds it there and answers from it, sending nothing again');
  }
};
