// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation host of a newer build that relays the conversations of an earlier build's host (host.js, relay.js)
 * whose conversation has work going on and no turn: the earlier host leaves its program running for the next host
 * (its engine's suspend()) and has gone before the newer host opens the conversation from it. The newer host then
 * takes on what the earlier host left first (adoptLeft(), its engine's adopt()), and the conversation goes on in the
 * record that made, rather than being opened here from its records while the program the earlier host left is still
 * to be taken on, which leaves that program to finish unread. The program left running is a stand-in the newer host's
 * runners give once the earlier host has gone; both hosts run in this process with the fake engine of
 * test/fake-host-engine.js over one store of records, as two hosts share the files on disk.
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const handoff = H('handoff.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const OLD = 1000;
  const NEW = 2000;

  const base = tmp('relay-adopt-first');
  const d = dirs(base);
  const store = { records: new Map(), n: 0 };
  const logs = [];
  const hosts = [];
  const windows = [];
  /* What the newer host's engine was asked, in order: `session <id>` as it opens a conversation from its records,
     `adopt <id>` as it is given the program the earlier host left, with ` (open already)` when it had opened it. */
  const order = [];
  /* The program the earlier host left running, which the newer host's runners give once that host has gone. */
  let left = null;
  const earlierGone = () => hosts.some((h) => h.build === 'b1' && h.exited);
  const engineFor = (build) => {
    const fake = createFakeEngine({ store });
    const engine = { ...fake.engine };
    /* Its programs go on for the next host as it hands over. */
    if (build === 'b1') engine.suspend = async () => {};
    if (build === 'b2') {
      const opened = new Set();
      engine.session = async (id, o) => { order.push(`session ${id}`); opened.add(String(id)); return fake.engine.session(id, o); };
      engine.adopt = async (children) => {
        const out = [];
        for (const c of children) {
          const id = String(c.kept.sessionId);
          order.push(`adopt ${id}${opened.has(id) ? ' (open already)' : ''}`);
          if (opened.has(id)) { c.stop(0); continue; }
          opened.add(id);
          out.push({ conv: await fake.engine.session(id), replaysTurn: '' });
        }
        return { conversations: out, start() {} };
      };
    }
    return engine;
  };
  /* The newer host's runners: no programs of its own, and the one the earlier host left once that host has gone. */
  const runnersOf = () => ({ setWriter() {}, count: () => 0, onGone: () => () => {}, stopAll: async () => {}, cleanup: async () => 0,
    inventory: async () => (earlierGone() && left ? [{ engine: 'opencode', child: left }] : []),
    spawn() { throw new Error('the check starts no program here'); } });
  const makeHost = (build, installed) => {
    const engine = engineFor(build);
    const h = createHost({ d, version: 't', build, installed, log: (l) => logs.push(`${build}: ${l}`), idleConversationMs: 600000, idleHostMs: 600000, letGoSettleMs: 50,
      ...(build === 'b2' ? { stopsEarlier: false, runners: runnersOf() } : {}),
      makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => engine }) }),
      onExit: () => { h.exited = true; } });
    h.build = build;
    hosts.push(h);
    return h;
  };
  const window = (build, loadedAt, installed) => {
    const w = remote.createBackend({ dirs: d, version: 't', build, loadedAt, installed, reconnectMs: 100, connectMs: 5000, notice: () => {},
      install: () => ({ main: path.join(base, `main-${build}.js`) }),
      start: () => {
        const claimed = handoff.claimedMain(d, { build, at: loadedAt, installed, version: 't' }, () => true);
        const b = claimed ? path.basename(claimed).slice(5, -3) : build;
        return makeHost(b, claimed ? handoff.readClaim(d).installed : installed).listen();
      },
      engines: { opencode: { channels: () => [], storageDir: base } } });
    windows.push(w);
    return w;
  };
  const newer = () => hosts.find((h) => h.build === 'b2' && !h.exited);

  try {
    const h1 = makeHost('b1', OLD);
    await h1.listen();
    const w1 = window('b1', 100, OLD);
    const conv = await w1.createSession(base, {});
    await conv.history();
    /* A turn that leaves a timer pending: work going on, no turn. */
    await conv.send('pend');
    const key = `opencode:${conv.id}`;
    conv.dispose();
    await until(() => !!h1.records.get(key) && h1.records.get(key).clients.size === 0);
    left = { kept: { engine: 'opencode', sessionId: conv.id }, pid: 0, stop() {}, follow() {} };
    const w2 = window('b2', 200, NEW);
    await w2.listSessions();
    await until(() => earlierGone(), 15000);
    await until(() => newer() && newer().leftStopped, 10000);
    const h2 = newer();
    if (h2) await h2.leftStopped;
    await until(() => order.some((o) => o.startsWith(`adopt ${conv.id}`)), 10000);
    const rec = h2 && h2.records.get(key);
    eq([earlierGone(), order.filter((o) => o.endsWith(conv.id) || o.includes(`${conv.id} `)), !!rec && !rec.relay],
      [true, [`adopt ${conv.id}`], true],
      'once the earlier host has gone, the newer host takes on the program it left before it opens the conversation, which goes on here in the record that made');
    eq(logs.some((l) => l.startsWith('b2: ') && l.includes(`${key}: the earlier host let go of it as this host asked for it; opening it here`)), false,
      'the newer host does not open the conversation here from its records while what the earlier host left is still to be taken on');
  } catch (e) {
    bad(`taking on what the earlier host left before opening its conversations: ${(e && e.stack) || e}; host log: ${logs.slice(-30).join(' | ').slice(0, 4000)}`);
  } finally {
    for (const w of windows) await w.dispose();
    for (const h of hosts) if (!h.exited) await h.close();
  }
};
