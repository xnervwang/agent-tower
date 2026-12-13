// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * One `codex app-server` process for a window, as Codex's own VS Code extension runs one: every conversation the
 * window shows is loaded in it. start() spawns the program a channel names (src/engines/channels.js), sends
 * `initialize` and `initialized`, and resolves with the handle; it rejects when the process cannot start or does not
 * answer.
 *
 * Notifications and the app-server's requests go to the handlers given to start(). When the process exits, pending
 * requests fail, onExit gets the code or signal with the end of its stderr, and the handle is closed for good: a new
 * start() makes a new process. The harness stays Codex's: AGENTS.md, skills, hooks and plugins load as Codex loads them
 * from its CODEX_HOME.
 */
const cp = require('child_process');
const { createRpc } = require('./rpc');

const STDERR_KEEP = 8000;
const INIT_TIMEOUT_MS = 30000;
/* How long stop() waits after closing stdin and sending SIGTERM before SIGKILL. */
const KILL_AFTER_MS = 3000;

/*
 * launch: { program, args, env }, the whole command line and environment. opts: clientInfo { name, title, version },
 * onNotification(method, params), onRequest(method, params, id), onExit({ code, signal, error, message, stderr }),
 * log(line), spawn (for tests), initTimeoutMs.
 */
async function startAppServer(launch, opts = {}) {
  const log = (line) => { try { if (opts.log) opts.log(line); } catch (_) { /* not logged */ } };
  const spawn = opts.spawn || cp.spawn;
  let stderr = '';
  let exited = null;
  let child;
  try {
    child = spawn(launch.program, launch.args, { stdio: ['pipe', 'pipe', 'pipe'], env: launch.env, windowsHide: true });
  } catch (e) {
    throw Object.assign(new Error(`codex app-server could not start: ${e.message}`), { cause: e });
  }
  if (child.stderr) {
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-STDERR_KEEP); });
  }
  const rpc = createRpc(child, {
    log,
    onNotification: (m, p) => { if (opts.onNotification) opts.onNotification(m, p); },
    onRequest: (m, p, id) => {
      if (!opts.onRequest) throw { code: -32601, message: `Method not found: ${m}` };
      return opts.onRequest(m, p, id);
    },
    onExit: (info) => {
      exited = { ...info, stderr: stderr.slice(-2000) };
      log(`codex app-server ended: ${info.message}${stderr ? `; stderr: ${stderr.slice(-400).trim()}` : ''}`);
      if (opts.onExit) { try { opts.onExit(exited); } catch (_) { /* reported */ } }
    },
  });

  let init;
  try {
    init = await rpc.request('initialize', {
      clientInfo: opts.clientInfo || { name: 'codex-engine', title: null, version: '0' },
      capabilities: { experimentalApi: true },
    }, { timeoutMs: opts.initTimeoutMs || INIT_TIMEOUT_MS });
  } catch (e) {
    try { child.kill(); } catch (_) { /* gone */ }
    const tail = (exited && exited.stderr) || stderr;
    throw Object.assign(new Error(`codex app-server did not start: ${e.message}${tail ? ` (${tail.slice(-400).trim()})` : ''}`), { cause: e });
  }
  rpc.notify('initialized');

  let stopping = null;
  return {
    rpc,
    pid: child.pid,
    /* initialize's result: { userAgent, codexHome, platformFamily, platformOs }. */
    info: init || {},
    get exited() { return exited; },
    request: (method, params, o) => rpc.request(method, params, o),
    notify: (method, params) => rpc.notify(method, params),
    stderr: () => stderr,
    stop() {
      if (stopping) return stopping;
      stopping = new Promise((resolve) => {
        if (exited) { resolve(); return; }
        const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch (_) { /* gone */ } }, KILL_AFTER_MS);
        child.once('exit', () => { clearTimeout(timer); resolve(); });
        try { child.stdin.end(); } catch (_) { /* closed */ }
        try { child.kill('SIGTERM'); } catch (_) { /* gone */ }
      });
      return stopping;
    },
  };
}

module.exports = { startAppServer, KILL_AFTER_MS };
