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
 * On Windows `detached` is what lets the host outlive the window. libuv puts every child a Node process starts without
 * `detached` in a Job Object of that process's own. The Job Object ends those children when the process exits.
 * libuv leaves a detached child out of it. The Job Object also lets its members' own children start outside it.
 * In a desktop window the extension host's exit therefore does not end the host. The chat window test's host-detach
 * step checks that the host goes on after the window has closed. Over Remote-SSH, VS Code's server forks the window's
 * extension host, so the extension host is in the server's Job Object. The extension host starts the host detached,
 * so the host is in neither Job Object and goes on when the server exits. test/parts/98-agent-host.js checks this
 * with stand-ins for the server and the extension host. windowsHide gives the host no window.
 *
 * Windows' OpenSSH server leaves an SSH session's processes running when the session ends, whether the client goes
 * away or sshd's own processes for that session are ended (OpenSSH for Windows 8.1, 9.5 and 10.4). So the host, its
 * runners and their programs go on when a Remote-SSH connection drops and answer on their pipes. Starting the host
 * through WMI's Win32_Process.Create puts it outside every Job Object, but this is not needed. WMI refuses the call
 * ("Access denied") when the user is logged on over SSH and is not an administrator.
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

/*
 * Run as a script, `<node> launch.js --start <main> <base>` starts `main` for the files under <base> with the Node that
 * runs it (VS Code's program run as Node keeps ELECTRON_RUN_AS_NODE=1) and prints the host's pid, 0 when it did not
 * start. The Windows launcher (launcher-win.js) starts the host so, from the host's own copy: Windows PowerShell cannot
 * hand a process it leaves running a file to write its output to.
 */
function startFromArgs(argv, { out = (t) => process.stdout.write(t), start = launch } = {}) {
  const [flag, main, base] = argv;
  if (flag !== '--start' || !main || !base) { out('0'); return 64; }
  const d = require('./dirs').dirs(path.resolve(base));
  const node = { command: process.execPath, env: process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {} };
  out(String(start({ main, d, node }) || 0));
  return 0;
}

if (require.main === module) process.exitCode = startFromArgs(process.argv.slice(2));

module.exports = { launch, logOf, startFromArgs };
