// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation an earlier build's host moves to a newer build's host (host.js retire()), which the newer host opens
 * (homeRecord()) while it still takes on what the earlier one left (adoptLeft()), here waiting on the program of
 * another conversation the earlier host left running, as a conversation with a long history takes seconds to open. The newer host writes the moved conversation's journal
 * (journal.js start()) in the folder the earlier host's journal of it had, and that journal stays once the taking on is
 * done: the conversation's earlier events are read back from it (journal.js earlier()), and a window that opens it
 * again gets its whole history. The newer host keeps few events in memory (ringBytes), as it does of a long
 * conversation, so that the history is read back from the journal. Both hosts run in this process with the fake engine
 * of test/fake-host-engine.js over one store of records, as two hosts share the files on disk.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs, hashOf } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const handoff = H('handoff.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const OLD = 1000;
  const NEW = 2000;

  const base = tmp('adopt-open-meanwhile');
  const d = dirs(base);
  const store = { records: new Map(), n: 0 };
  const logs = [];
  const hosts = [];
  const windows = [];
  const adopting = [];
  /* The newer host's taking on waits here until the check lets it go on. */
  let goOn = null;
  const gate = new Promise((resolve) => { goOn = resolve; });
  /* The program the earlier host left running, which the newer host's runners give once that host has gone. */
  let left = null;
  /* The conversation the earlier host moves, which the newer host opens only once its taking on has begun. */
  let movedId = '';
  const earlierGone = () => hosts.some((h) => h.build === 'b1' && h.exited);
  const engineFor = (build) => {
    const fake = createFakeEngine({ store });
    const engine = { ...fake.engine };
    if (build === 'b1') engine.suspend = async () => {};
    if (build === 'b2') {
      engine.session = async (id, o) => {
        if (String(id) === movedId) await until(() => adopting.length > 0, 10000);
        return fake.engine.session(id, o);
      };
      engine.adopt = async (children) => {
        for (const c of children) adopting.push(String(c.kept.sessionId));
        await gate;
        const out = [];
        for (const c of children) out.push({ conv: await fake.engine.session(String(c.kept.sessionId)), replaysTurn: '' });
        return { conversations: out, start() {} };
      };
    }
    return engine;
  };
  const runnersOf = () => ({ setWriter() {}, count: () => 0, onGone: () => () => {}, stopAll: async () => {}, cleanup: async () => 0,
    inventory: async () => (earlierGone() && left ? [{ engine: 'opencode', child: left }] : []),
    spawn() { throw new Error('the check starts no program here'); } });
  const makeHost = (build, installed) => {
    const engine = engineFor(build);
    const h = createHost({ d, version: 't', build, installed, log: (l) => logs.push(`${build}: ${l}`), idleConversationMs: 600000, idleHostMs: 600000, letGoSettleMs: 50,
      ...(build === 'b2' ? { stopsEarlier: false, runners: runnersOf(), ringBytes: 64 } : {}),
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
  const texts = (events) => (events || []).filter((e) => e && e.type === 'userMessage').map((e) => e.text);

  try {
    const h1 = makeHost('b1', OLD);
    await h1.listen();
    const w1 = window('b1', 100, OLD);
    /* The conversation the earlier host moves: its turns are over. */
    const moved = await w1.createSession(base, {});
    movedId = String(moved.id);
    await moved.history();
    for (const t of ['first words', 'second words', 'third words']) await moved.send(t);
    const said = texts(await moved.history());
    /* The one whose program the earlier host leaves running: work going on, no turn. */
    const running = await w1.createSession(base, {});
    await running.history();
    await running.send('pend');
    const key = `opencode:${moved.id}`;
    moved.dispose();
    running.dispose();
    await until(() => [key, `opencode:${running.id}`].every((k) => !!h1.records.get(k) && h1.records.get(k).clients.size === 0));
    left = { kept: { engine: 'opencode', sessionId: running.id }, pid: 0, stop() {}, follow() {} };

    const w2 = window('b2', 200, NEW);
    /* The newer host answers a listing once it has taken on what the earlier host left. */
    const listing = w2.listSessions().catch(() => null);
    await until(() => earlierGone(), 15000);
    await until(() => adopting.includes(String(running.id)), 10000);
    /* The newer host opens the moved conversation while it takes on the program the earlier host left. */
    const openedMeanwhile = await until(() => !!(newer() && newer().records.get(key)), 10000);
    goOn();
    await listing;
    const h2 = newer();
    if (h2) await h2.leftStopped;
    const folder = path.join(d.conversations, hashOf(key));
    const meta = (() => { try { return JSON.parse(fs.readFileSync(path.join(folder, 'meta.json'), 'utf8')); } catch (_) { return null; } })();
    eq([said, openedMeanwhile, !!(h2 && h2.records.get(key)), !!meta && meta.key === key], [['first words', 'second words', 'third words'], true, true, true],
      'the moved conversation, opened while the newer host takes on what the earlier one left, keeps its journal once that is done');
    const again = await w2.session(moved.id, {});
    const after = texts(await again.history());
    again.dispose();
    eq([after, logs.filter((l) => l.startsWith('b2: ') && l.includes(`${key} back`))], [said, []],
      'a window that opens it again gets its whole history, read back from that journal');
  } catch (e) {
    bad(`a conversation opened while the newer host takes on what the earlier one left: ${(e && e.stack) || e}; host log: ${logs.slice(-30).join(' | ').slice(0, 4000)}`);
  } finally {
    goOn();
    for (const w of windows) await w.dispose();
    for (const h of hosts) if (!h.exited) await h.close();
  }
};
