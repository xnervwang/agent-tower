// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Starts a conversation host (main.js) apart from VS Code, with the Node node.js picks, in a process group and session
 * of its own (detached; on Linux and macOS its parent becomes process 1 once the window's extension host is gone), its
 * output appended to run/<host>/host.log. Over Remote-SSH the extension host runs on the remote machine, and so does
 * the host.
 *
 * On Windows `detached` is what lets the host outlive the window: libuv puts every other child of a Node process, here
 * the window's extension host, in a Job Object of its own that ends them when that process exits, and leaves a
 * detached one out of it. windowsHide gives the host no window. The chat window test's host-detach step checks there
 * that the host goes on after the window has closed.
 *
 * The host gets this window's environment without the variables that tie a process to this extension host
 * (context.js windowEnv), plus what node.js says its Node needs.
 */
const childProcess = require('child_process');
const fs = require('fs');
const path = require('path');
const { windowEnv } = require('./context');
const { pickNode } = require('./node');

/* The host's log, beside the folders of its instances: it stays when an instance's folder goes. */
const logOf = (d) => path.join(d.run, 'host.log');

/*
 * Starts `main` (install.js) for the files under `d` (dirs.js). Returns the child's pid, or 0 when it could not
 * start. spawn and node are test seams.
 */
function launch({ main, d, env = process.env, spawn = childProcess.spawn, node = null, log = () => {} }) {
  fs.mkdirSync(d.run, { recursive: true, mode: 0o700 });
  const n = node || pickNode({ runtimeDir: d.runtime, env, log });
  let out = 'ignore';
  try { out = fs.openSync(logOf(d), 'a', 0o600); } catch (e) { log(`the host's log: ${e.message}`); }
  try {
    const child = spawn(n.command, [main, '--home', d.base], { detached: true, stdio: ['ignore', out, out], env: { ...windowEnv(env), ...n.env }, cwd: d.base, windowsHide: true });
    child.on('error', (e) => log(`starting the conversation host failed: ${e.message}`));
    child.unref();
    return child.pid || 0;
  } catch (e) {
    log(`starting the conversation host failed: ${e.message}`);
    return 0;
  } finally {
    if (typeof out === 'number') { try { fs.closeSync(out); } catch (_) { /* closed */ } }
  }
}

module.exports = { launch, logOf };
