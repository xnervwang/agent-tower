// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * OpenCode settings that change while the earlier of two conversation hosts of one build still runs a turn of an OpenCode
 * conversation, in the OpenCode it runs for it, which the newer host relays (host.js retire(), relay.js): the real
 * OpenCode module on test/fake-opencode.js in both hosts, the earlier one in this process under the process number and
 * start of a `sleep` of this check's, after the newer host took its lock as stale; windows through remote.js.
 *
 *   - a window's new settings reach the earlier host, whose OpenCode waits for the turn; the window reads that it
 *     waits (the newer host's meta has the earlier host's wait), and settings changed back drop the wait;
 *   - a window that connects with another AWS_PROFILE reaches the earlier host's OpenCode too;
 *   - once the turn is over, the next message the earlier host takes for the conversation starts its OpenCode with the
 *     latest settings and that window's environment;
 *   - with a turn running there again and newer settings, Restart now from a window cuts that turn off and the earlier
 *     host's OpenCode starts again at once with them.
 *
 * Each stand-in writes, as it starts, the FAKE_OPENCODE_MARK its settings give and the AWS_PROFILE it got. Each wait is
 * a bounded poll of a condition the hosts and the windows reach on their own. Ids are made up.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ ok, eq, bad, note, tmp, root, wait }) => {
  if (process.platform === 'win32') { note('the earlier host is a sleep process, which this check starts on Linux and macOS'); return; }
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { removeAside } = H('files.js');
  const { createContexts } = H('context.js');
  const remote = H('remote.js');
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const opencodeEngine = require(path.join(root, 'src', 'engines', 'opencode', 'index.js'));
  const procStart = require(path.join(root, 'src', 'supervisors', 'proc-start.js'));
  const until = async (f, ms = 15000, step = 25) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const s = cp.spawn('sleep', ['300'], { stdio: 'ignore' });
  const start = await until(() => procStart.startOf(s.pid), 5000);

  const base = tmp('oc-restart-relay');
  const d = dirs(base);
  const chatHome = path.join(base, 'chat');
  fs.mkdirSync(chatHome, { recursive: true });
  const agentLog = path.join(base, 'agent.log');
  const agentSessions = path.join(base, 'sessions.json');
  const exe = path.join(base, 'opencode');
  fs.writeFileSync(exe, `#!/bin/sh\nexec "${process.execPath}" "${path.join(root, 'test', 'fake-opencode.js')}" "$@"\n`, { mode: 0o755 });
  /* The stand-ins that started, in order: { start (pid), mark, profile }. */
  const starts = () => { try { return fs.readFileSync(agentLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((m) => m.start); } catch (_) { return []; } };
  /* The start of the OpenCode a host's engine runs now (the newer host starts one of its own as a window lists). */
  const runningIn = (tag) => { const info = engines[tag] && engines[tag].info(); return info ? starts().find((x) => x.start === info.pid) || null : null; };
  const logs = [];
  const hosts = [];
  const windows = [];
  /* Each host's OpenCode engine, by its tag. */
  const engines = {};
  const makeHost = (tag, more = {}) => {
    const contexts = createContexts({ d, log: (l) => logs.push(`${tag}: ${l}`) });
    const h = createHost({ d, version: 't', build: 'b1', installed: 1, log: (l) => logs.push(`${tag}: ${l}`), idleConversationMs: 600000, idleHostMs: 600000, heldCheckMs: 50,
      makeBackend: () => createRouter({ engines: contexts.contexts(), loadEngine: () => ({ createEngine: (ctx) => { engines[tag] = opencodeEngine.createEngine(ctx); return engines[tag]; } }) }),
      onConfigure: (params, previous, from, opts) => contexts.update(params, previous, from, opts),
      currentEnv: () => contexts.lastEnv(), withEnv: (env, fn) => contexts.withEnv(env, fn),
      onRestart: (o) => contexts.setOpenCode(o), openCodeChanged: () => contexts.takeOpenCode(),
      openCodeOffered: (o) => contexts.offerOpenCode(o), openCodeNow: () => contexts.openCodeNow(),
      onExit: () => { h.exited = true; }, ...more });
    hosts.push(h);
    return h;
  };
  const options = (mark) => ({ binaryPath: exe, root: chatHome, permissions: true, env: { FAKE_OPENCODE_MARK: mark } });
  /* A window whose settings give `mark`, with `extra` in its environment. */
  const windowWith = (mark, extra = {}) => {
    let opts = options(mark);
    const w = remote.createBackend({ dirs: d, version: 't', build: 'b1', loadedAt: 100, installed: 1, reconnectMs: 100, connectMs: 5000, notice: () => {}, start: () => {},
      env: { ...process.env, FAKE_OPENCODE_LOG: agentLog, FAKE_OPENCODE_SESSIONS: agentSessions, ...extra },
      engines: { opencode: { channels: () => [], storageDir: chatHome, opencode: () => opts } } });
    windows.push(w);
    return { w, view: w.engine('opencode'), set: (m) => { opts = options(m); return opts; } };
  };
  const waits = (x) => x.view.restartState().pending;
  const textOf = (evs) => evs.filter((e) => e.type === 'text').map((e) => e.delta).join('');
  try {
    const a = makeHost('a', { pid: s.pid, start, checkMs: 600000, letGoSettleMs: 30000 });
    eq(await a.listen(), { listening: true }, 'the first host listens');
    const w1 = windowWith('k1');
    const c = await w1.w.createSession(chatHome, {});
    await c.history();
    let seen = [];
    c.on((ev) => seen.push(ev));
    const turn = c.send('stream 240 50');
    await until(() => textOf(seen).length > 0);
    const key = `opencode:${c.id}`;
    eq(starts().map((x) => x.mark), ['k1'], 'the first host runs a turn on an OpenCode started with the first settings');
    const firstPid = (runningIn('a') || {}).start;

    /* A host of the same build takes the lock as stale: the first hands its conversations over one at a time, and keeps
       the one whose turn runs. */
    removeAside(d.lock);
    const b = makeHost('b');
    eq(await b.listen(), { listening: true }, 'the newer host listens');
    a.reviewLock();
    const relayed = await until(() => { const r = b.records.get(key); return r && r.relay ? r : null; }, 20000);
    eq(!!relayed, true, 'the newer host relays the conversation the first host keeps while its turn runs');

    // ① New settings, then the old ones again.
    w1.w.restart(w1.set('k2')).catch(() => {});
    const waited = await until(() => engines.a && engines.a.restartState().pending && waits(w1), 10000);
    eq([!!waited, seen.some((e) => e.type === 'turnEnd')], [true, false], "the earlier host's OpenCode waits for the turn to start again with the window's new settings, and the window reads that it waits");
    w1.w.restart(w1.set('k1')).catch(() => {});
    const dropped = await until(() => !engines.a.restartState().pending && !waits(w1), 10000);
    eq(!!dropped, true, 'settings changed back: the earlier host waits no more, and the window reads so');

    // ② A window with another AWS_PROFILE, then newer settings.
    const w2 = windowWith('k1', { AWS_PROFILE: 'second' });
    await w2.w.listSessions({ engines: ['opencode'] });
    const envWaits = await until(() => engines.a.restartState().pending && logs.some((l) => l.startsWith('a: ') && /other values of AWS_PROFILE/.test(l)), 10000);
    eq(!!envWaits, true, "a window that connects with another AWS_PROFILE has the earlier host's OpenCode wait to start again with it");
    w1.w.restart(w1.set('k3')).catch(() => {});
    await until(() => logs.some((l) => l.startsWith('a: ') && /the newer host gives other OpenCode options/.test(l)), 10000);

    /* The turn ends on its own: the next message the earlier host takes starts its OpenCode with the latest settings. */
    const end1 = await Promise.race([turn, wait(30000).then(() => null)]);
    await until(() => !engines.a.restartState().pending, 10000);
    seen = [];
    const reply = await c.send('hello');
    const next = runningIn('a') || {};
    eq([end1 && end1.reason, reply && reply.reason, !!(b.records.get(key) || {}).relay, next.start !== firstPid, next.mark, next.profile], ['endTurn', 'endTurn', true, true, 'k3', 'second'],
      "once the turn is over, the earlier host's OpenCode starts again for the next message with the latest settings and the window's environment");

    // Restart now.
    seen = [];
    const turn2 = c.send('stream 600 50');
    await until(() => textOf(seen).length > 0);
    w1.w.restart(w1.set('k4')).catch(() => {});
    await until(() => engines.a.restartState().pending && waits(w2), 10000);
    const before = (runningIn('a') || {}).start;
    const did = await w2.view.restartNow();
    const end2 = await Promise.race([turn2, wait(15000).then(() => null)]);
    const again = await until(() => { const r = runningIn('a'); return r && r.start !== before ? r : null; }, 10000) || {};
    await until(() => !waits(w1) && !waits(w2), 10000);
    eq([did, !!end2 && end2.reason !== 'endTurn', again.mark, again.profile, waits(w1), waits(w2)], [true, true, 'k4', 'second', false, false],
      "Restart now from a window cuts off the earlier host's turn and its OpenCode starts again at once with the latest settings; no window reads that it waits");
  } catch (e) {
    bad(`OpenCode settings for the earlier host's turn: ${(e && e.stack) || e}; log: ${logs.filter((l) => /OpenCode|earlier|relay|restart/i.test(l)).slice(-40).join(' | ').slice(0, 5000)}`);
  } finally {
    for (const w of windows) await w.dispose();
    for (const h of hosts) if (!h.exited) await h.close();
    s.kill('SIGKILL');
  }
  ok('the hosts and windows are closed');
};
