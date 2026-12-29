// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * OpenCode settings that change while a turn runs, through a real conversation host (src/agent-host/main.js, a process
 * of its own) running the OpenCode module on test/fake-opencode.js through runners, and windows through remote.js:
 *
 *   - a window's restart() with new settings while a turn runs: the turn goes on, and every window hears that OpenCode
 *     waits to start again (the engine view's restartState() and onDidChangeRestart(), from the meta), a window that
 *     connects later as well;
 *   - settings changed back: no window hears it waits any more, and the same program goes on;
 *   - new settings again and the engine's restartNow() from a window: the turn is cut off and OpenCode starts again at
 *     once with those settings;
 *   - a window whose OpenCode options changed without its restart() reaching the host configures again: OpenCode starts
 *     again with that window's options; a window that connects for the first time with other options does not change
 *     them.
 *
 * Each stand-in writes the value of FAKE_OPENCODE_MARK, which the windows' settings give, as it starts. Each wait is a
 * bounded poll of a condition the host and the windows reach on their own.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ ok, eq, note, tmp, root, wait }) => {
  if (process.platform === 'win32') { note('the real hosts and runners of this check run on Linux and macOS here'); return; }
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const remote = H('remote.js');
  const until = async (f, ms = 30000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; } };

  const rb = tmp('oc-restart-wait');
  const rd = dirs(path.join(rb, 'agent-tower'));
  const chatHome = path.join(rb, 'chat');
  fs.mkdirSync(chatHome, { recursive: true });
  const agentLog = path.join(rb, 'agent.log');
  /* The stand-in's sessions, which one started again loads. */
  const agentSessions = path.join(rb, 'sessions.json');
  const exe = path.join(rb, 'opencode');
  const mark = path.join(rb, 'this-run.js');
  fs.writeFileSync(mark, '');
  fs.writeFileSync(exe, `#!/bin/sh\nexec "${process.execPath}" --require "${mark}" "${path.join(root, 'test', 'fake-opencode.js')}" "$@"\n`, { mode: 0o755 });
  const env = { ...process.env, FAKE_OPENCODE_LOG: agentLog, FAKE_OPENCODE_SESSIONS: agentSessions };
  delete env.AGENT_TOWER_CHAT_TEST_BACKEND;
  const started = [];
  const start = () => {
    const c = cp.spawn(process.execPath, [path.join(root, 'src', 'agent-host', 'main.js'), '--home', rd.base], { detached: true, stdio: 'ignore', env, cwd: rb });
    c.unref();
    started.push(c.pid);
  };
  const agents = () => String(cp.spawnSync('ps', ['-A', '-ww', '-o', 'pid=,args='], { encoding: 'utf8', maxBuffer: 64 << 20 }).stdout || '').split('\n')
    .map((l) => /^\s*(\d+)\s+(.*)$/.exec(l)).filter((m) => m && m[2].includes('fake-opencode.js acp') && m[2].includes(mark)).map((m) => Number(m[1]));
  /* The stand-ins that started, in order: { start (pid), mark }. */
  const starts = () => { try { return fs.readFileSync(agentLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((m) => m.start); } catch (_) { return []; } };
  const options = (value) => ({ binaryPath: exe, root: chatHome, permissions: true, env: { FAKE_OPENCODE_MARK: value } });
  /* A window whose settings give `value`; what its engine view says of the wait, as it hears it. */
  const windowWith = (value) => {
    let opts = options(value);
    /* What has the window configure again on its connection, as a change of its settings does (remote.js reconfigure). */
    let reconfigure = () => {};
    const w = remote.createBackend({ dirs: rd, version: 't', build: '', start, reconnectMs: 100, connectMs: 15000, env: { ...process.env, FAKE_OPENCODE_LOG: agentLog, FAKE_OPENCODE_SESSIONS: agentSessions },
      engines: { opencode: { channels: () => [], storageDir: chatHome, opencode: () => opts, onDidChangeSettings: (fn) => { reconfigure = fn; return { dispose() {} }; } } } });
    const view = w.engine('opencode');
    const heard = [];
    view.onDidChangeRestart((st) => heard.push(st.pending));
    return { w, view, heard, set: (v) => { opts = options(v); return opts; }, reconfigure: () => reconfigure() };
  };
  const pending = (x) => x.view.restartState().pending;
  const windows = [];
  try {
    const a = windowWith('k1');
    windows.push(a);
    const c = await a.w.createSession(chatHome, {});
    const seen = [];
    c.on((ev) => seen.push(ev));
    const turn = c.send('stream 600 50');
    await until(() => seen.filter((e) => e.type === 'text').length >= 2);
    const first = agents();
    eq([first.length, starts().map((s) => s.mark)], [1, ['k1']], 'one stand-in OpenCode runs, started with the first settings');

    /* New settings while the turn runs. */
    a.w.restart(a.set('k2')).catch(() => {});
    await until(() => pending(a), 10000);
    const b = windowWith('k2');
    windows.push(b);
    await b.w.listSessions({ engines: ['opencode'] });
    await until(() => pending(b), 10000);
    eq([pending(a), a.heard, pending(b), agents(), seen.some((e) => e.type === 'turnEnd')], [true, [true], true, first, false],
      'the turn goes on, the window hears OpenCode waits to start again, and so does a window that connects later');

    /* Changed back. */
    a.w.restart(a.set('k1')).catch(() => {});
    b.set('k1');
    await until(() => !pending(a) && !pending(b), 10000);
    eq([pending(a), pending(b), a.heard, agents(), seen.some((e) => e.type === 'turnEnd')], [false, false, [true, false], first, false],
      'settings changed back: no window hears it waits, and the same program goes on with the turn');

    /* New settings again, and Restart now. */
    a.w.restart(a.set('k3')).catch(() => {});
    b.set('k3');
    await until(() => pending(b), 10000);
    const did = await b.view.restartNow();
    const end = await Promise.race([turn, wait(10000).then(() => null)]);
    await until(() => starts().length >= 2, 10000);
    await until(() => !pending(a) && !pending(b), 10000);
    eq([did, !!end && end.reason !== 'endTurn', starts().map((s) => s.mark), first.every((pid) => !alive(pid)), pending(a), pending(b)],
      [true, true, ['k1', 'k3'], true, false, false],
      'Restart now cuts the turn off and OpenCode starts again at once with the new settings, and no window hears it waits');

    /* A window that connects for the first time with other options leaves them; one whose options changed with no
       restart() reaching the host has OpenCode start again with them once it configures again. */
    const second = agents();
    const d = windowWith('k9');
    windows.push(d);
    await d.w.listSessions({ engines: ['opencode'] });
    await wait(1500);
    const kept = second.every(alive);
    b.set('k4');
    b.reconfigure();
    await until(() => second.every((pid) => !alive(pid)), 10000);
    const reply = await c.send('hello');
    eq([kept, second.every((pid) => !alive(pid)), reply && reply.reason, starts().map((s) => s.mark)], [true, true, 'endTurn', ['k1', 'k3', 'k4']],
      'a window connecting for the first time with other OpenCode options leaves them; one whose options changed without its restart() reaching the host has OpenCode start again with them');
  } catch (e) {
    ok(`(the check stopped: ${(e && e.stack) || e})`);
    eq(true, false, 'the restart-wait check ran to its end');
  }
  await remote.askHost('stop', { d: rd }).catch(() => null);
  for (const x of windows) await x.w.dispose();
  await until(() => started.every((pid) => !alive(pid)) && !agents().length);
  eq([started.filter(alive), agents()], [[], []], 'after Stop no host and no stand-in OpenCode is left');
};
