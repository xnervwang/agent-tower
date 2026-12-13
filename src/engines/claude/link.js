// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The one place the engine reaches a claude process (conversation.js): it starts the program and hands back the
 * process's input and output, which the stream-json protocol runs over (protocol.js), its error output and its exit.
 * Nothing else in the engine touches the process, so that a process kept running outside the extension host can take
 * its place by giving the same members.
 *
 * startLink(launch, { cwd, spawn }) starts launch = { command, args, env } (channels.js launchOf) and returns
 *   pid                    the process id
 *   input, output          the streams of stream-json lines to and from the program
 *   onError(fn)            fn(error) when the program could not be started
 *   onExit(fn)             fn(code, signal) when it has exited; a listener added after the exit is called at once
 *   onErrorOutput(fn)      fn(text) for each piece of its error output
 *   end()                  closes its input: the program finishes the turn it is in and exits
 *   kill(signal)           ends it
 * It throws when the program cannot be started at all.
 */
const childProcess = require('child_process');

function startLink(launch, { cwd, spawn = childProcess.spawn } = {}) {
  const win = process.platform === 'win32' && /\.(cmd|bat)$/i.test(launch.command);
  const quote = (a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);
  const o = { cwd, env: launch.env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true };
  const child = win ? spawn(quote(launch.command), launch.args.map(quote), { ...o, shell: true }) : spawn(launch.command, launch.args, o);
  let exited = null;
  const exits = [];
  child.on('exit', (code, signal) => {
    exited = { code, signal };
    for (const fn of exits.splice(0)) { try { fn(code, signal); } catch (_) { /* the others still run */ } }
  });
  if (child.stdin) child.stdin.on('error', () => { /* the process is gone; its exit is handled */ });
  if (child.stderr) child.stderr.setEncoding('utf8');
  return {
    pid: child.pid,
    input: child.stdin,
    output: child.stdout,
    onError(fn) { child.on('error', fn); },
    onExit(fn) {
      if (exited) { try { fn(exited.code, exited.signal); } catch (_) { /* its own */ } return; }
      exits.push(fn);
    },
    onErrorOutput(fn) { if (child.stderr) child.stderr.on('data', fn); },
    end() { try { if (child.stdin) child.stdin.end(); } catch (_) { /* gone */ } },
    kill(signal) { try { child.kill(signal); } catch (_) { /* gone */ } },
  };
}

module.exports = { startLink };
