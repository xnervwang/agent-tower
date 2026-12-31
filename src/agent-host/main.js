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
 * Once it listens, the host removes the copies of the extension (install.js) and of Node (node.js) that it does not
 * run from. Those are this machine's (dirs.js run/<machine>/host, run/<machine>/runtime), so only a host of this machine
 * may run from one: while another does, as an earlier host that hands its conversations over one at a time goes on
 * beside this one, nothing is removed, and the host looks again every TIDY_RETRY_MS until it is gone. It keeps the
 * copy of the claimed build (handoff.js build.json) all the same, which the windows start next when it is newer than
 * this one's. The folders that builds before this layout shared between machines (dirs.js legacyHost, legacyRuntime)
 * it empties the same way, but only while no other machine has a folder under run/: a host of another machine may run
 * from them, and that cannot be told from here.
 *
 * Beside the engines it runs the host's modules: the supervisors and the messages between conversations (modules.js),
 * carried out here while a window asks it to, and the scheduled tasks (schedules.js), while the windows' switch is on.
 *
 * Each window's configure keeps that window's engine settings for its first folder (no-window.js, engines-config.js),
 * and a host no window configures loads the engines with the newest of them and the login shell's environment while
 * scheduled tasks are on.
 */
const fs = require('fs');
const path = require('path');
const { removeAside } = require('./files');

const LOG_MAX = 5 * 1024 * 1024;
const LOGS_KEPT = 3;
/* How often a host that found another host of this machine running looks again before it removes the copies. */
const TIDY_RETRY_MS = 60000;
const { COPY_NAME } = require('./install');
const NODE_NAME = /^[0-9a-f]{16}$/;
/* A folder moved aside to be removed (files.js removeAside), and the name it had. */
const ASIDE = /^(.+)\.stale-[0-9a-f]{8}$/;
/* The temporary folder a copy of the host is made in before its move into place (install.js), and the copy's name. */
const PART = /^(.+)\.\d+\.[0-9a-f]{8}\.tmp$/;
/* A copy changed this recently is not removed: a window that has just made or found it (install.js, which marks a
   copy it finds) may not have claimed it yet (handoff.js claim(), which it writes right after), and a host that tidies
   in between would take away the copy that window then starts. One no host runs from is removed by the next host that
   starts after that. */
const YOUNG_MS = 10 * 60 * 1000;
/* A temporary folder this old is no copy in the making: a copy takes seconds, and one that stopped part way, as an
   editor killed in the middle of install() leaves it, is never moved into place. */
const PART_OLD_MS = 60 * 60 * 1000;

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

/* The first folder of `p` under `dir`, or '' when `p` is not under it. Both are compared with their links resolved:
   Node runs this script from its real path, while `dir` may be reached through a link, a home folder that is one. */
function folderUnder(dir, p) {
  const real = (x) => { try { return fs.realpathSync.native(x); } catch (_) { return path.resolve(x); } };
  const rel = path.relative(real(dir), real(p));
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel.split(path.sep)[0] : '';
}

/* Removes the folders under `dir` whose names match `pattern`, but those of `keep` and those changed in the last
   `young` ms (YOUNG_MS). Each is moved aside first (files.js removeAside), so that a removal that stops part way, as one
   does on Windows at a file another process holds open, leaves no broken folder under the name a window installs to
   (install.js install()); one Windows refuses to move stays whole. A folder left aside by such a removal is removed as
   well, and a temporary folder of such a name not changed in the last `partOld` ms (PART_OLD_MS). */
function prune(dir, keep, pattern, log, { now = Date.now(), young = YOUNG_MS, partOld = PART_OLD_MS } = {}) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch (_) { return; }
  const age = (n) => { try { return now - fs.statSync(path.join(dir, n)).mtimeMs; } catch (_) { return -1; } };
  for (const n of names) {
    const aside = ASIDE.exec(n);
    if (aside && pattern.test(aside[1])) { try { fs.rmSync(path.join(dir, n), { recursive: true, force: true }); } catch (_) { /* in use */ } continue; }
    const part = PART.exec(n);
    if (part && pattern.test(part[1])) {
      if (age(n) > partOld) { try { fs.rmSync(path.join(dir, n), { recursive: true, force: true }); log(`removed ${path.join(dir, n)}, a copy left part made`); } catch (_) { /* in use */ } }
      continue;
    }
    if (keep.includes(n) || !pattern.test(n) || age(n) < young) continue;
    if (removeAside(path.join(dir, n))) log(`removed ${path.join(dir, n)}, which no host runs from`);
  }
}

/* Whether a host of this machine other than this process runs: an instance folder (dirs.js run/<machine>/instances)
   whose state.json names a live process. Which copy and which Node it runs from is not known here. */
