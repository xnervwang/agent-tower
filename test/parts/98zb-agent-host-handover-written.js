// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The restart command while a Claude Code conversation's message is written to its program and not yet taken by it
 * (takenSignal: no userMessageTaken has come): the next host knows the message, so the window's second try gets the end
 * of the turn the program runs, not an answer that it is over; the message reaches the engine once. The host's log
 * says that the message came, with its length and not its words, that the next host had it already, and how long the
 * requests waited for what the host before left. In temporary folders, with the fake engine of
 * test/fake-host-engine.js standing for Claude Code's.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const background = require(path.join(root, 'chat', 'src', 'host', 'background.js'));
  /* Polls f until it gives a truthy value, or gives its last value after `ms`, which only ends a run that hangs. */
  const until = async (f, ms = 30000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const rb = tmp('handover-written');
  const rd = dirs(rb);
  const fr = createFakeEngine();
  /* Its conversations say when their program takes a message, as Claude Code's do; this fake never does. */
  fr.engine.takenSignal = true;
  const sent = [];
  const counted = (conv) => {
    if (conv.counted) return conv;
    conv.counted = true;
    conv.engine = 'claude';
    const send = conv.send;
    conv.send = (...a) => { sent.push(a[0]); return send(...a); };
    return conv;
  };
  const create = fr.engine.createSession;
  fr.engine.createSession = async (...a) => counted(await create(...a));
  const reopen = fr.engine.session;
  fr.engine.session = async (...a) => counted(await reopen(...a));
  fr.engine.suspend = async () => {};
  /* The next host takes the conversation on only once the check lets it, so that the window's requests wait for it. */
  let letAdopt = () => {};
  const adoptGate = new Promise((r) => { letAdopt = r; });
  fr.engine.adopt = async () => { await adoptGate; return { conversations: [...fr.live.values()].map((conv) => ({ conv })), start() {} }; };
  const made = [];
  const logs = [];
  const host = () => {
    const n = made.length;
    const h = createHost({ d: rd, version: 't', log: (l) => logs.push({ host: n, line: l }), idleConversationMs: 600000, idleHostMs: 600000,
      makeBackend: () => createRouter({ engines: { claude: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fr.engine }) }),
      onExit: () => { h.exited = true; } });
    made.push(h);
    return h.listen();
  };
  const w = remote.createBackend({ dirs: rd, version: 't', build: '', reconnectMs: 100, connectMs: 5000, start: host,
    engines: { claude: { channels: () => [], storageDir: rb } } });
  try {
    const c = await w.createSession(rb, { engine: 'claude' });
    await c.history();
    const seen = [];
    c.on((ev) => seen.push(ev));
    let answered = null;
    /* The words before the last line are the message's own; the last line scripts the turn (a permission request). */
    c.send('private words of the user\nask').then((end) => { answered = { end }; });
    const perm = await until(() => seen.find((e) => e.type === 'permission'));
    const restarted = await background.restartBackground({ confirm: async () => true, tell: () => {}, askHost: (method, params) => remote.askHost(method, { d: rd, params }) });
    await until(() => made[0] && made[0].exited);
    const waited = !!(await until(() => logs.some((x) => x.host === 1 && /^a window's \w+ waits until what an earlier host left is taken on or stopped$/.test(x.line)), 10000));
    letAdopt();
    const key = `claude:${c.id}`;
    const rec2 = await until(() => made[1] && made[1].records.get(key));
    /* The second try waits on the turn the next host took on; the permission is answered there, and the turn ends. */
    const waits = !!(await until(() => (rec2 && rec2.endWaiters.length > 0) || answered, 10000)) && !answered;
    c.respondPermission(perm && perm.requestId, 'allowOnce');
    await until(() => answered);
    const end = answered && answered.end;
    eq([restarted, !!rec2, sent, waits, end && end.type, end && end.reason], [true, true, ['private words of the user\nask'], true, 'turnEnd', 'endTurn'],
      'restarting while a message is written to the program and not yet taken by it: the next host knows the message, the window\'s second try gets the end of the turn the program runs, and the message reached the engine once');

    const lines = (n) => logs.filter((x) => x.host === n).map((x) => x.line);
    eq([lines(0).some((l) => /: message [0-9a-f]+ from a window, 29 characters$/.test(l)), logs.some((x) => x.line.includes('private words'))], [true, false],
      "the host's log names a window's message by its id and length, never by its words");
    eq(lines(1).some((l) => /: message [0-9a-f]+ came again from a window; an earlier host took it, so it is not sent again$/.test(l)), true,
      "the next host's log says the window's second try was one the host before took");
    eq([waited, lines(1).some((l) => /^\d+ request\(s\) waited up to \d+ ms for what an earlier host left: .*attach x\d/.test(l))], [true, true],
      "the next host's log says how long the windows' requests waited for what the host before left, and which ones");
  } finally {
    await w.dispose();
    for (const h of made) { try { await h.close(); } catch (_) { /* closed */ } }
  }
};
