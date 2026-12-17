// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An app-server a conversation is being opened on, or moved to from another channel, is in use while Codex refuses the
 * conversation because another process holds its writer lock, however long that goes on: between two of those
 * refusals nothing is on its way to the app-server (index.js resume), and the idle sweep (serverIdleMs) is not to stop
 * it then. Once the opening or the move ends, its idle time counts from that end, whether it opened or not.
 *
 * Nothing here waits a set time for the idle sweep. A stop is waited for by its line in the log. That an app-server
 * was not stopped is read once a second channel's app-server (the witness), made ready after the one checked was last
 * used, has been stopped: the sweep that stopped it found the one checked idle at least as long, so it would have
 * stopped that one too had it counted as idle (as in 96zzs-codex-idle-server). The lock is the stand-in's own: while a
 * file names the conversation, each thread/resume of it is refused as Codex refuses one another process holds.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

/* Loaded into the stand-in through FAKE_CODEX_EXTRA: thread/resume of the conversation the file FAKE_LOCK_FILE names
   fails as Codex's does while another process holds its writer lock. */
const LOCK = `'use strict';
const fs = require('fs');
const named = () => { try { return fs.readFileSync(process.env.FAKE_LOCK_FILE, 'utf8').trim(); } catch (_) { return ''; } };
exports.handle = (method, params, fake) => {
  const id = named();
  if (method !== 'thread/resume' || !id || !params || params.threadId !== id) return false;
  fake.fail('failed to acquire thread writer lock: thread ' + id + ' already has an active writer');
  return true;
};
`;

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  let n = 0;
  /* Polls `cond` until it holds, for at most `ms`; false when it never did. */
  const until = async (cond, ms = 30000) => {
    for (const end = Date.now() + ms; !cond();) { if (Date.now() >= end) return false; await wait(20); }
    return true;
  };
  /*
   * An engine with channel `name`, whose stand-in holds the lock of what the lock file names, beside `others` (plain
   * stand-ins) and the witness. Its lock list is an empty one of its own: no live process explains a refusal, so an
   * opening waits for the lock as long as openWaitMs says.
   */
  const engineWith = (name, { others = [], more = {} } = {}) => {
    const dir = tmp(`cxengine2-open-held-${++n}`);
    const lockFile = path.join(dir, 'lock');
    const extra = path.join(dir, 'lock.js');
    const proc = path.join(dir, 'proc');
    fs.mkdirSync(proc);
    fs.writeFileSync(path.join(proc, 'locks'), '');
    fs.writeFileSync(extra, LOCK);
    fs.writeFileSync(lockFile, '');
    const logs = {};
    const channel = (c, env = {}) => { logs[c] = path.join(dir, `${c}.jsonl`); return { name: c, program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: logs[c], ...env } }; };
    const lines = [];
    const engine = createEngine({
      channels: () => [...others.map((c) => channel(c)), channel(name, { FAKE_CODEX_EXTRA: extra, FAKE_LOCK_FILE: lockFile }), channel('Witness')],
      env: process.env, home: path.join(dir, 'home'), proc, listReuseMs: 0, serverIdleMs: 300, log: (l) => lines.push(l), ...more });
    const stopsOf = (c) => lines.filter((l) => l.startsWith(`stopped the app-server of channel ${c}:`)).length;
    const resumesOf = (c, id) => { try { return readJsonLines(logs[c]).filter((r) => r.method === 'thread/resume' && r.params.threadId === id).length; } catch (_) { return 0; } };
    /* Starts the witness's app-server by asking its Codex for its models, and waits for the sweep to stop it. */
    const witnessed = async () => {
      const had = stopsOf('Witness');
      await engine.persistentModels({ channel: 'Witness' });
      return until(() => stopsOf('Witness') > had);
    };
    return { engine, lock: (id) => fs.writeFileSync(lockFile, id), stopsOf, resumesOf, witnessed };
  };
  /* When the engine says channel `c`'s running app-server was last used (appServers), or null. */
  const usedAt = (engine, c) => { const a = (engine.appServers() || []).find((x) => x.channel === c); return a ? a.usedAt : null; };
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const settle = (p) => { const s = { done: false, value: undefined }; s.promise = p.then((v) => { s.done = true; s.value = v; return v; }, (e) => { s.done = true; s.value = e; return e; }); return s; };

  await section('opening a conversation held elsewhere', async () => {
    const { engine, lock, stopsOf, resumesOf, witnessed } = engineWith('Test', { more: { openWaitMs: 120000 } });
    const R = '01a2eeee-0000-7000-8000-0000000000c1';
    try {
      lock(R);
      const opening = settle(engine.session(R, {}));
      /* Two refusals: the opening has waited between them once. */
      await until(() => resumesOf('Test', R) >= 2 || opening.done);
      eq([opening.done, resumesOf('Test', R) >= 2, stopsOf('Test')], [false, true, 0],
        'a conversation another process holds is asked for again while it waits, and its app-server is not stopped between the refusals');
      eq([await witnessed(), stopsOf('Test'), opening.done], [true, 0, false], 'nor while the opening goes on waiting for the lock, however long that is');
      lock('');
      const conv = await opening.promise;
      if (!conv || conv instanceof Error) { bad(`the conversation opens once the lock is let go: ${conv && conv.message}`); return; }
      eq([conv.id, stopsOf('Test')], [R, 0], 'the conversation opens once the lock is let go, on the app-server it waited on');
      conv.dispose();
      eq([await until(() => stopsOf('Test') === 1), stopsOf('Test')], [true, 1], 'and once it is closed, that app-server is stopped after the idle time');
    } finally { await engine.dispose(); }
  });

  await section('an opening that the lock is never let go for', async () => {
    const { engine, lock, stopsOf, resumesOf } = engineWith('Test', { more: { openWaitMs: 2100 } });
    const H = '01a2eeee-0000-7000-8000-0000000000c2';
    try {
      lock(H);
      const opening = settle(engine.session(H, {}));
      await until(() => resumesOf('Test', H) >= 1 || opening.done);
      /* When the engine says the app-server was last used, while the opening waits: nothing uses it meanwhile. */
      const waiting = usedAt(engine, 'Test');
      const e = await opening.promise;
      eq([e instanceof Error && e.message, resumesOf('Test', H) >= 2, stopsOf('Test')], ['This conversation is open in another Codex process', true, 0],
        'an opening that waited for the lock in vain fails as held elsewhere, not because its app-server was stopped while it waited');
      const ended = usedAt(engine, 'Test');
      eq([waiting !== null, ended !== null && waiting !== null && ended > waiting], [true, true], 'its idle time counts from the end of the opening');
      eq([await until(() => stopsOf('Test') === 1), stopsOf('Test')], [true, 1], 'and its app-server is stopped after the idle time from then');
    } finally { await engine.dispose(); }
  });

  await section('moving a conversation to a channel whose Codex waits for the lock', async () => {
    const { engine, lock, stopsOf, resumesOf, witnessed } = engineWith('Two', { others: ['One'], more: { moveWaitMs: 120000 } });
    try {
      /* Two conversations of channel One: the one that moves is let go of by an app-server that goes on running. */
      const c = await engine.createSession('/w', { channel: 'One' });
      const other = await engine.createSession('/w', { channel: 'One' });
      lock(c.id);
      const moving = settle(c.setOption('channel', 'Two').then(() => 'moved'));
      await until(() => resumesOf('Two', c.id) >= 2 || moving.done);
      eq([moving.done, resumesOf('Two', c.id) >= 2, stopsOf('Two')], [false, true, 0],
        'the other channel\'s Codex is asked again while it waits for the lock, and its app-server is not stopped between the refusals');
      eq([await witnessed(), stopsOf('Two'), moving.done], [true, 0, false], 'nor while the move goes on waiting, though no conversation of that channel is open yet');
      lock('');
      const moved = await moving.promise;
      eq([moved instanceof Error ? moved.message : moved, c._channel, stopsOf('Two')], ['moved', 'Two', 0], 'the conversation moves once the lock is let go');
      c.dispose();
      other.dispose();
      eq([await until(() => stopsOf('Two') === 1), stopsOf('Two')], [true, 1], 'and once it is closed, the other channel\'s app-server is stopped after the idle time');
    } finally { await engine.dispose(); }
  });
};