function otherHostRuns(d, alive = require('./files').processAlive) {
  let names = [];
  try { names = fs.readdirSync(d.instances); } catch (_) { return false; }
  for (const n of names) {
    let st = null;
    try { st = JSON.parse(fs.readFileSync(path.join(d.instances, n, 'state.json'), 'utf8')); } catch (_) { st = null; }
    const pid = st ? Number(st.pid) : 0;
    if (pid > 0 && pid !== process.pid && alive(pid)) return true;
  }
  return false;
}

/* Whether a machine other than this one has a folder under run/ of the home folder (dirs.js), which says it shares the
   home folder and may run a host from the folders that builds before this layout shared. */
function otherMachines(d) {
  let names = [];
  try { names = fs.readdirSync(path.dirname(d.run)); } catch (_) { return false; }
  return names.some((n) => n !== path.basename(d.run));
}

/* Removes the folders under `dir` and, while no other machine shares the home folder, under `legacy` whose names match
   `pattern`, but those of `keep`; nothing while another host of this machine runs. Returns whether it looked. */
function pruneBoth(d, dir, legacy, keep, pattern, log, opts = {}) {
  if (otherHostRuns(d)) return false;
  prune(dir, keep, pattern, log, opts);
  if (legacy && !otherMachines(d)) prune(legacy, keep, pattern, log, opts);
  return true;
}

/* Removes the copies under d.host (install.js), and those builds before this layout left under d.legacyHost, but
   `own`, the one this host runs from, and the claimed build's. Returns false, removing nothing, while another host of
   this machine runs. */
function pruneHosts(d, own, log, opts = {}) {
  const c = require('./handoff').readClaim(d);
  const claimed = c && c.main ? path.basename(path.resolve(path.dirname(c.main), '..', '..')) : '';
  return pruneBoth(d, d.host, d.legacyHost, [own, claimed].filter(Boolean), COPY_NAME, log, opts);
}

/* Removes the copies of Node under d.runtime (node.js), and those under d.legacyRuntime, but the folders named in
   `own`, the one this host runs on. Returns false, removing nothing, while another host of this machine runs. */
function pruneRuntimes(d, own, log, opts = {}) {
  return pruneBoth(d, d.runtime, d.legacyRuntime, (own || []).filter(Boolean), NODE_NAME, log, opts);
}

/* How long a model's request for a task that starts new Codex conversations waits for the engine to say how they
   start (codexStartsIn), which may first start Codex's app-server. */
const STARTS_WAIT_MS = 20e3;

/* Promise of the permission mode, in src/schedules/permission.js's words, that a new Codex conversation in folder
   `cwd` starts in, from the approval settings Codex engine `e` says it starts with (newConversationPolicy); '' where
   there is no engine, or it says none, fails or has not answered within `waitMs`. */
