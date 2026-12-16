// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host's letGo, around the end of a conversation's background work: the program may begin a turn of
 * its own for that end a moment later (Claude Code tells the model that a background command ended in a turn it begins
 * milliseconds after the command's end), so the host keeps the conversation for letGoSettleMs after the end before it
 * lets go of it. A turn begun meanwhile is let go of as any turn is: at once, its program finishing it, where the
 * engine's conversation leaves it to its program (leavesTurn()) and runs tools without asking (runsUnasked(), which
 * every conversation here says). Work that ended while a turn ran counts from that
 * turn's end. One asked about during that time is let go of later. Against the scripted engine of
 * test/fake-host-engine.js, made-up ids.
 */
const path = require('path');

const SETTLE_MS = 3000;

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const base = tmp('host-let-go-settle');
  const d = dirs(base);
  const fake = createFakeEngine();
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 60000, idleHostMs: 60000, letGoSettleMs: SETTLE_MS,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    onExit: () => {} });
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
  const ask = (method, params) => remote.askHost(method, { d, params });
  const listed = async (id) => ((await ask('conversations')) || []).filter((r) => r.id === id).map((r) => ({ state: r.state, attached: r.attached }));
  /* The conversation's status when the host disposed it: 'working' when it left a turn to its program. */
  const watchDispose = (conv) => {
    const was = conv.dispose;
    conv.dispose = (...a) => { if (conv.disposedAs === undefined) conv.disposedAs = conv.status; return was.apply(conv, a); };
  };
  /* A conversation of the host that ran `text` (to its end unless `running`), that no window shows any more, and that
     runs a command in the background. */
  const left = async (text, { running = false, leaves = () => true } = {}) => {
    const c = await w.createSession(base, {});
    await c.history();
    const turn = c.send(text);
    const id = c.id;
    const conv = await until(() => fake.live.get(id) || null);
    conv.leavesTurn = () => leaves();
    conv.runsUnasked = () => true;
    watchDispose(conv);
    if (running) { turn.catch(() => {}); await until(() => conv.status !== 'idle'); } else await turn;
    fake.emitTo(id, { type: 'background', id: 'cmd1', kind: 'command', status: 'running', title: 'sleep 150', at: Date.now() });
    fake.emitTo(id, { type: 'pending', items: [{ kind: 'command', label: 'sleep 150' }] });
    c.dispose();
    await until(async () => { const l = await listed(id); return l.length === 1 && l[0].attached === 0; });
    return { id, conv };
  };
  const workEnds = (id) => {
    fake.emitTo(id, { type: 'background', id: 'cmd1', kind: 'command', status: 'done', outcome: 'completed', title: 'sleep 150', at: Date.now() });
    fake.emitTo(id, { type: 'pending', items: [] });
  };
  /* The turn the program begins of its own for the end of the command. */
  const ownTurn = (id, conv) => {
    conv.status = 'working';
    fake.emitTo(id, { type: 'turnStart', turnId: `own-${id}`, at: Date.now(), unsolicited: true, origin: 'task-notification' });
    fake.emitTo(id, { type: 'userMessage', text: 'The command sleep 150 completed.', at: Date.now(), synthetic: true, origin: 'task-notification' });
  };
  try {
    await host.listen();

    const one = await left('hello');
    eq([await listed(one.id), await ask('letGo', { id: one.id })], [[{ state: 'background', attached: 0 }], { outcome: 'later', state: 'background' }],
      'a conversation that runs a command in the background is let go of later');
    workEnds(one.id);
    await wait(50);
    eq([one.conv.disposed, await listed(one.id)], [false, [{ state: 'stopped', attached: 0 }]],
      'once the command has ended, the host keeps it a moment longer, for a turn its program may begin for that end');
    ownTurn(one.id, one.conv);
    const oneGone = await until(async () => (await listed(one.id)).length === 0);
    eq([oneGone, one.conv.disposed, one.conv.disposedAs], [true, true, 'working'],
      'and the turn the program begins then is left to its program as the host lets go of it, not cut off before it begins');

    const two = await left('hello');
    workEnds(two.id);
    eq(await ask('letGo', { id: two.id }), { outcome: 'later', state: 'background' },
      'one asked about just after its background work ended is let go of later, as one whose work goes on');
    await wait(Math.round(SETTLE_MS / 3));
    eq([two.conv.disposed, await listed(two.id)], [false, [{ state: 'stopped', attached: 0 }]], 'and is kept while its program may still begin a turn');
    const twoGone = await until(async () => (await listed(two.id)).length === 0, SETTLE_MS * 4);
    eq([twoGone, two.conv.disposed, two.conv.disposedAs], [true, true, 'idle'], 'and with no turn begun, it is let go of once that time is over');

    let leaves = false;
    const three = await left('stream 40', { running: true, leaves: () => leaves });
    eq(await ask('letGo', { id: three.id }), { outcome: 'later', state: 'working' }, 'one that runs a turn its conversation cannot leave, and a command, is let go of later');
    workEnds(three.id);
    await until(() => three.conv.status === 'idle', 8000);
    await wait(50);
    eq([three.conv.disposed, (await listed(three.id)).map((r) => r.state)], [false, ['stopped']],
      'a command that ended while the turn ran keeps it, once the turn has ended, for the turn its program begins for that end');
    leaves = true;
    ownTurn(three.id, three.conv);
    const threeGone = await until(async () => (await listed(three.id)).length === 0);
    eq([threeGone, three.conv.disposedAs], [true, 'working'], 'which the host leaves to its program as it lets go');
  } finally {
    await w.dispose();
    await host.close();
  }
};
