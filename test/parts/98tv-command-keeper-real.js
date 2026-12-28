// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The keeper of a command task's run (src/agent-host/command-run.js) as the host starts it: a Node process of its own,
 * told what to run on its standard input, running a real shell. It stops processes, so it runs only on a test machine
 * (AGENT_TOWER_TEST_MACHINE=1); elsewhere it says it cannot run here. Linux and macOS: the exit code and both pipes; a
 * run that ends though a process it left in the background holds the pipes; the time limit stopping the whole group, a
 * grandchild included; a command that ignores SIGTERM ended by SIGKILL. Windows: the exit code and both pipes through
 * cmd.exe; the time limit stopping the shell and what runs under it, with no window shown.
 */
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, note, wait }) => {
  if (process.env.AGENT_TOWER_TEST_MACHINE !== '1') { note('the keeper\'s real processes run only on a test machine (AGENT_TOWER_TEST_MACHINE=1)'); return; }
  const script = path.join(__dirname, '..', '..', 'src', 'agent-host', 'command-run.js');
  const win = process.platform === 'win32';
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; } };

  /* Starts the keeper on `line` as the host does, and resolves its result. */
  async function keep(line, { timeoutMs = 60000, waitMs = 40000 } = {}) {
    const dir = tmp('keeper-real');
    const runId = `${crypto.randomBytes(6).toString('hex')}-1`;
    const nonce = crypto.randomBytes(8).toString('hex');
    fs.writeFileSync(path.join(dir, 'owner.json'), JSON.stringify({ runId, nonce }));
    const shell = win ? { file: path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe'), args: ['/d', '/s', '/c', `"${line}"`], verbatim: true }
      : { file: '/bin/sh', args: ['-c', line], verbatim: false };
    const spec = Object.assign({ format: 1, runId, nonce, log: path.join(dir, 'run.log'), cwd: dir, env: Object.assign({}, process.env), timeoutMs }, shell);
    const k = cp.spawn(process.execPath, [script, dir], { stdio: ['pipe', 'ignore', 'ignore'], detached: true, windowsHide: true });
    k.stdin.end(JSON.stringify(spec));
    k.unref();
    const file = path.join(dir, `result-${runId}.json`);
    for (let t = 0; t < waitMs && !fs.existsSync(file); t += 100) await wait(100);
    const r = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
    return { r, dir, log: fs.existsSync(spec.log) ? fs.readFileSync(spec.log, 'utf8') : '', meta: JSON.parse(fs.readFileSync(path.join(dir, 'keeper.json'), 'utf8')) };
  }

  if (!win) {
    {
      const { r, log } = await keep('echo out; echo err >&2; exit 3');
      eq([r.exitCode, r.signal, /out\n/.test(log), /err\n/.test(log), r.leftBehind], [3, null, true, true, false], 'the exit code, and both pipes in the log');
    }
    {
      const began = Date.now();
      const { r, meta, dir } = await keep('sleep 30 & echo $! > bg.pid; echo started');
      const bg = Number(fs.readFileSync(path.join(dir, 'bg.pid'), 'utf8'));
      eq([r.exitCode, r.leftBehind, Date.now() - began < 15000, alive(bg)], [0, true, true, true], 'a run ends a few seconds after its shell, though a process it left holds the pipes, and that process is left running');
      try { process.kill(-meta.pgid, 'SIGKILL'); } catch (_) { /* gone */ }
    }
    {
      const { r, dir } = await keep('sleep 60 & echo $! > child.pid; sleep 60', { timeoutMs: 1500 });
      const child = Number(fs.readFileSync(path.join(dir, 'child.pid'), 'utf8'));
      await wait(300);
      eq([r.timedOut, alive(child)], [true, false], 'the time limit stops the whole group, the process the shell started included');
    }
    {
      const began = Date.now();
      const { r } = await keep("trap '' TERM; sleep 60 & wait", { timeoutMs: 1000, waitMs: 30000 });
      eq([r.timedOut, Date.now() - began >= 10000, r.leftBehind], [true, true, false], 'a command that ignores SIGTERM is ended by SIGKILL once the grace has gone by');
    }
  } else {
    {
      const { r, log } = await keep('echo out& echo err 1>&2& exit /b 3');
      eq([r.exitCode, /out/.test(log), /err/.test(log)], [3, true, true], 'through cmd.exe, the exit code and both pipes in the log');
    }
    {
      const { r, meta } = await keep('ping -n 60 127.0.0.1 > nul', { timeoutMs: 2000 });
      await wait(500);
      eq([r.timedOut, alive(meta.childPid)], [true, false], 'the time limit stops the shell and what runs under it');
    }
  }
};
