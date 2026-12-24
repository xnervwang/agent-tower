// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host's letGo for a conversation whose turn, running when a window asks, comes to ask for a
 * permission afterwards: the host keeps the turn, and the prompt is answered through the host, under the key peek
 * gives, by a window that does not attach to the conversation (chat/src/host/host-let-go.js answer()). The turn goes on
 * with that answer to its end, and the host lets go of the conversation then; an answer that comes after that fails
 * as `notOpen`. A question is answered the same way. Against the scripted engine of test/fake-host-engine.js, made-up ids; the
 * turn runs until the check lets it go on to ask ("holdask"), and each wait is for the host's answer or its list.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const base = tmp('host-let-go-asks');
  const d = dirs(base);
  const fake = createFakeEngine();
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 60000, idleHostMs: 60000, letGoSettleMs: 200,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    onExit: () => {} });
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
  const ask = (method, params) => remote.askHost(method, { d, params });
  const listed = async (id) => ((await ask('conversations')) || []).filter((r) => r.id === id).map((r) => ({ state: r.state, attached: r.attached }));
  /* A conversation of the host that runs `text` and that no window shows any more. */
  const left = async (text) => {
    const c = await w.createSession(base, {});
    await c.history();
    c.send(text).catch(() => {});
    const id = c.id;
    const conv = await until(() => fake.live.get(id) || null);
    await until(() => conv.status !== 'idle');
    c.dispose();
    await until(async () => { const l = await listed(id); return l.length === 1 && l[0].attached === 0; });
    if (text === 'holdask') await until(() => fake.holding(id));
    return { id, conv };
  };
  const texts = (id) => ((fake.records.get(id) || {}).events || []).filter((e) => e.type === 'text');
  /* The prompts of `kind` among `events` with no settling event after them. */
  const open = (events, kind) => (Array.isArray(events) ? events : []).filter((e) => e.type === kind && !events.some((x) => x.type === `${kind}Settled` && x.requestId === e.requestId));
  const waitsFor = (id) => until(async () => { const l = await listed(id); return l.length === 1 && l[0].state === 'waiting' ? l : null; }, 5000);
  try {
    await host.listen();

    const asking = await left('holdask');
    eq([await listed(asking.id), await ask('letGo', { id: asking.id })], [[{ state: 'working', attached: 0 }], { outcome: 'later', state: 'working' }],
      'a conversation whose turn runs when a window asks is let go of later');
    fake.release(asking.id);
    eq([await waitsFor(asking.id), asking.conv.disposed], [[{ state: 'waiting', attached: 0 }], false], 'and the host keeps the turn, which comes to ask for a permission there');
    const seen = await ask('peek', { id: asking.id });
    const prompt = open(seen && seen.events, 'permission');
    eq([seen && seen.key, seen && seen.state, prompt.length], [`opencode:${asking.id}`, 'waiting', 1], 'peek gives the key to answer it by, and the prompt that waits among its events');
    const answered = prompt.length ? await ask('respondPermission', { key: seen.key, requestId: prompt[0].requestId, decision: 'allow' }) : null;
    eq(answered, true, 'a window that does not attach to it answers the prompt through the host');
    const gone = await until(async () => (await listed(asking.id)).length === 0, 5000);
    eq([gone, asking.conv.disposed, texts(asking.id).some((e) => e.delta === 'allowed'), fake.answers.filter((a) => a.id === asking.id).map((a) => a.decision)],
      [true, true, true, ['allow']], 'the turn goes on with that answer to its end, and the host lets go of the conversation then');
    const late = prompt.length ? await ask('respondPermission', { key: seen.key, requestId: prompt[0].requestId, decision: 'deny' }).then(() => 'answered', (e) => (e && e.code) || 'failed') : null;
    eq(late, 'notOpen', 'an answer that comes once the host has let go of it fails as notOpen');

    const form = await left('askform');
    eq(await ask('letGo', { id: form.id }), { outcome: 'later', state: 'waiting' }, 'one whose turn waits for a question is let go of later');
    const q = await ask('peek', { id: form.id });
    const question = open(q && q.events, 'question');
    const said = question.length ? await ask('respondQuestion', { key: q.key, requestId: question[0].requestId, answer: { action: 'accept', content: { db: 'sqlite' } } }) : null;
    const formGone = await until(async () => (await listed(form.id)).length === 0, 5000);
    eq([said, formGone, texts(form.id).some((e) => e.delta === 'answered')], [true, true, true],
      'its question is answered through the host the same way, and the host lets go of it once the turn has ended');
  } finally {
    await w.dispose();
    await host.close();
  }
};
