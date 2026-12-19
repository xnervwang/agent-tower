// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two windows of newer builds that want the conversation host at the same time, on the fake engine of
 * test/fake-host-engine.js, in this process:
 *
 *   - both claim the host (handoff.js claim()), the later-installed build first and the other after it, and both
 *     requests to hand over reach the host in the same turn of its event loop (one write of two lines, which the host's
 *     line reader hands on before it returns): the earlier build's claim does not replace the later one's, the host
 *     hands over once, and the claim names the later build;
 *   - the same, the claims the other way round: the later build's claim replaces the earlier one's;
 *   - the two windows then find no host and each starts one in the same turn: one listens and the other finds it
 *     answering and does not start, the lock naming the one that listens and its entry answering.
 *
 * The order is fixed by the calls and the single write, not by waiting; each wait is for a condition.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { handshake } = H('client.js');
  const handoff = H('handoff.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const OLD = 1000;
  const B2 = { build: 'b2', at: 200, installed: 2000, version: 't' };
  const B3 = { build: 'b3', at: 300, installed: 3000, version: 't' };

  function setUp(name) {
    const base = tmp(name);
    const d = dirs(base);
    const fake = createFakeEngine();
    const logs = [];
    const hosts = [];
    const makeHost = (build, installed) => {
      const h = createHost({ d, version: 't', build, installed, log: (l) => logs.push(`${build}: ${l}`), idleConversationMs: 600000, idleHostMs: 600000,
        makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
        onExit: () => { h.exited = true; } });
      h.build = build;
      hosts.push(h);
      return h;
    };
    const socks = [];
    /* Writes the request lines `reqs` ([method, params]) in one write and resolves their answers. */
    const together = async (reqs) => {
      const hs = await handshake(d, { version: 't', client: { build: 'b1', loadedAt: 100 } });
      socks.push(hs.sock);
      const answers = new Map();
      const got = reqs.map((_, i) => new Promise((r) => answers.set(i + 1, r)));
      hs.take((m) => { const r = m.id !== undefined && answers.get(m.id); if (r) r(m); });
      hs.sock.write(reqs.map(([method, params], i) => `${JSON.stringify({ id: i + 1, method, params })}\n`).join(''));
      return Promise.all(got);
    };
    const claimOf = (b) => ({ ...b, main: path.join(base, `main-${b.build}.js`) });
    const yieldOf = (b) => ['yield', { build: b.build, loadedAt: b.at, installed: b.installed, version: b.version }];
    const tearDown = async () => {
      for (const s of socks) { try { s.destroy(); } catch (_) { /* gone */ } }
      for (const h of hosts) if (!h.exited) await h.close();
    };
    return { base, d, logs, hosts, makeHost, together, claimOf, yieldOf, tearDown };
  }

  for (const [label, first, second] of [['the later build claims first', B3, B2], ['the earlier build claims first', B2, B3]]) {
    const k = setUp(`race-two-${first.build}`);
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const stood = [handoff.claim(k.d, k.claimOf(first)), handoff.claim(k.d, k.claimOf(second))];
      eq([stood, handoff.readClaim(k.d).build], [first === B3 ? [true, false] : [true, true], 'b3'],
        `${label}: ${first === B3 ? "a claim by the earlier build, made second, does not replace the first" : "a claim by the later build, made second, replaces the first"}, and the claim names the later build`);
      const answers = await k.together([k.yieldOf(first), k.yieldOf(second)]);
      await until(() => h1.exited, 15000);
      eq([answers.map((a) => a.result || (a.error && a.error.code)), h1.exited === true, k.logs.filter((l) => l.startsWith('b1: handing the host over to build')).length],
        [[{ yielding: true }, { yielding: true }], true, 1],
        `${label}, both asking in the same turn: the quiet host tells both it is leaving, and hands over once`);
    } catch (e) {
      bad(`${label}: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }

  /* ── Two windows start the next host in the same turn ── */
  {
    const k = setUp('race-two-start');
    try {
      handoff.claim(k.d, k.claimOf(B3));
      const a = k.makeHost('b3', B3.installed);
      const b = k.makeHost('b3', B3.installed);
      const [ra, rb] = await Promise.all([a.listen(), b.listen()]);
      const winner = ra.listening ? a : rb.listening ? b : null;
      const lock = JSON.parse(fs.readFileSync(path.join(k.d.lock, 'instance.json'), 'utf8'));
      const hs = await handshake(k.d, { version: 't' });
      hs.sock.end();
      eq([[ra.listening, rb.listening].filter(Boolean).length, !!winner && lock.instanceId === winner.instanceId, !!winner && hs.hello.instanceId === winner.instanceId],
        [1, true, true],
        'two hosts started in the same turn: one listens and the other does not start; the lock names the one that listens, and its entry answers');
    } catch (e) {
      bad(`two hosts started at once: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }
};
