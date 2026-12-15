// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's messages wait for the work plan hooks' trust question, which its opening does not
 * (src/host/codex-turn-gate.js): send() and sendNotice() each await the gate before reaching the conversation, and go
 * on when it rejects; the other calls are left as they are; the trust's reading of config.toml is waited for until it
 * settles, or for at most its time limit.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { gateTurns, createTrustReload, GATED } = require('../../src/host/codex-turn-gate');

const later = () => { let resolve; let reject; const p = new Promise((a, b) => { resolve = a; reject = b; }); return { p, resolve, reject }; };
const tick = () => new Promise((r) => setImmediate(r));

test('send and sendNotice wait for the gate; other calls do not', async () => {
  const calls = [];
  const conv = {
    send: async (text, extra) => { calls.push(['send', text, extra]); return 'sent'; },
    sendNotice: async (text) => { calls.push(['sendNotice', text]); return null; },
    editMessage: async (id, text) => { calls.push(['editMessage', id, text]); return 'edited'; },
    abort: () => { calls.push(['abort']); },
  };
  const gate = later();
  assert.equal(gateTurns(conv, () => gate.p), conv, 'it returns the conversation it wrapped');
  const sending = conv.send('hello', { images: [] });
  const noticing = conv.sendNotice('note');
  assert.equal(await conv.editMessage('m1', 'again'), 'edited', 'a call that is not gated goes at once');
  conv.abort();
  await tick();
  assert.deepEqual(calls, [['editMessage', 'm1', 'again'], ['abort']], 'nothing is sent while the gate is open');
  gate.resolve();
  assert.deepEqual([await sending, await noticing], ['sent', null], 'once it resolves, both go on with their answers');
  assert.deepEqual(calls.slice(2), [['send', 'hello', { images: [] }], ['sendNotice', 'note']], 'with the arguments they were given');
  assert.deepEqual([...GATED], ['send', 'sendNotice']);
});

test('a gate that rejects does not keep the message back, and a missing call is not added', async () => {
  const sent = [];
  const conv = { send: async (text) => { sent.push(text); return 'ok'; } };
  gateTurns(conv, () => Promise.reject(new Error('the dialog failed')));
  assert.equal(await conv.send('hi'), 'ok');
  assert.deepEqual(sent, ['hi']);
  assert.equal('sendNotice' in conv, false, 'a conversation without sendNotice gets none');
});

test('the trust reload is waited for until it settles, or for at most its time limit', async () => {
  const first = later();
  const tr = createTrustReload(() => first.p, { ms: 5000 });
  let done = false;
  const waiting = tr.settled().then(() => { done = true; });
  await tick();
  assert.equal(done, true, 'with no reload started, nothing is waited for');
  await waiting;
  tr.run();
  done = false;
  const waiting2 = tr.settled().then(() => { done = true; });
  await tick();
  assert.equal(done, false, 'a reload under way is waited for');
  first.reject(new Error('no app-server'));
  await waiting2;
  assert.equal(done, true, 'and its failure ends the wait');

  const slow = createTrustReload(() => new Promise(() => {}), { ms: 50 });
  slow.run();
  const t0 = Date.now();
  await slow.settled();
  assert.ok(Date.now() - t0 < 2000, 'a reload that never ends is waited for at most the time limit');
});