async function codexStartsIn(e, cwd, { waitMs = STARTS_WAIT_MS } = {}) {
  if (!e || typeof e.newConversationPolicy !== 'function') return '';
  let timer = null;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), waitMs); });
  let p = null;
  try { p = await Promise.race([Promise.resolve().then(() => e.newConversationPolicy({ cwd: String(cwd || '') })), late]); } catch (_) { p = null; } finally { clearTimeout(timer); }
  return p ? require('../schedules/permission').READERS.codex({ policy: () => p }) : '';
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
  /* The build this host runs (handoff.js): the hash its copy's folder is named after. A window of a build from before
     the copies moved under run/<machine>/ starts the copy it made in the folder those builds shared (dirs.js legacyHost). */
  const ownDir = path.resolve(__dirname, '..', '..');
  const own = folderUnder(d.host, ownDir) || folderUnder(d.legacyHost, ownDir);
  const copy = own ? COPY_NAME.exec(own) : null;
  /* When VS Code installed that build: the copy's manifest is the extension's, install stamp and all (install.js). */
  const installed = require('../build-order').buildOrder(path.resolve(__dirname, '..', '..')).installed;
  const runners = createRunners({ d, node: process.execPath, nodeEnv: process.env.ELECTRON_RUN_AS_NODE ? { ELECTRON_RUN_AS_NODE: '1' } : {}, log });
  /* What an engine does for one of its conversations reads the channels and settings of the window the host keeps for
     it (context.js inConversation). */
  let host = null;
  const contexts = createContexts({ log, spawn: runners.spawn, d, envOf: (engine, id) => (host ? host.envOf(engine, id) : null),
    markOf: (engine, id) => (host ? host.markOf(engine, id) : null) });
  /* Each window's settings kept for its first folder, and the engines loaded with them when no window comes
     (no-window.js). */
  const noWindow = require('./no-window');
  const keep = noWindow.createKeeper({ d, log, writer: () => require('../schedules/format').writerStamp({ build: copy ? copy[1] : '', version, installed }) });
  /* The engines' backend makeBackend made, for the calls only one engine has (newConversationPolicy below). */
  let engines = null;
  host = createHost({
    d,
    version,
    build: copy ? copy[1] : '',
    installed,
    log,
    runners,
    /* A window's list of one engine's conversations names that engine (list-wanted.js): the others start nothing for it. */
    makeBackend: () => {
      const { createBackend } = require('../engines');
      /* The models and efforts used last, which the windows keep, for the new conversations the host starts itself. */
      const kept = require('../engines/start-choice').createKept({ log });
      engines = createBackend({ engines: contexts.contexts(), log, kept });
      return require('../list-wanted').wanted(engines);
    },
    onConfigure: (params, previous, from, opts) => {
      contexts.update(params, previous, from, opts);
      if (!(opts && opts.alone)) keep(params, from);
    },
    noWindowConfigure: noWindow.createNoWindowConfigure({ d }),
    currentEnv: () => contexts.lastEnv(),
    withEnv: (env, fn) => contexts.withEnv(env, fn),
    /* Where a conversation's engine and the work plan keep its files follows from these, not from this process's own
       environment, which has neither CLAUDE_CONFIG_DIR nor CODEX_HOME when the launcher started the host. */
    engineEnv: (engine, id, channel) => contexts.engineEnv(engine, id, channel),
    engineEnvs: (engine, id) => contexts.engineEnvs(engine, id),
    onRestart: (o) => contexts.setOpenCode(o),
    openCodeChanged: () => contexts.takeOpenCode(),
    openCodeOffered: (o) => contexts.offerOpenCode(o),
    openCodeNow: () => contexts.openCodeNow(),
    modules: [require('./modules').create({ engines: require('./remote').HOST_ENGINES, log }),
      /* The scheduled tasks, whose files carry this build in their writer stamps: they send their prompts to the
         conversations, keep the system's entry that starts the host with VS Code closed, and run nothing once
         Agent Tower is uninstalled from a host no window reached. */
      require('./schedules').create({ base: d.base, dirs: d, info: { build: copy ? copy[1] : '', version, installed }, log,
        deliver: true, autostart: require('./autostart'), uninstalled: true,
        /* The permission mode a new conversation in folder `cwd` starts in, as its engine chooses it. Claude Code's
           (src/engines/claude/index.js initialMode, then the folder's or the user's defaultMode): the window's initial
           mode, else conversation.js settingsMode() of the folder and of the Claude Code folder of the machine's
           environment. Codex's, as the Codex engine starts one (codexStartsIn). '' for another engine, or when none is
           named. */
        startsIn: (engine, cwd) => {
          if (engine === 'codex') return codexStartsIn(engines && typeof engines.engine === 'function' ? engines.engine('codex') : null, cwd);
          if (engine !== 'claude') return '';
          try {
            const c = contexts.contexts().claude;
            const first = require('../engines/claude/launch').startingMode(c && typeof c.claudeSettings === 'function' ? c.claudeSettings() : null);
            if (first) return first;
            const home = require('../engines/claude/sessions').homeOf(contexts.engineEnv('claude', '', '') || process.env);
            return require('../engines/claude/conversation').settingsMode(cwd, home);
          } catch (_) { return ''; }
        } })],
    /* Whether OpenCode's conversations run tools without asking, from the options the windows gave it; whether
       Antigravity's do, from whether its first channel, the one agy starts with, passes agy
       --dangerously-skip-permissions (chat/src/antigravity/index.js runner args). */
    runsUnasked: (engine) => {
      if (engine === 'antigravity') {
        const a = contexts.contexts().antigravity;
        if (!a || typeof a.channels !== 'function') return null;
        let first = null;
        try { first = (a.channels() || [])[0] || null; } catch (_) { first = null; }
        if (!first) return null;
        return require('../schedules/permission').skipsPermissions(first.args);
      }
      if (engine !== 'opencode') return null;
      const c = contexts.contexts().opencode;
      const o = c && typeof c.opencode === 'function' ? c.opencode() : null;
      return o ? !require('../../chat/src/opencode/server').asksFirst({ permissions: o.permissions !== false, env: o.env || {} }) : null;
    },
    onExit: () => { setTimeout(() => process.exit(0), 50); },
  });
  /* As a machine shuts down: what the host has at work stays on disk for the host after the restart (host.js close()). */
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { log(`${sig}: stopping`); host.close({ signal: true }); });
  host.listen().then((r) => {
    if (!r.listening) {
      log('another conversation host answers already; this one exits');
      process.exit(0);
    }
    const node = [folderUnder(d.runtime, process.execPath), folderUnder(d.legacyRuntime, process.execPath)];
    const tidy = () => {
      const hosts = !copy || pruneHosts(d, own, log);
      const runtimes = pruneRuntimes(d, node, log);
      if (hosts && runtimes) return;
      const t = setTimeout(tidy, TIDY_RETRY_MS);
      if (typeof t.unref === 'function') t.unref();
    };
    tidy();
  }, (e) => {
    log(`could not listen on ${d.socket}: ${(e && e.stack) || e}`);
    process.exit(1);
  });
  return host;
}

if (require.main === module) main();

module.exports = { main, logTo, folderUnder, pruneHosts, pruneRuntimes, otherHostRuns, codexStartsIn, TIDY_RETRY_MS, YOUNG_MS, PART_OLD_MS };
