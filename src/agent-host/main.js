// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host's process (host.js), started by a window (launch.js) from the copy install.js made:
 *
 *   <node> main.js [--home <folder>]
 *
 * --home is the folder of dirs.js (by default ~/.agent-tower, or AGENT_TOWER_HOST_HOME). The engines are
 * src/engines/index.js with the contexts the windows send (context.js), and they start their programs through runners
 * (runners.js) on this same Node. What the host and its engines log goes to run/<host>/host.log, moved aside to .1, .2
 * and .3 as it passes LOG_MAX; nothing a conversation says is logged. An exception nothing caught is logged and the
 * host goes on, as VS Code's extension host does: it may be running other conversations.
 *
 * Once it listens, the host removes the copies of older versions (install.js) and of other Nodes (node.js) that it
 * does not run from: being the only host, nothing else runs from them.
 *
 * Beside the engines it runs the host's modules (modules.js): the supervisors and the messages between conversations,
 * carried out here while a window asks it to.
 */
const fs = require('fs');
const path = require('path');

const LOG_MAX = 5 * 1024 * 1024;
const LOGS_KEPT = 3;

function argOf(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : '';
}

/* A log function that appends to `file` and moves it aside past LOG_MAX. */
function logTo(file) {
  let size = 0;
  try { size = fs.statSync(file).size; } catch (_) { size = 0; }
  const rotate = () => {
    for (let i = LOGS_KEPT - 1; i >= 1; i--) { try { fs.renameSync(`${file}.${i}`, `${file}.${i + 1}`); } catch (_) { /* none */ } }
    try { fs.renameSync(file, `${file}.1`); } catch (_) { /* none */ }
    size = 0;
  };
  return (line) => {
    const text = `${new Date().toISOString()} [${process.pid}] ${line}\n`;
    try {
      if (size + text.length > LOG_MAX) rotate();
      fs.appendFileSync(file, text, { mode: 0o600 });
      size += text.length;
    } catch (_) { /* nowhere to write */ }
  };
}

/* Removes the folders under `dir` other than `keep` whose names match `pattern`. */
function prune(dir, keep, pattern, log) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch (_) { return; }
  for (const n of names) {
    if (n === keep || !pattern.test(n)) continue;
    try { fs.rmSync(path.join(dir, n), { recursive: true, force: true }); log(`removed ${path.join(dir, n)}, which no host runs from`); } catch (_) { /* in use */ }
  }
}

function main(argv = process.argv.slice(2)) {
  const dirsOf = require('./dirs');
  const base = argOf(argv, '--home') ? path.resolve(argOf(argv, '--home')) : dirsOf.home();
  const d = dirsOf.dirs(base);
  try { fs.mkdirSync(d.run, { recursive: true, mode: 0o700 }); } catch (_) { /* logged below if it matters */ }
  const log = logTo(path.join(d.run, 'host.log'));
  process.on('uncaughtException', (e) => log(`uncaught: ${(e && e.stack) || e}`));
  process.on('unhandledRejection', (e) => log(`unhandled rejection: ${(e && e.stack) || e}`));
  /* A host started from a terminal has no terminal to lose. */
  process.on('SIGHUP', () => {});

  let version = '';
  try { version = String(require('../../package.json').version || ''); } catch (_) { version = ''; }
  const { createContexts } = require('./context');
  const { createHost } = require('./host');
  const { createRunners } = require('./runners');
  /* The build this host runs (handoff.js): the hash its copy's folder is named after. */
  const own = path.relative(d.host, path.resolve(__dirname, '..', '..')).split(path.sep)[0];
  const copy = own && !own.startsWith('..') ? /^[0-9A-Za-z._]+-([0-9a-f]{12})$/.exec(own) : null;
  const runners = createRunners({ d, node: process.execPath, nodeEnv: process.env.ELECTRON_RUN_AS_NODE ? { ELECTRON_RUN_AS_NODE: '1' } : {}, log });
  const contexts = createContexts({ log, spawn: runners.spawn, d });
  const host = createHost({
    d,
    version,
    build: copy ? copy[1] : '',
    log,
    runners,
    makeBackend: () => {
      const { createBackend } = require('../engines');
      return createBackend({ engines: contexts.contexts(), log });
    },
    onConfigure: (params) => { contexts.update(params); },
    currentEnv: () => contexts.lastEnv(),
    withEnv: (env, fn) => contexts.withEnv(env, fn),
    onRestart: (o) => contexts.setOpenCode(o),
    modules: [require('./modules').create({ engines: require('./remote').HOST_ENGINES, log })],
    /* Whether OpenCode's conversations run tools without asking, from the options the windows gave it. */
    runsUnasked: (engine) => {
      if (engine !== 'opencode') return null;
      const c = contexts.contexts().opencode;
      const o = c && typeof c.opencode === 'function' ? c.opencode() : null;
      return o ? !require('../../chat/src/opencode/server').asksFirst({ permissions: o.permissions !== false, env: o.env || {} }) : null;
    },
    onExit: () => { setTimeout(() => process.exit(0), 50); },
  });
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { log(`${sig}: stopping`); host.close({}); });
  host.listen().then((r) => {
    if (!r.listening) {
      log('another conversation host answers already; this one exits');
      process.exit(0);
    }
    if (copy) prune(d.host, own, /^[0-9A-Za-z._]+-[0-9a-f]{12}$/, log);
    const runtime = path.relative(d.runtime, process.execPath).split(path.sep)[0];
    prune(d.runtime, runtime && !runtime.startsWith('..') ? runtime : '', /^[0-9a-f]{16}$/, log);
  }, (e) => {
    log(`could not listen on ${d.socket}: ${(e && e.stack) || e}`);
    process.exit(1);
  });
  return host;
}

if (require.main === module) main();

module.exports = { main, logTo };
