// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Starts and stops a `codex app-server` process, as Codex's own VS Code extension does. The engine runs one for each
 * channel and loads that channel's conversations in it (src/engines/codex/index.js).
 *
 * Notifications and the app-server's requests go to the handlers given to startAppServer(). When the process exits,
 * pending requests fail, onExit gets the code or signal with the end of its stderr, and the handle is closed for good.
 *
 * In the conversation host the program runs in a runner (src/agent-host/runners.js), which outlives the host. The
 * handle's checkpoint(state) stores a state with the runner, and detach() releases the program without stopping it,
 * leaving its standard input open. A later host takes the program over with adoptAppServer(), which returns the same
 * kind of handle for the runner it is given. It does not send initialize again, since the app-server already had it
 * over the same stdio pipe.
 */
const cp = require('child_process');
const { createRpc } = require('./rpc');

const STDERR_KEEP = 8000;
const INIT_TIMEOUT_MS = 30000;
/* How long stop() waits after closing stdin and sending SIGTERM before SIGKILL. */
const KILL_AFTER_MS = 3000;

/*
 * launch: { program, args, env }, with env as the child's whole environment. opts: clientInfo { name, title, version },
 * onNotification(method, params), onRequest(method, params, id), onExit({ code, signal, error, message, stderr }),
 * log(line), spawn (the conversation host's runners, or a stand-in for tests), initTimeoutMs, keepSegments (how many
 * segments of the output a runner keeps: src/agent-host/runner.js).
 */
async function startAppServer(launch, opts = {}) {
  const log = (line) => { try { if (opts.log) opts.log(line); } catch (_) { /* not logged */ } };
  const spawn = opts.spawn || cp.spawn;
  let stderr = '';
  let child;
  try {
    child = spawn(launch.program, launch.args, { stdio: ['pipe', 'pipe', 'pipe'], env: launch.env, windowsHide: true,
      ...(Number.isInteger(opts.keepSegments) && opts.keepSegments > 0 ? { keepSegments: opts.keepSegments } : {}) });
  } catch (e) {
    throw Object.assign(new Error(`codex app-server could not start: ${e.message}`), { cause: e });
  }
  if (child.stderr) {
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-STDERR_KEEP); });
  }
  const conn = connect(child, opts, log, () => stderr);

  let init;
  try {
    init = await conn.rpc.request('initialize', {
      clientInfo: opts.clientInfo || { name: 'codex-engine', title: null, version: '0' },
      capabilities: { experimentalApi: true },
    }, { timeoutMs: opts.initTimeoutMs || INIT_TIMEOUT_MS });
  } catch (e) {
    try { child.kill(); } catch (_) { /* gone */ }
    const tail = (conn.exited && conn.exited.stderr) || stderr;
    throw Object.assign(new Error(`codex app-server did not start: ${e.message}${tail ? ` (${tail.slice(-400).trim()})` : ''}`), { cause: e });
  }
  conn.rpc.notify('initialized');
  return handleOf(child, conn, init || {}, () => stderr);
}

/*
 * Takes over the app-server an earlier conversation host left running in runner `child` (a RunnerChild of
 * src/agent-host/runners.js with follow()), without sending initialize. Returns the same handle as startAppServer();
 * its `info` is opts.info, the initialize answer the earlier host got. opts: offset (the byte offset the caller will
 * follow the runner from), nextId (the first id of
 * this connection's requests), and the handlers and log of startAppServer(). Nothing is read until the caller calls
 * child.follow(offset).
 */
function adoptAppServer(child, opts = {}) {
  const log = (line) => { try { if (opts.log) opts.log(line); } catch (_) { /* not logged */ } };
  let stderr = '';
  if (child.stderr) {
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-STDERR_KEEP); });
  }
  const conn = connect(child, opts, log, () => stderr);
  return handleOf(child, conn, opts.info && typeof opts.info === 'object' ? opts.info : {}, () => stderr);
}

/* The JSON-RPC connection to `child` with the handlers of `opts`; `exited` is set to the exit info and the end of
   stderr. */
function connect(child, opts, log, stderrOf) {
  const out = { rpc: null, exited: null };
  out.rpc = createRpc(child, {
    log,
    offset: opts.offset,
    nextId: opts.nextId,
    afterLine: opts.afterLine,
    onNotification: (m, p) => { if (opts.onNotification) opts.onNotification(m, p); },
    onRequest: (m, p, id) => {
      if (!opts.onRequest) throw { code: -32601, message: `Method not found: ${m}` };
      return opts.onRequest(m, p, id);
    },
    onExit: (info) => {
      const stderr = stderrOf();
      out.exited = { ...info, stderr: stderr.slice(-2000) };
      log(`codex app-server ended: ${info.message}${stderr ? `; stderr: ${stderr.slice(-400).trim()}` : ''}`);
      if (opts.onExit) { try { opts.onExit(out.exited); } catch (_) { /* reported */ } }
    },
  });
  return out;
}

function handleOf(child, conn, info, stderrOf) {
  const { rpc } = conn;
  let stopping = null;
  let detached = false;
  return {
    rpc,
    pid: child.pid,
    /* initialize's result: { userAgent, codexHome, platformFamily, platformOs }. */
    info,
    get exited() { return conn.exited; },
    /* How many requests sent to it have had no answer yet (rpc.js). */
    get pending() { return rpc.pending; },
    request: (method, params, o) => rpc.request(method, params, o),
    notify: (method, params) => rpc.notify(method, params),
    stderr: stderrOf,
    /* Whether the program runs in a runner that keeps a checkpoint for a later conversation host. */
    get durable() { return !!child && typeof child.checkpoint === 'function' && typeof child.detach === 'function' && !detached; },
    /* Keeps `state` with the runner; false without a runner, or after detach(). */
    checkpoint(state) {
      if (detached || !child || typeof child.checkpoint !== 'function') return false;
      try { return child.checkpoint(state) === true; } catch (_) { return false; }
    },
    /* Releases the program for the next conversation host without stopping it. */
    get detached() { return detached; },
    detach() {
      if (detached) return;
      detached = true;
      rpc.detach();
      try { if (typeof child.detach === 'function') child.detach(); } catch (_) { /* gone */ }
    },
    stop() {
      if (stopping) return stopping;
      stopping = new Promise((resolve) => {
        if (conn.exited || detached) { resolve(); return; }
        const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch (_) { /* gone */ } }, KILL_AFTER_MS);
        child.once('exit', () => { clearTimeout(timer); resolve(); });
        try { child.stdin.end(); } catch (_) { /* closed */ }
        try { child.kill('SIGTERM'); } catch (_) { /* gone */ }
      });
      return stopping;
    },
  };
}

module.exports = { startAppServer, adoptAppServer, KILL_AFTER_MS };
