// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation whose channel's settings change while work it left running goes on in its app-server
 * (src/engines/codex/conversation.js runsHere, worksHere, relaunchNow) stays in that app-server until the work has
 * ended, and only then goes on in one started as the settings now say; the app-server started before stops only once
 * no conversation is loaded in it, so the work is not cut off. That work is a command left running in Codex's
 * background terminal, or a sub-agent still working after the turn that spawned it, which the conversation's pending
 * list names too (pending.js), so that the conversation host does not close it meanwhile. The user's own change of
 * channel waits for such work as it waits for a turn, and a temporary conversation whose sub-agent still works is not
 * deleted when its time is up.
 *
 * The stand-in app-servers are test/fake-codex-app-server.js with test/fake-codex/channel-move.js (Codex's writer
 * lock), background.js ("leave" ends its turn with a command still running) and agents.js ("spawn" ends its turn with
 * a sub-agent still working).
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extras = ['channel-move.js', 'background.js', 'agents.js'].map((f) => path.join(root, 'test', 'fake-codex', f)).join(path.delimiter);
  const base = tmp('codex-relaunch-busy');
  const locks = path.join(base, 'locks');
  fs.mkdirSync(locks, { recursive: true });
  const home = tmp('codex-relaunch-busy-home');
  const logOf = (n) => path.join(base, `${n}.jsonl`);
  const sent = (n, method) => { try { return readJsonLines(logOf(n)).filter((r) => r.method === method).map((r) => r.params || {}); } catch (_) { return []; } };
  const channel = (name, n) => ({ name, program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: extras, FAKE_MOVE_DIR: locks, FAKE_MOVE_LET_GO_MS: '200', FAKE_CODEX_LOG: logOf(n), CODEX_HOME: home } });
  const box = { chans: [channel('Work', 1), channel('Other', 'other')], subs: new Set() };
  const engine = createEngine({ home: path.join(base, 'home'), env: process.env, storageDir: tmp('codex-relaunch-busy-store'), log: () => {}, moveWaitMs: 20000,
    relaunchLookMs: 300, pendingCheckMs: 300,
    channels: () => box.chans, onDidChangeChannels: (fn) => { box.subs.add(fn); return { dispose: () => box.subs.delete(fn) }; } });
  const setWork = (n) => { box.chans = [channel('Work', n), box.chans[1]]; for (const fn of [...box.subs]) fn(); };
  const until = async (fn, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end && !(await fn())) await wait(30); return fn(); };
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  try {
    /* A command left running in a background terminal. */
    const a = await engine.createSession('/w', {});
    const evs = [];
    a.on((ev) => evs.push(ev));
    await withTimeout(a.send('leave'), 20000, 'the turn that leaves a command');
    const running = await until(() => evs.find((e) => e.type === 'background' && e.status === 'running'));
    const old = a._server;
    eq(!!running && !old.exited, true, 'the turn ended with a command still running in a background terminal');
    let refused = '';
    try { await a.setOption('channel', 'Other'); } catch (e) { refused = e.message; }
    eq([/left running/.test(refused), a._server === old], [true, true], 'the user\'s change of channel waits for the command it left running, and says so');
    setWork(2);
    await wait(1200);
    eq([a._server === old, !old.exited, sent(1, 'thread/backgroundTerminals/terminate').length], [true, true, 0],
      'with the channel\'s settings changed, the conversation stays in the app-server started before while its command runs, and the command is not stopped');
    await old.request('test/endCommand', { threadId: a.id, itemId: running.id });
    eq(await until(() => a._server !== old && !!old.exited), true, 'once the command has ended, the conversation goes on in a new app-server and the one started before stops');
    const next = await withTimeout(a.send('hello'), 30000, 'the next message');
    eq([next.reason, sent(2, 'turn/start').some((p) => p.threadId === a.id)], ['endTurn', true], 'and its next message runs on the app-server started as the settings now say');

    /* A sub-agent still working after the turn that spawned it. */
    const b = await engine.createSession('/w', {});
    const bevs = [];
    b.on((ev) => bevs.push(ev));
    await withTimeout(b.send('spawn'), 20000, 'the turn that spawns a sub-agent');
    const at = b._server;
    eq(await until(() => bevs.some((e) => e.type === 'pending' && (e.items || []).some((i) => i.kind === 'subagent'))), true,
      'a sub-agent still working after its turn is in the conversation\'s pending list, which keeps the host from closing it');
    setWork(3);
    await wait(1200);
    eq([b._server === at, !at.exited], [true, true], 'with the settings changed again, the conversation stays in its app-server while its sub-agent works');
    await at.request('test/childDone', { threadId: b.id });
    eq(await until(() => b._server !== at && !!at.exited), true, 'once the sub-agent has finished, the conversation goes on in a new app-server and the one before stops');
    eq(await until(() => { const p = bevs.filter((e) => e.type === 'pending').pop(); return !!p && !(p.items || []).some((i) => i.kind === 'subagent'); }), true,
      'and its pending list no longer names the sub-agent');

    /* A temporary conversation closed here whose sub-agent still works in this window's app-server is not deleted. */
    const t = await engine.createSession('/w', {});
    await withTimeout(t.send('spawn'), 20000, 'the temporary conversation\'s turn that spawns a sub-agent');
    t.dispose();
    const notDeleted = await engine.deleteTemporary(t.id);
    eq([notDeleted.outcome, /still running/.test(notDeleted.reason)], ['refused', true], 'the deletion of a temporary conversation whose sub-agent still works is refused');
  } catch (e) {
    bad(`the Codex relaunch with work running threw: ${(e && e.stack) || e}`);
  } finally {
    await engine.dispose();
  }
};
