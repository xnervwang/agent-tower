// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window that runs its conversations itself asks the conversation host to let go of one it has open (letGo), and reads
 * it meanwhile (peek). One that does nothing and that no window shows is closed at once, its engine's conversation
 * disposed. One that a window shows stays. One that runs a turn is closed once the turn has ended, the turn running to
 * its end; one that waits for an answer stays open while it waits. One that a window attaches to before it is idle
 * stays open. One the host does not have is not open there.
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
  const base = tmp('host-let-go');
  const d = dirs(base);
  const fake = createFakeEngine();
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 60000, idleHostMs: 60000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    onExit: () => {} });
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
  const ask = (method, params) => remote.askHost(method, { d, params });
  const listed = async (id) => ((await ask('conversations')) || []).filter((r) => r.id === id).map((r) => ({ state: r.state, attached: r.attached }));
  /* A conversation of the host that has done `text` and that no window shows any more. */
  const left = async (text, { ended = true } = {}) => {
    const c = await w.createSession(base, {});
    await c.history();
    const turn = c.send(text);
    if (ended) await turn; else turn.catch(() => {});
    const id = c.id;
    c.dispose();
    await until(async () => { const l = await listed(id); return l.length === 1 && l[0].attached === 0; });
    /* A turn the engine holds until the check lets it go on (fake.release()). */
    if (text === 'hold') await until(() => fake.holding(id));
    return id;
  };
  try {
    await host.listen();

    const quiet = await left('hello');
    const peeked = await ask('peek', { id: quiet });
    eq([peeked && peeked.state, peeked && peeked.events.some((e) => e.type === 'text' && /you said hello/.test(e.delta))], ['stopped', true],
      'peek gives a conversation the host has open, its events so far and what it does');
    eq(await ask('letGo', { id: quiet }), { outcome: 'released' }, 'a conversation that does nothing and that no window shows is let go of at once');
    eq([await listed(quiet), fake.live.has(quiet), await ask('peek', { id: quiet })], [[], false, null], 'the host has it no longer, and its engine\'s conversation is disposed');

    const shown = await w.createSession(base, {});
    await shown.history();
    await shown.send('hello');
    eq([await ask('letGo', { id: shown.id }), await listed(shown.id)], [{ outcome: 'shown' }, [{ state: 'stopped', attached: 1 }]], 'one that a window shows is not let go of');
    shown.dispose();

    const running = await left('hold', { ended: false });
    const asked = await ask('letGo', { id: running });
    eq(asked, { outcome: 'later', state: 'working' }, 'one that runs a turn is let go of later, the answer saying what it does');
    fake.release(running);
    const gone = await until(async () => (await listed(running)).length === 0, 8000);
    const events = (fake.records.get(running) || {}).events || [];
    eq([gone, events.filter((e) => e.type === 'text').map((e) => e.delta), events.filter((e) => e.type === 'turnEnd').map((e) => e.reason), fake.live.has(running)], [true, ['working on it'], ['endTurn'], false],
      'and once its turn has run to its end, the host has it no longer');

    const waiting = await left('ask', { ended: false });
    eq(await ask('letGo', { id: waiting }), { outcome: 'later', state: 'waiting' }, 'one that waits for an answer is let go of later');
    await wait(300);
    eq(await listed(waiting), [{ state: 'waiting', attached: 0 }], 'and stays open while it waits');

    const kept = await left('hold', { ended: false });
    eq((await ask('letGo', { id: kept })).outcome, 'later', 'another one running a turn');
    const back = await w.session(kept, {});
    await back.history();
    fake.release(kept);
    await until(async () => { const l = await listed(kept); return l.length === 1 && l[0].state === 'stopped' ? l : null; }, 8000);
    await wait(300);
    eq(await listed(kept), [{ state: 'stopped', attached: 1 }], 'a window that attaches before its turn ends keeps it open');
    back.dispose();

    eq(await ask('letGo', { id: 'ses_nothere' }), { outcome: 'notOpen' }, 'one the host does not have is not open there');
  } finally {
    await w.dispose();
    await host.close();
  }
};
