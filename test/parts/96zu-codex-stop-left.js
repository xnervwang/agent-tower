// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Everything a Codex conversation left running, stopped at once (stopAllLeftRunning(), src/engines/codex/stop-left.js),
 * as the conversation host asks when the user stops its background conversations: the commands Codex still runs after
 * their turn with one thread/backgroundTerminals/clean, as stopAllBackground() stops them, and then the commands that
 * left Codex, found in /proc by the conversation's CODEX_THREAD_ID; its `codex exec`s and other conversations'
 * commands go on. stopAllBackground() alone, what Codex's panel's "Stop all background terminals" does, leaves the
 * commands that left Codex alone. Against the stand-in app-server with test/fake-codex/stop.js, and a /proc folder of
 * the check's own.
 */
const fs = require('fs');
const path = require('path');
const { fakePid } = require('../lib/fake-pids');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'stop.js');
  const log = path.join(tmp('codex-stop-left'), 'requests.jsonl');
  const requests = () => fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const until = async (test) => { for (let i = 0; i < 300 && !test(); i++) await wait(10); return test(); };
  const within = (p) => Promise.race([p, wait(3000).then(() => null)]);

  const proc = tmp('codex-stop-left-proc');
  /* The processes in it are made up (test/lib/fake-pids.js): a stop leaves this process, its parent and the app-servers
     alone, so a made-up process with the id of one of those would not be stopped. */
  const FP = fakePid;
  const BOOT = 1797000000;
  fs.writeFileSync(path.join(proc, 'stat'), `cpu 0 0 0\nbtime ${BOOT}\n`);
  const put = (pid, { comm, ppid = 1, sid = 0, start = 100, argv, env = {} }) => {
    const d = path.join(proc, String(pid));
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'stat'), `${pid} (${comm}) S ${ppid} ${sid || pid} ${sid || pid} 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${start} 0 0\n`);
    fs.writeFileSync(path.join(d, 'cmdline'), `${argv.join('\0')}\0`);
    fs.writeFileSync(path.join(d, 'environ'), Object.entries({ PATH: '/usr/bin', ...env }).map(([k, v]) => `${k}=${v}`).join('\0') + '\0');
  };
  const drop = (pid) => fs.rmSync(path.join(proc, String(pid)), { recursive: true, force: true });
  const killed = [];
  const engine = createEngine({
    log: () => {},
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extra } }],
    env: process.env, proc, now: () => 1797000500000, codexSettings: () => ({ detachedEndNotices: false }),
    timers: { setInterval: () => ({ unref() {} }), clearInterval: () => {} },
    kill: (pid, sig) => { killed.push(`${pid}:${sig}`); if (sig === 'SIGTERM') drop(Math.abs(pid)); }, wait: async () => {},
  });
  try {
    const conv = await engine.createSession('/w', {});
    const events = [];
    conv.on((ev) => events.push(ev));
    const of = (method) => requests().filter((r) => r.method === method && r.params && r.params.threadId === conv.id);
    /* A command the turn ran, left running as a background terminal once the turn is stopped. */
    const leave = async (n) => {
      const s = conv.send('stop: command');
      await until(() => events.filter((e) => e.type === 'toolCall' && e.name === 'shell').length === n);
      await conv.abort();
      await within(s);
      await until(() => conv.backgroundWork().length === 1);
    };
    const id = { CODEX_THREAD_ID: conv.id };
    put(FP(30), { comm: 'sleep', argv: ['sleep', '722'], env: id, start: 300 });
    put(FP(50), { comm: 'codex', argv: ['/usr/bin/codex', 'exec', 'do it'], env: id, start: 500 });
    put(FP(60), { comm: 'bash', argv: ['/bin/bash', 'other.sh'], env: { CODEX_THREAD_ID: '01a2ffff-0000-7000-8000-0000000000aa' }, start: 600 });

    await leave(1);
    const panel = await conv.stopAllBackground();
    await until(() => conv.backgroundWork().length === 0);
    eq([panel, of('thread/backgroundTerminals/clean').length, conv.backgroundWork().length, killed],
      [{ ok: true, said: '' }, 1, 0, []],
      'stopAllBackground(), as Codex\'s panel\'s "Stop all background terminals", stops the commands Codex runs with one clean and leaves the ones that left Codex alone');

    await leave(2);
    /* One that left Codex after the last reading of /proc: the stop reads it again first. */
    put(FP(31), { comm: 'bash', argv: ['/bin/bash', '-c', 'npm run dev'], env: id, start: 310 });
    const all = typeof conv.stopAllLeftRunning === 'function' ? await conv.stopAllLeftRunning() : null;
    await until(() => conv.backgroundWork().length === 0);
    eq([all, of('thread/backgroundTerminals/clean').length, conv.backgroundWork().length, killed.slice().sort(), (conv.remoteCalls || []).includes('stopAllLeftRunning')],
      [{ ok: true, said: '' }, 2, 0, [`-${FP(30)}:SIGTERM`, `-${FP(31)}:SIGTERM`], true],
      'stopAllLeftRunning() stops the commands Codex runs with one clean and then each command that left Codex, read from /proc again; its codex exec and another conversation\'s command go on');
    eq([fs.existsSync(path.join(proc, String(FP(50)))), fs.existsSync(path.join(proc, String(FP(60))))], [true, true], 'the codex exec and the other conversation\'s command are still there');

    await conv._server.request('test/stopNoClean', { on: true });
    await leave(3);
    put(FP(32), { comm: 'sleep', argv: ['sleep', '723'], env: id, start: 320 });
    const refused = typeof conv.stopAllLeftRunning === 'function' ? await conv.stopAllLeftRunning() : null;
    eq([refused, conv.backgroundWork().length, killed.filter((k) => k.startsWith(`-${FP(32)}:`))],
      [{ ok: false, said: 'This Codex cannot stop the commands it left running.' }, 1, [`-${FP(32)}:SIGTERM`]],
      'a Codex without the clean says so, and the command that left Codex is stopped all the same');
    await conv._server.request('test/stopNoClean', { on: false });
    conv.dispose();
  } catch (e) {
    bad(`stopping everything a Codex conversation left running: ${(e && e.stack) || e}`);
  } finally {
    await engine.dispose();
  }
};
