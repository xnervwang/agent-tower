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
 *   onExit(fn)             fn(code, signal) when it has exited and its output has been read; a listener added after
 *                          that is called at once
 *   onErrorOutput(fn)      fn(text) for each piece of its error output
 *   end()                  closes its input: the program finishes the turn it is in and exits
 *   kill(signal)           ends it
 *   leaves                 whether leave() can keep the program for a later host: it runs in a runner (the spawned
 *                          child has checkpoint() and detach()) and has not exited
 *   leave(state, { keepInput })   for such a program: keeps `state` with the runner, closes the program's input, and
 *                          once the runner has that, lets go of it, so that the program goes on and a later host takes
 *                          it on; with `keepInput` the input stays open, the runner let go of at once, for a later host
 *                          that goes on writing to it. Resolves true, or false, doing nothing, for any other program
 *   keeps                  whether checkpoint() can keep a state with the runner: the spawned child has checkpoint()
 *                          and the program has not exited
 *   checkpoint(state)      for such a program: keeps `state` with the runner while the program goes on as it is, its
 *                          input open and the runner kept; true once kept, false for any other program or when the
 *                          runner does not keep it (let go of, stopped, its file not written)
 * It throws when the program cannot be started at all.
 *
 * adoptLink(child) gives the same members for a program a later host took on (src/agent-host/runners.js inventory():
 * a child with `kept`, the checkpoint, and follow(from)), whose output it reads once follow() is called.
 *
 * No shell is started, since `spawn` may be a runner's (src/agent-host/runners.js), which starts none. On Windows a
 * .cmd or .bat, such as the claude.cmd npm writes, is started as the program it runs, or else through cmd.exe
 * (shim.js windowsLaunch); the process is then that program's, which kill() and the runner's stop end.
 */
const childProcess = require('child_process');
const { windowsLaunch } = require('./shim');

const DRAIN_MS = 500;

/* platform and resolve (shim.js windowsLaunch's second argument: readFile, exists) are for the checks. */
function startLink(launch, { cwd, spawn = childProcess.spawn, platform = process.platform, resolve } = {}) {
  const run = platform === 'win32' ? windowsLaunch(launch, resolve) : launch;
  return linkOf(spawn(run.command, run.args, { cwd, env: launch.env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }));
}

/* The link of a program a later host took on (see above). */
function adoptLink(child) { return linkOf(child); }

function linkOf(child) {
  let exited = null;
  const exits = [];
  /* The exit is reported once its output and error output have been read to their end, so that what the program said
     last is in hand; at most DRAIN_MS after it, since a command the program left running can hold the pipes open. */
  const drained = (stream) => new Promise((resolve) => {
    if (!stream || stream.readableEnded || stream.destroyed) { resolve(); return; }
    stream.once('end', resolve);
    stream.once('close', resolve);
  });
  child.on('exit', (code, signal) => {
    let timer = null;
    Promise.race([Promise.all([drained(child.stdout), drained(child.stderr)]), new Promise((resolve) => { timer = setTimeout(resolve, DRAIN_MS); })])
      .then(() => {
        clearTimeout(timer);
        exited = { code, signal };
        for (const fn of exits.splice(0)) { try { fn(code, signal); } catch (_) { /* the others still run */ } }
      });
  });
  if (child.stdin) child.stdin.on('error', () => { /* the process is gone; its exit is handled */ });
  if (child.stderr) child.stderr.setEncoding('utf8');
  return {
    /* Read when asked: a runner's child (the conversation host) has its pid only once the runner is up. */
    get pid() { return child.pid; },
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
    get leaves() { return !exited && typeof child.checkpoint === 'function' && typeof child.detach === 'function'; },
    get keeps() { return !exited && typeof child.checkpoint === 'function'; },
    checkpoint(state) {
      if (exited || typeof child.checkpoint !== 'function') return false;
      try { return child.checkpoint(state) === true; } catch (_) { return false; }
    },
    leave(state, { keepInput = false } = {}) {
      if (exited || typeof child.checkpoint !== 'function' || typeof child.detach !== 'function') return Promise.resolve(false);
      let kept = false;
      try { kept = child.checkpoint(state) === true; } catch (_) { kept = false; }
      if (!kept) return Promise.resolve(false);
      if (keepInput) { try { child.detach(); } catch (_) { /* gone */ } return Promise.resolve(true); }
      /* The input's end reaches the runner before the connection to it closes. */
      return new Promise((resolve) => {
        const go = () => { try { child.detach(); } catch (_) { /* gone */ } resolve(true); };
        const input = child.stdin;
        if (!input || input.writableFinished || input.destroyed) { go(); return; }
        input.once('finish', go);
        input.once('error', go);
        try { input.end(); } catch (_) { go(); }
      });
    },
  };
}

module.exports = { startLink, adoptLink, DRAIN_MS };
