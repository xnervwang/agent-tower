// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation with no message yet in the conversation host, when its last window goes (src/agent-host/host.js
 * leftUnspoken): the host closes it at once, which stops its program, while one that has had a message stays for the
 * idle time with its program running. First on the fake engine of test/fake-host-engine.js: a tab closed before the
 * first message, then that conversation opened again and sent one; a window gone with both kinds attached; one shown in
 * two windows; one that a host module made and no window attached to. Then Claude Code conversations on the stand-in
 * program of 96b-engine-claude.js, with the engine's own idle stop far off: one whose program started before its first
 * message has it stopped once its tab closes, and one that ran a turn keeps its program.
 */
const fs = require('fs');
const path = require('path');

const WHY = 'it had no message and no window shows it any more';

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  /* ── On the fake engine ── */
  {
    const base = tmp('host-unspoken');
    const d = dirs(base);
    const logs = [];
    const fake = createFakeEngine();
    /* What each dispose() of a conversation was given. */
    const disposals = new Map();
    const wrap = (c) => {
      if (!c || c.wrapped) return c;
      const dispose = c.dispose;
      c.wrapped = true;
      c.dispose = (o) => { disposals.set(c.id, o === undefined ? 'none' : o); return dispose.call(c, o); };
      return c;
    };
    const { createSession, session } = fake.engine;
    fake.engine.createSession = async (...a) => wrap(await createSession(...a));
    fake.engine.session = async (...a) => wrap(await session(...a));
    let api = null;
    /* Idle closing set far enough off not to happen here, as with its default of half an hour. */
    const host = createHost({ d, version: 't', log: (l) => logs.push(l), idleConversationMs: 600000, idleHostMs: 600000,
      makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
      modules: [(a) => { api = a; return {}; }] });
    await host.listen();
    const window = () => remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
    const key = (id) => `opencode:${id}`;
    const attached = (id, n) => until(() => host.records.has(key(id)) && host.records.get(key(id)).clients.size === n);
    const windows = [];
    try {
      /* Its tab closed before its first message. */
      const w = window();
      windows.push(w);
      const a = await w.createSession(base, {});
      await a.history();
      await attached(a.id, 1);
      a.dispose();
      const closed = await until(() => !host.records.has(key(a.id)), 3000);
      eq([!!closed, fake.live.has(a.id), disposals.get(a.id) || null, logs.includes(`closing ${key(a.id)}: ${WHY}`)], [true, false, { why: WHY }, true],
        'a conversation whose tab closed before its first message is closed in the host at once, its engine is told why, and its object is released');
      /* Opened again from its id, as a tab restored after a reload opens it: a new record, which takes a message. */
      const again = await w.session(a.id);
      await again.history();
      const end = await again.send('first');
      again.dispose();
      await wait(300);
      eq([end && end.reason, host.records.has(key(a.id)), fake.live.has(a.id), disposals.has(a.id) && disposals.get(a.id) !== null], ['endTurn', true, true, true],
        'opened again it goes on as a new record and takes its first message; once it has had one, closing its tab leaves it open in the host');

      /* A window gone with a conversation of each kind attached. */
      const w2 = window();
      const quiet = await w2.createSession(base, {});
      await quiet.history();
      const spoke = await w2.createSession(base, {});
      await spoke.history();
      await spoke.send('hello');
      await attached(quiet.id, 1);
      await attached(spoke.id, 1);
      await w2.dispose();
      const gone = await until(() => !host.records.has(key(quiet.id)), 3000);
      await wait(300);
      eq([!!gone, fake.live.has(quiet.id), host.records.has(key(spoke.id)), fake.live.has(spoke.id), host.records.has(key(spoke.id)) ? host.records.get(key(spoke.id)).clients.size : -1],
        [true, false, true, true, 0],
        'when a window goes, the host closes the conversation it showed that had no message, and keeps the one with a message open with no window');

      /* Shown in two windows, it stays while one of them still shows it. */
      const w3 = window();
      const w4 = window();
      windows.push(w3, w4);
      const x = await w3.createSession(base, {});
      await x.history();
      const y = await w4.session(x.id);
      await y.history();
      await attached(x.id, 2);
      x.dispose();
      await attached(x.id, 1);
      await wait(300);
      const kept = host.records.has(key(x.id));
      y.dispose();
      const left = await until(() => !host.records.has(key(x.id)), 3000);
      eq([kept, !!left], [true, true], 'a conversation shown in two windows stays open while the second window still shows it, and closes once that window goes too');

      /* One a host module made, as a supervisor's --open does, that no window attached to. */
      const made = await api.create(base, {});
      await wait(300);
      const untouched = host.records.has(key(made.id));
      const w5 = window();
      windows.push(w5);
      const shown = await w5.session(made.id);
      await shown.history();
      await attached(made.id, 1);
      shown.dispose();
      const thenClosed = await until(() => !host.records.has(key(made.id)), 3000);
      eq([untouched, !!thenClosed], [true, true], 'one a host module made with no window is left open; once a window has shown it and left, it is closed');
    } catch (e) {
      bad(`a conversation with no message in the host on the fake engine: ${(e && e.stack) || e}; host log: ${logs.slice(-6).join(' | ').slice(0, 800)}`);
    } finally {
      for (const x of windows) await x.dispose();
      await host.close({});
    }
  }

  /* ── Claude Code on the stand-in program ── */
  {
    const { createRunners } = H('runners.js');
    const { fakeProgram } = require('./96b-engine-claude.js');
    const alive = (pid) => { if (!pid) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
    const fakeFile = path.join(tmp('host-unspoken-claude-fake'), 'fake-claude.js');
    fs.writeFileSync(fakeFile, `'use strict';\n(${fakeProgram.toString()})();\n`);
    const startsLog = path.join(tmp('host-unspoken-claude-log'), 'starts.jsonl');
    const chan = { name: 'Fake', program: process.execPath, args: [fakeFile], env: { FAKE_CLAUDE_LOG: startsLog, FAKE_CHANNEL: 'Fake' } };
    const config = tmp('host-unspoken-claude-config');
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const cwd = tmp('host-unspoken-claude-cwd');
    const base = tmp('host-unspoken-claude');
    const d = dirs(base);
    const hostLog = [];
    const engineLog = [];
    const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
    /* The host's idle close and the engine's own stop of a program no window shows (conversation.js setShown) far off. */
    const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 600000, idleHostMs: 600000,
      makeBackend: () => createRouter({ engines: { claude: { channels: () => [chan], env, storageDir: tmp('host-unspoken-claude-store'), spawn: runners.spawn, log: (l) => engineLog.push(l), idleStopMs: 600000 } } }) });
    await host.listen();
    const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { claude: { channels: () => [chan], storageDir: base } } });
    const starts = () => (fs.existsSync(startsLog) ? fs.readFileSync(startsLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.args) : []);
    const pidOf = (id) => { const s = starts().filter((r) => r.args.includes(id)); return (s[s.length - 1] || {}).pid || 0; };
    const key = (id) => `claude:${id}`;
    try {
      /* Its program started before its first message, as a new tab starts it to show its mode and model. */
      const a = await w.createSession(cwd, {});
      await a.history();
      if (typeof a.start !== 'function') throw new Error('the Claude Code conversation has no start()');
      await a.start();
      const pid = await until(() => pidOf(a.id), 10000);
      const before = [alive(pid), host.records.has(key(a.id))];
      const closedAt = Date.now();
      a.dispose();
      const stopped = await until(() => !alive(pid), 10000, 50);
      const took = Date.now() - closedAt;
      const said = engineLog.find((l) => l.startsWith(`claude (pid ${pid}): the engine stops it:`)) || '';
      eq([before, !!stopped, took < 10000, host.records.has(key(a.id)), said.endsWith(WHY)], [[true, true], true, true, false, true],
        "a Claude Code conversation whose program started before its first message has its program stopped once its tab closes, long before the engine's idle time, and the engine's log says why");

      /* One that ran a turn keeps its program. */
      const b = await w.createSession(cwd, {});
      await b.history();
      const end = await b.send('hello');
      const pidB = await until(() => pidOf(b.id), 10000);
      b.dispose();
      /* Once the host has heard that the tab let go of it, a while for a stop that should not come. */
      await until(() => host.records.has(key(b.id)) && host.records.get(key(b.id)).clients.size === 0);
      await wait(1500);
      eq([end && end.reason, alive(pidB), host.records.has(key(b.id)), host.records.has(key(b.id)) ? host.records.get(key(b.id)).clients.size : -1], ['endTurn', true, true, 0],
        'a Claude Code conversation that ran a turn keeps its program and its place in the host once its tab closes');
    } catch (e) {
      bad(`a Claude Code conversation with no message in the host: ${(e && e.stack) || e}; engine log: ${engineLog.slice(-6).join(' | ').slice(0, 1200)}; host log: ${hostLog.slice(-6).join(' | ').slice(0, 800)}`);
    } finally {
      await w.dispose();
      await host.close({});
      await wait(300);
    }
  }
};
