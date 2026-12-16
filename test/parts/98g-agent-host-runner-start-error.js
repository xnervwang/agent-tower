// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A program the system cannot start, started through a runner of the conversation host (src/agent-host/runner.js,
 * runners.js): no such file, a file that is not executable, a script whose interpreter does not exist. The child the
 * host hands the engine gives 'error' with the system's reason and code before 'exit' and 'close', as child_process
 * gives it, so that each engine says why: Codex's app-server, Claude Code's link and OpenCode's connection all word
 * the reason from that 'error' rather than an exit with no code.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root }) => {
  if (process.platform === 'win32') { note('the runner checks run on Linux and macOS here; the window test covers Windows'); return; }
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createRunners } = H('runners.js');
  const base = tmp('runner-start-error');
  const missing = path.join(base, 'nowhere', 'prog');
  const noexec = path.join(base, 'plain.txt');
  fs.writeFileSync(noexec, 'not a program\n');
  fs.chmodSync(noexec, 0o644);
  const noInterp = path.join(base, 'script');
  fs.writeFileSync(noInterp, `#!${path.join(base, 'no-interpreter')}\necho hi\n`);
  fs.chmodSync(noInterp, 0o755);
  const log = [];
  const runners = createRunners({ d: dirs(tmp('runner-start-error-host')), node: process.execPath, log: (l) => log.push(l) });
  /* What a child says until it closes, or 'no close' when it has not closed within `ms`. */
  const events = (child, ms = 15000) => new Promise((resolve) => {
    const got = [];
    const t = setTimeout(() => resolve([...got, 'no close']), ms);
    child.on('error', (e) => got.push({ error: e.message, code: e.code, syscall: e.syscall }));
    child.on('exit', (code) => got.push({ exit: code }));
    child.on('close', () => { clearTimeout(t); resolve(got); });
  });

  {
    const got = [];
    for (const p of [missing, noexec, noInterp]) got.push(await events(runners.spawn(p, ['--flag'], { cwd: base, env: process.env })));
    eq(got, [
      [{ error: `spawn ${missing} ENOENT`, code: 'ENOENT', syscall: `spawn ${missing}` }, { exit: null }],
      [{ error: `spawn ${noexec} EACCES`, code: 'EACCES', syscall: `spawn ${noexec}` }, { exit: null }],
      [{ error: `spawn ${noInterp} ENOENT`, code: 'ENOENT', syscall: `spawn ${noInterp}` }, { exit: null }],
    ], 'a program the system cannot start gives the system\'s reason and code in error, then exit, as child_process does');
  }

  {
    const child = runners.spawn(missing, [], { cwd: base, env: process.env });
    const closed = new Promise((r) => child.on('close', r));
    await closed;
    eq(log.some((l) => l === `prog could not be started: spawn ${missing} ENOENT`), true,
      'with no one listening for error the host logs the reason instead of throwing');
  }

  {
    /* The runner itself cannot be started (its Node is not there): the host's log says so, naming the program. */
    const said = [];
    const broken = createRunners({ d: dirs(tmp('runner-start-error-node')), node: path.join(base, 'no-node'), log: (l) => said.push(l) });
    await events(broken.spawn(process.execPath, ['-e', '0'], { cwd: base, env: process.env }));
    eq(said.some((l) => /^node \(runner [0-9a-f]+\) did not start after \d+ ms: spawn .*no-node ENOENT$/.test(l)), true,
      "a runner that cannot be started is in the host's log, with its program, the runner and how long it was waited for");
  }

  {
    /* Its start fails once: the host does not go on looking for it as started and fail it again when the wait is over. */
    const quick = createRunners({ d: dirs(tmp('runner-start-error-once')), node: path.join(base, 'no-node'), log: () => {}, startMs: 300 });
    const child = quick.spawn(process.execPath, ['-e', '0'], { cwd: base, env: process.env });
    const got = [];
    child.on('error', () => got.push('error'));
    child.on('exit', () => got.push('exit'));
    child.on('close', () => got.push('close'));
    await new Promise((r) => setTimeout(r, 1500));
    eq(got, ['error', 'exit', 'close'], 'a runner that cannot be started fails its program once: one error, one exit and one close, none again once the wait for it is over');
  }

  {
    const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
    const engine = createEngine({ channels: () => [{ name: 'Bad', program: noInterp, args: [], env: {} }], env: { PATH: path.join(base, 'empty-path') },
      home: tmp('runner-start-error-home'), storageDir: tmp('runner-start-error-store'), spawn: runners.spawn, log: () => {} });
    let said = '';
    try { const c = await engine.createSession(base, {}); said = `started ${c.id}`; c.dispose(); } catch (e) { said = String((e && e.message) || e); } finally { await engine.dispose(); }
    eq([said.includes(`could not run: spawn ${noInterp} ENOENT`), said.includes('code null')], [true, false],
      'Codex started through the runner says the system\'s reason, not an exit with no code');
  }

  {
    const { startLink } = require(path.join(root, 'src', 'engines', 'claude', 'link.js'));
    const link = startLink({ command: noInterp, args: ['-p'], env: process.env }, { cwd: base, spawn: runners.spawn });
    const said = await new Promise((resolve) => {
      const t = setTimeout(() => resolve('no error'), 15000);
      link.onError((e) => { clearTimeout(t); resolve(e.message); });
    });
    eq(said, `spawn ${noInterp} ENOENT`, 'Claude Code\'s link has the reason through its onError');
  }

  {
    const { createConnection } = require(path.join(root, 'chat', 'src', 'opencode', 'client.js'));
    const child = runners.spawn(noInterp, ['acp'], { cwd: base, env: process.env });
    const said = await new Promise((resolve) => {
      const t = setTimeout(() => resolve('no exit'), 15000);
      createConnection(child, { onExit: (info) => { clearTimeout(t); resolve(info.message); } });
    });
    eq(said, `OpenCode could not run: spawn ${noInterp} ENOENT`, 'OpenCode\'s connection says it could not run, and why');
  }
};
