// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Stopping the programs a host runs in runners (src/agent-host/runners.js stopAll, runner.js). An engine stops its
 * program as the host closes: stopAll resolves once the program has exited, and its runner, released, is gone with
 * its folder. A runner asked to stop whose host went away before the program exited leaves by itself once the program
 * has, instead of waiting for a release that no host is left to send.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root, wait }) => {
  if (process.platform === 'win32') { note('the runner checks run on Linux and macOS here; the window test covers Windows'); return; }
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs, runnerDirs } = H('dirs.js');
  const { createRunners } = H('runners.js');
  const until = async (f, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(50); } };
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (_) { return false; } };
  const d = dirs(tmp('runner-stop'));
  const runners = createRunners({ d });
  const start = async (args) => {
    const child = runners.spawn('sh', ['-c', args], { cwd: d.base, env: process.env });
    await new Promise((r) => { child.once('spawn', r); child.once('error', r); });
    const rd = runnerDirs(d, child.runnerId);
    let pid = 0;
    try { pid = JSON.parse(fs.readFileSync(rd.meta, 'utf8')).pid; } catch (_) { pid = 0; }
    return { child, dir: rd.dir, pid };
  };
  const gone = (r) => until(() => !fs.existsSync(r.dir) && !alive(r.pid), 5000);

  /* The engine stops the program (as Claude Code's does when its conversation closes), and the host closes at once. */
  const a = await start('sleep 30');
  a.child.kill('SIGTERM');
  await runners.stopAll({ waitMs: 3000 });
  const ended = a.child.exitCode !== null || !!a.child.signalCode;
  eq([a.pid > 0, ended, !!await gone(a)], [true, true, true], 'stopAll resolves once the program has exited, and its runner, released, is gone with its folder');

  /* Asked to stop, the program outlasts its grace; its host goes away first. */
  const b = await start('sleep 30');
  b.child.stop(300);
  b.child.conn.sock.end();
  eq([b.pid > 0, !!await gone(b)], [true, true], 'a runner asked to stop whose host went away leaves with its folder once the program has exited');
};
