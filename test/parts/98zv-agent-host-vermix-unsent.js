// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message a window of this build sent to a conversation of the conversation host, and kept as unsent because the
 * window let go of the conversation before the host's `received` reached it (chat/src/host/unsent.js), may be sent
 * again by a window of an earlier build, which drops the operation id it was kept with and sends it under one of its
 * own, as soon as it has attached. The host takes such a copy for the message it had (src/agent-host/host.js
 * keptCopy()): over twenty rounds of this build's window sending and closing and an earlier build's window sending the
 * copy, each message reaches the conversation once, and the copy is answered with the first one's end. The same words
 * reach it every time when they come twice from a window still showing the conversation, from another window while the
 * first still shows it, after the first sender let go well after the host had them, from a window that sent other
 * words first or that attached a while before; so do other words, and the same words with other attachments. The
 * windows here are bare connections to a real host with a stand-in engine (test/fake-host-engine.js); words and ids
 * are made up.
 */
const crypto = require('crypto');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createClient } = H('client.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000, step = 10) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const ROUNDS = 20;
  /* How soon after the host had a message its sender must let go, and how soon after attaching another window must
     send the copy, for the copy to count as that message. */
  const WITHIN = 400;
  const SENT = 1500;
  const base = tmp('host-vermix-unsent');
  const d = dirs(base);
  const fake = createFakeEngine();
  /* The host's clock: the time, except while a round below holds it still, so that the sender letting go and the copy
     coming count as at once whatever this machine's speed; the cases where they come too late wait in real time. */
  let frozen = null;
  const clock = () => (frozen !== null ? frozen : Date.now());
  const host = createHost({ d, version: 't', log: () => {}, now: clock, idleConversationMs: 60000, idleHostMs: 60000, keptWithinMs: WITHIN, keptSentMs: SENT,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    onExit: () => {} });
  const window = () => createClient({ d, version: 't', connectMs: 3000 });
  const op = () => crypto.randomBytes(8).toString('hex');
  const clients = [];
  try {
    await host.listen();
    const keeper = window();
    clients.push(keeper);
    await keeper.request('configure', { engines: {} });
    const rec = await keeper.request('createSession', { cwd: base, opts: {} });
    const reached = (text) => ((fake.records.get(rec.id) || {}).events || []).filter((e) => e.type === 'userMessage' && e.text === text).length;
    const settled = (text, n) => until(() => reached(text) >= n && !((fake.live.get(rec.id) || {}).status === 'working'));

    /* This build's window sends a message, the host has it, and the window closes at once: it kept the message. An
       earlier build's window opens the conversation and sends what was kept, under an id of its own. */
    let once = 0, answered = 0;
    for (let i = 1; i <= ROUNDS; i++) {
      const text = `Round ${i}: carry on with the plan.`;
      const extra = { files: [`/w/notes-${i}.md`] };
      const newer = window();
      clients.push(newer);
      await newer.request('attach', { key: rec.key });
      frozen = Date.now();
      newer.request('send', { key: rec.key, text, extra, op: op() }).catch(() => {});
      await until(() => reached(text) >= 1);
      newer.close();
      const older = window();
      clients.push(older);
      await older.request('attach', { key: rec.key });
      const r = await older.request('send', { key: rec.key, text, extra, op: op() });
      frozen = null;
      await settled(text, 1);
      await wait(30);
      if (reached(text) === 1) once++;
      if (r && r.end && r.end.type === 'turnEnd') answered++;
      older.close();
    }
    eq([once, answered], [ROUNDS, ROUNDS], `over ${ROUNDS} rounds of this build's window closing right after the host had its message and an earlier build's window sending the kept copy under another id, each message reaches the conversation once, and the copy is answered with the first one's end`);

    /* The same words twice from a window that still shows the conversation. */
    {
      const w = window();
      clients.push(w);
      await w.request('attach', { key: rec.key });
      const text = 'Yes, go ahead.';
      await w.request('send', { key: rec.key, text, extra: {}, op: op() });
      await w.request('send', { key: rec.key, text, extra: {}, op: op() });
      await settled(text, 2);
      eq(reached(text), 2, 'the same words sent twice by one window reach the conversation twice');
      w.close();
    }
    /* The same words from another window while the first still shows the conversation. */
    {
      const a = window(), b = window();
      clients.push(a, b);
      await a.request('attach', { key: rec.key });
      await b.request('attach', { key: rec.key });
      const text = 'Run the tests again.';
      await a.request('send', { key: rec.key, text, extra: {}, op: op() });
      await b.request('send', { key: rec.key, text, extra: {}, op: op() });
      await settled(text, 2);
      eq(reached(text), 2, 'the same words from a second window, while the first still shows the conversation, reach it twice');
      a.close();
      b.close();
    }
    /* A sender that let go well after the host had its message had the host's `received`, and kept nothing. */
    {
      const a = window();
      clients.push(a);
      await a.request('attach', { key: rec.key });
      const text = 'Check the build log.';
      await a.request('send', { key: rec.key, text, extra: {}, op: op() });
      await wait(WITHIN * 2);
      a.close();
      const b = window();
      clients.push(b);
      await b.request('attach', { key: rec.key });
      await b.request('send', { key: rec.key, text, extra: {}, op: op() });
      await settled(text, 2);
      eq(reached(text), 2, 'the same words after the first sender let go well after the host had them reach the conversation again');
      b.close();
    }
    /* A window that sent other words first, and one that attached a while before it sent the same words: each typed
       them, as a window sends what was kept as soon as it has attached. */
    for (const [what, first] of [['sent other words first', true], ['attached a while before', false]]) {
      const text = `Look at the diff (${what}).`;
      const a = window();
      clients.push(a);
      await a.request('attach', { key: rec.key });
      a.request('send', { key: rec.key, text, extra: {}, op: op() }).catch(() => {});
      await until(() => reached(text) >= 1);
      a.close();
      const b = window();
      clients.push(b);
      await b.request('attach', { key: rec.key });
      if (first) await b.request('send', { key: rec.key, text: `Something else (${what}).`, extra: {}, op: op() });
      else await wait(SENT + 300);
      await b.request('send', { key: rec.key, text, extra: {}, op: op() });
      await settled(text, 2);
      eq(reached(text), 2, `the same words from a window that ${what} reach the conversation again`);
      b.close();
    }
    /* Other words, and the same words with other attachments. */
    {
      const a = window();
      clients.push(a);
      await a.request('attach', { key: rec.key });
      a.request('send', { key: rec.key, text: 'First words.', extra: { files: ['/w/a.md'] }, op: op() }).catch(() => {});
      await until(() => reached('First words.') >= 1);
      a.close();
      const b = window();
      clients.push(b);
      await b.request('attach', { key: rec.key });
      await b.request('send', { key: rec.key, text: 'Other words.', extra: { files: ['/w/a.md'] }, op: op() });
      await b.request('send', { key: rec.key, text: 'First words.', extra: { files: ['/w/b.md'] }, op: op() });
      await settled('First words.', 2);
      eq([reached('Other words.'), reached('First words.')], [1, 2], 'other words, or the same words with other attachments, reach the conversation');
      b.close();
    }
  } finally {
    for (const c of clients) { try { c.close(); } catch (_) { /* closed */ } }
    await host.close();
  }
};
