// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a run of a scheduled task that runs a command (kind 'command') does in the conversation host: it starts the
 * command's keeper (command-run.js), which goes on by itself, and reads the result the keeper leaves; it takes on the
 * runs an earlier host left under way; and it stops a run when asked. The core (src/schedules/scheduler.js) has claimed
 * the task, written the run's record as dispatched and passed the claim's owner, which this file adds to.
 *
 * A run, in order:
 *   1. The folder: a network path on Windows cannot be one (cmd.exe would run in the Windows folder instead), so the
 *      run cannot start; a folder whose real path is not there, or is not the one the task was made for, is
 *      folder-changed, and one the windows marked not trusted is untrusted, both of which pause the task.
 *   2. The environment (envFor): that of a window connected to the host that has the command's folder open (the
 *      host's windowEnvFor), else the login shell's (login-env.js), read once while the host runs, a failure read again
 *      next time, else on Windows the user's from the registry (registry-env.js); never the variables of Agent Tower's
 *      channels. Without the extension host's own variables, with AGENT_TOWER_TASK_ID, _TASK_NUMBER, _TASK_NAME, _RUN_ID,
 *      _SLOT, _CATCH_UP and _LOG added; on Windows each name once whatever its case. One that cannot be had fails the
 *      run: env-failed for the login shell's, registry-failed for the registry's.
 *   3. The files the command names, fingerprinted (src/schedules/command-files.js), so that the record says when they
 *      changed since the run before; nothing is held back for it. A model's command (command.origin 'model',
 *      src/schedules/model-command.js) is held to the files its approval names: their fingerprint now that differs from
 *      the approved one (approval.fingerprint) skips the run, script-changed, before anything starts; once the run has
 *      ended, here or in a host that took it on, it is taken again, and one that differs then says so in the result
 *      (command.scriptChanged), which wakes nobody. Either makes the task wait for the user's approval again.
 *   4. The claim's owner.json gets kind, nonce, gen and the log's path; the keeper is copied by its hash and started
 *      with this host's Node, detached, told what to run on its standard input, and let go of; owner.json gets its pid.
 *      The shell: /bin/sh -c on Linux and macOS, the system folder's cmd.exe /d /s /c on Windows, the command as given;
 *      a model's command goes through no shell: the program its approval pinned (command.program) is started with its
 *      script and the command's arguments (model-command.js argvOf).
 *   5. Waits for the result file, looking every pollMs; every checkMs it looks whether the keeper still runs and
 *      whether its heartbeat moved. A keeper gone with no result is a run whose end is not known (keeper-gone), and
 *      what it left running is stopped where it can be told to be the run's; a keeper that still runs whose heartbeat
 *      has not moved for stuckMs of this host's own watching is stopped as a timeout.
 *   6. Before it hands the result back, it reads owner.json again: a run another host took on since (its pid or gen
 *      not this host's) is that host's, and this host writes nothing for it ({ lost: true }).
 *
 * Telling a process from a later one with its pid: on Linux and macOS by its start (src/supervisors/proc-start.js);
 * a process group with no leader left but processes still in it is the run's, as a group's number is not given to
 * another process while the group exists. On Windows a process's start cannot be read without PowerShell, so the host
 * never stops a process by a pid it read from a file there; it says that processes may be left.
 *
 * A run an earlier host left (adopt): the result there is read as above; a keeper still running is taken on, owner.json
 * written as this host's with its gen one more, and watched; a keeper gone with no result ends the run as not known; a
 * claim with no keeper.json is waited on for startGraceMs, the keeper writing that file before it starts the command,
 * and after that the run never started (host-stopped), a keeper that is still there then stopped first.
 *
 * stop(id, reason) writes stop.json for the run of task `id` under way, which its keeper acts on; the reasons are
 * stop-run, delete, user-stop, switch-off, uninstall and reject. Whatever else ends this host (a newer host taking over,
 * a crash) leaves the keepers running for the next one.
 *
 * deps: store (src/schedules/store.js), d (dirs.js dirs()), api (moduleApi(): windowEnvFor), log, and seams for the
 * checks: platform, now, timers, pid, procStart(pid), alive(pid, start), spawn, node, nodeEnv, keeperScript,
 * loginEnv(), registryEnv(), codePages() (Windows' { oem, acp }), trustOf(cwd), realpath(p), killGroup(pgid, sig), groupAlive(pgid), kill(pid,
 * sig), pollMs, checkMs, stuckMs, startGraceMs, beatFreshMs.
 *
 * No editor API here.
 */
const childProcess = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { readJson } = require('../schedules/store');
const { fromRun } = require('../schedules/command-output');
const commandFiles = require('../schedules/command-files');
const modelCommand = require('../schedules/model-command');
const { sameFolder } = require('./folder-key');

const POLL_MS = 1000;
const CHECK_MS = 5000;
const STUCK_MS = 3 * 60e3;
const START_GRACE_MS = 30e3;
const BEAT_FRESH_MS = 90e3;
/* Exit codes by which the shell says it found no program to run. */
const NOT_FOUND = Object.freeze({ posix: [126, 127], win32: [9009] });
/* What each reason to stop a run says in its record. */
const STOPPED = Object.freeze({ 'stop-run': 'you stopped it', delete: 'the task was deleted', 'user-stop': 'the background process was stopped',
  'switch-off': 'command tasks were turned off', uninstall: 'Agent Tower was uninstalled', reject: 'you rejected it' });
const REASONS = Object.freeze(Object.keys(STOPPED));
/* Variables of the processes that start the command, not the user's. */
const OWN = /^(ELECTRON_RUN_AS_NODE|AGENT_TOWER_RUNNER_ELECTRON|AGENT_TOWER_RESOLVING_ENVIRONMENT|VSCODE_RESOLVING_ENVIRONMENT)$/i;

/* The shell that runs `line` on `platform`: { file, args, verbatim }. */
function shellOf(line, { platform = process.platform, env = process.env } = {}) {
  if (platform === 'win32') {
    const root = env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows';
    return { file: path.win32.join(root, 'System32', 'cmd.exe'), args: ['/d', '/s', '/c', `"${line}"`], verbatim: true };
  }
  return { file: '/bin/sh', args: ['-c', String(line)], verbatim: false };
}

/* The outcome and reason a keeper's result `r` gives. */
function outcomeOf(r, { platform = process.platform, timeoutMinutes = 0 } = {}) {
  const x = r && typeof r === 'object' ? r : {};
  if (x.startError) return { outcome: 'failed', reason: `cannot-start: ${String(x.startError).slice(0, 240)}` };
  if (x.stopped) return { outcome: 'failed', reason: `stopped: ${STOPPED[x.stopped] || String(x.stopped)}` };
  if (x.timedOut) return { outcome: 'timeout', reason: `timeout: the command ran longer than ${timeoutMinutes} minute${timeoutMinutes === 1 ? '' : 's'} and was stopped` };
  if (x.signal) return { outcome: 'failed', reason: `signal: ${x.signal}` };
  if (!Number.isInteger(x.exitCode)) return { outcome: 'unknown', reason: 'keeper-gone: the command\'s end was not recorded' };
  const code = x.exitCode;
  if (code === 0) return { outcome: 'done', reason: null };
  if ((platform === 'win32' ? NOT_FOUND.win32 : NOT_FOUND.posix).includes(code)) return { outcome: 'failed', reason: `not-found: exit code ${code}` };
  return { outcome: 'failed', reason: `exit: code ${code}${platform !== 'win32' && code > 128 && code < 160 ? ', which may mean it was ended by a signal' : ''}` };
}

/* `env` for the command: without the starting processes' own variables, with the run's, each name once on Windows. */
function finishEnv(env, add, platform = process.platform) {
  const out = {};
  const keys = new Map();
  const put = (k, v) => {
    if (platform === 'win32') { const low = k.toLowerCase(); if (keys.has(low)) delete out[keys.get(low)]; keys.set(low, k); }
    out[k] = v;
  };
  for (const [k, v] of Object.entries(env || {})) if (typeof v === 'string' && !OWN.test(k) && !/^VSCODE_(IPC_HOOK|PID$|PARENT_PID|HANDLES_|NLS_CONFIG|AMD_ENTRYPOINT|ESM_ENTRYPOINT|CRASH_REPORTER|CODE_CACHE_PATH|EXTHOST_|RECONNECTION_)/.test(k)) put(k, v);
  for (const [k, v] of Object.entries(add || {})) put(k, String(v));
  return out;
}

/* Copies command-run.js to <run folder>/command-run/<hash of its bytes>/ unless the same is there; its path. */
function installKeeper(d, source = path.join(__dirname, 'command-run.js')) {
  const text = fs.readFileSync(source);
  const dir = path.join(d.run, 'command-run', crypto.createHash('sha256').update(text).digest('hex').slice(0, 16));
  const to = path.join(dir, 'command-run.js');
  try { if (Buffer.compare(fs.readFileSync(to), text) === 0) return to; } catch (_) { /* not there yet */ }
  const { privateDir } = require('./files');
  privateDir(path.join(d.run, 'command-run'));
  privateDir(dir);
  require('./files').writeAtomic(to, text, 0o600);
  return to;
}

function createCommands(deps = {}) {
  const store = deps.store;
  const platform = deps.platform || process.platform;
  const now = deps.now || Date.now;
  const timers = deps.timers || { setTimeout, clearTimeout };
  const pid = deps.pid || process.pid;
  const proc = () => require('../supervisors/proc-start');
  const procStart = deps.procStart || ((p) => { const s = proc().startOf(p); return s === null ? null : String(s); });
  const alive = deps.alive || ((p, s) => proc().alive(p, s));
  const spawn = deps.spawn || childProcess.spawn;
  const node = deps.node || process.execPath;
  const nodeEnv = deps.nodeEnv || (process.env.ELECTRON_RUN_AS_NODE ? { ELECTRON_RUN_AS_NODE: '1' } : {});
  const killGroup = deps.killGroup || ((g, sig) => { try { process.kill(-g, sig); return true; } catch (_) { return false; } });
  const groupAlive = deps.groupAlive || ((g) => { try { process.kill(-g, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; } });
  const kill = deps.kill || ((p, sig) => { try { process.kill(p, sig); return true; } catch (_) { return false; } });
  const trustOf = deps.trustOf || ((p) => require('./trust').trustOf(p, deps.d ? { base: deps.d.base } : {}));
  const realpath = deps.realpath || ((p) => fs.realpathSync.native(p));
  const pollMs = deps.pollMs || POLL_MS, checkMs = deps.checkMs || CHECK_MS, stuckMs = deps.stuckMs || STUCK_MS;
  const startGraceMs = deps.startGraceMs === undefined ? START_GRACE_MS : deps.startGraceMs;
  const beatFreshMs = deps.beatFreshMs || BEAT_FRESH_MS;
  const say = (l) => { try { if (deps.log) deps.log(`scheduled commands: ${l}`); } catch (_) { /* not logged */ } };
  const sleep = (ms) => new Promise((r) => timers.setTimeout(r, ms));
  const claimDir = (id) => store.paths.runningOf(id);
  const file = (id, name) => path.join(claimDir(id), name);
  /* The runs watched here, by task: { runId, owner }. */
  const watched = new Map();
  let keeperScript = deps.keeperScript || null;
  let loginRead = null;
  /* Windows' console code pages, read once, for the lines of output that are not UTF-8. */
  let codePages = {}, codePagesRead = null;
  const readCodePages = () => {
    if (platform !== 'win32') return Promise.resolve();
    if (!codePagesRead) {
      codePagesRead = Promise.resolve().then(() => (deps.codePages || (() => require('./registry-env').codePages()))())
        .then((c) => { codePages = c || {}; }, () => { codePagesRead = null; });
    }
    return codePagesRead;
  };

  /* ---------- the environment ---------- */
  async function baseEnv(cwd) {
    let w = null;
    try { w = deps.api && typeof deps.api.windowEnvFor === 'function' ? deps.api.windowEnvFor(cwd) : null; } catch (_) { w = null; }
    if (w && w.env) return { env: w.env, source: `window: ${w.folder || cwd}` };
    if (platform === 'win32') {
      const r = await (deps.registryEnv || (() => require('./registry-env').read()))();
      return r && r.ok ? { env: r.env, source: 'registry' } : { error: `registry-failed: ${(r && r.detail) || 'no answer'}` };
    }
    /* One read while the host runs, shared; a failure is read again the next time. */
    if (!loginRead) {
      loginRead = Promise.resolve().then(() => (deps.loginEnv || (() => require('./login-env').read()))()).then((r) => { if (!r || !r.ok) loginRead = null; return r; }, (e) => { loginRead = null; return { ok: false, reason: 'error', detail: String((e && e.message) || e) }; });
    }
    const r = await loginRead;
    return r && r.ok ? { env: r.env, source: 'login-shell' } : { error: `env-failed: ${r ? `${r.reason}: ${r.detail || ''}` : 'no answer'}` };
  }
  /* The environment whose PATH finds the program a model's script names with #!/usr/bin/env: the login shell's, else
     that of a window with the folder open; { env, from }, or { error }. */
  async function pathEnv(cwd) {
    if (platform !== 'win32') {
      if (!loginRead) loginRead = Promise.resolve().then(() => (deps.loginEnv || (() => require('./login-env').read()))()).then((r) => { if (!r || !r.ok) loginRead = null; return r; }, () => { loginRead = null; return null; });
      const r = await loginRead;
      if (r && r.ok) return { env: r.env, from: 'login-shell' };
    }
    const b = await baseEnv(cwd);
    return b.error ? b : { env: b.env, from: b.source };
  }
  /* A model's command's program, fingerprint and file texts now, as its approval would take them, or { refused }. */
  async function proposalOf(command) {
    const e = await pathEnv(String((command && command.cwd) || ''));
    if (e.error) return { refused: e.error };
    return modelCommand.proposalOf(command, { platform, env: e.env, envFrom: e.from });
  }
  /* The hashes of commands' files this host read, with the identity each file had then, by real path: a file whose
     identity is still one of these, or the one its approval or the run before took, is not read again
     (src/schedules/file-hash.js). */
  const hashes = new Map();
  const HASHES_MAX = 1000;
  const remember = (entries) => {
    if (hashes.size > HASHES_MAX) hashes.clear();
    for (const x of entries || []) if (x && x.stamp && x.sha256) hashes.set(x.real, { real: x.real, stamp: x.stamp, sha256: x.sha256 });
  };
  /* For a model's command `t`, how its files differ from those its approval named, '' when they do not, `program` and
     `args` what it runs; for another, null. A Promise, the files read in chunks between turns of the event loop. */
  async function filesNow(task) {
    const t = task.command || {};
    if (t.origin !== 'model') return null;
    const shape = modelCommand.shapeOf(t.line, { platform });
    const was = task.approval && Array.isArray(task.approval.fingerprint) ? task.approval.fingerprint : null;
    if (shape.refused || !t.program || !was) return { change: 'it was not approved with its files', program: null, args: [] };
    const files = modelCommand.filesOf(t.program, shape.args, t.cwd, { platform });
    const known = [...was, ...files.map((real) => hashes.get(real)).filter(Boolean)];
    const f = await modelCommand.fingerprintOf(files, { platform, known });
    if (!f.refused) remember(f.fingerprint);
    if (f.refused) return { change: String(f.refused).replace(/^command-files: /, ''), program: t.program, args: shape.args };
    return { change: modelCommand.changeOf(was, f.fingerprint), program: t.program, args: shape.args, fingerprint: f.fingerprint };
  }
  /* Result `res` of a model's command's run, with how its files changed during it; a Promise. */
  async function afterRun(task, res) {
    if (!res || res.lost || !task.command || task.command.origin !== 'model' || !res.command) return res;
    const f = await filesNow(task);
    if (f && f.change) { res.command.scriptChanged = f.change; say(`task ${task.id}: its files changed while it ran: ${f.change}`); }
    return res;
  }
  async function envFor(task, run, log) {
    const b = await baseEnv(String(task.command.cwd || ''));
    if (b.error) return b;
    const add = { AGENT_TOWER_TASK_ID: task.id, AGENT_TOWER_TASK_NUMBER: String(Number(task.number) || ''), AGENT_TOWER_TASK_NAME: String(task.name || ''),
      AGENT_TOWER_RUN_ID: run.runId, AGENT_TOWER_SLOT: new Date(Number(run.slot) || 0).toISOString(), AGENT_TOWER_CATCH_UP: run.catchUp ? '1' : '0', AGENT_TOWER_LOG: log };
    return { env: finishEnv(b.env, add, platform), source: b.source };
  }

  /* ---------- the keeper's files ---------- */
  const ours = (id, owner) => {
    const o = readJson(file(id, 'owner.json'));
    return !!o && Number(o.pid) === Number(owner.pid) && Number(o.gen) === Number(owner.gen) && o.runId === owner.runId;
  };
  const resultOf = (id, owner) => { const r = readJson(file(id, `result-${owner.runId}.json`)); return r && r.nonce === owner.nonce ? r : null; };
  const beatOf = (id) => readJson(file(id, 'beat.json'));
  /* Whether the keeper of `owner` (meta: keeper.json) still runs. */
  function keeperRuns(id, owner, meta) {
    const p = Number((meta && meta.pid) || owner.keeperPid) || 0;
    if (!p) return false;
    const start = (meta && meta.procStart) || owner.keeperStart || null;
    if (platform !== 'win32') return alive(p, start);
    if (!alive(p, null)) return false;
    const b = beatOf(id);
    return !!b && now() - Number(b.at) < beatFreshMs;
  }
  /* Stops what a keeper that is gone left of its command, where that can be told to be the run's (Linux, macOS). */
  function clean(meta) {
    if (platform === 'win32' || !meta || !(Number(meta.pgid) > 0)) return platform === 'win32' && meta && meta.childPid ? 'processes the command started may still be running' : '';
    const g = Number(meta.pgid);
    if (!groupAlive(g)) return '';
    const leader = alive(g, null);
    if (leader && !alive(g, meta.childStart || null)) return '';
    killGroup(g, 'SIGKILL');
    say(`stopped what was left of a command in process group ${g}`);
    return '';
  }

  /* What a result gives the core. */
  function finish(task, owner, r, extra = {}) {
    const minutes = Number(task.command && task.command.timeoutMinutes) || 0;
    const o = r ? outcomeOf(r, { platform, timeoutMinutes: minutes }) : { outcome: 'unknown', reason: extra.reason || 'keeper-gone: the process that ran the command stopped before it recorded the end' };
    if (r && extra.reason && o.outcome === 'timeout') o.reason = extra.reason;
    let out = { tail: '', cut: null, summary: '', news: false };
    try {
      out = fromRun({ log: owner.log, result: r || {}, platform, codePages });
    } catch (e) { say(`reading the output of ${owner.runId}: ${(e && e.message) || e}`); }
    const command = {
      exitCode: r && Number.isInteger(r.exitCode) ? r.exitCode : null, signal: (r && r.signal) || null, timedOut: !!(r && r.timedOut), stopped: (r && r.stopped) || null,
      startError: (r && r.startError) || null, activeMs: Number(r && r.activeMs) || 0, bytes: Number(r && r.bytes) || 0, truncated: !!(r && r.truncated),
      leftBehind: !!(r && r.leftBehind), logError: (r && r.logError) || null, log: owner.log, logGone: false, tail: out.tail, cut: out.cut || null, news: out.news,
      env: extra.env || owner.env || '', ...(extra.fingerprint ? { fingerprint: extra.fingerprint } : {}), ...(extra.left ? { left: extra.left } : {}),
    };
    return { outcome: o.outcome, reason: o.reason, summary: out.summary, command };
  }

  /* Waits for the result of the run `owner` names; what finish() gives, or { lost } once another host has it. */
  async function watch(task, owner, extra) {
    const id = task.id;
    watched.set(id, { runId: owner.runId, owner });
    let sinceCheck = 0, stuckFor = 0, lastBeat = null, last = now(), gone = false;
    try {
      for (;;) {
        const r = resultOf(id, owner);
        if (r) return finish(task, owner, r, extra);
        await sleep(pollMs);
        const t = now();
        const step = Math.min(Math.max(0, t - last), 2 * pollMs);
        last = t;
        sinceCheck += step;
        if (sinceCheck < checkMs) continue;
        sinceCheck = 0;
        if (!ours(id, owner)) return { lost: true };
        const meta = readJson(file(id, 'keeper.json'));
        if (!keeperRuns(id, owner, meta)) {
          if (gone) { const r2 = resultOf(id, owner); if (r2) return finish(task, owner, r2, extra); return finish(task, owner, null, Object.assign({}, extra, { left: clean(meta) })); }
          gone = true;
          continue;
        }
        gone = false;
        const b = beatOf(id);
        const at = b ? Number(b.at) : 0;
        if (at !== lastBeat) { lastBeat = at; stuckFor = 0; continue; }
        stuckFor += checkMs;
        if (stuckFor < stuckMs) continue;
        /* The keeper runs and has not written its heartbeat for stuckMs of this host's watching. */
        say(`the keeper of ${owner.runId} stopped answering; it is stopped`);
        if (platform !== 'win32' && meta && Number(meta.pid) > 0 && alive(Number(meta.pid), meta.procStart || null)) kill(Number(meta.pid), 'SIGKILL');
        clean(meta);
        const fake = { timedOut: true, exitCode: null, bytes: b ? Number(b.bytes) || 0 : 0, activeMs: b ? Number(b.activeMs) || 0 : 0 };
        return finish(task, owner, fake, Object.assign({}, extra, { reason: 'timeout: the keeper of the command stopped answering, and it was stopped' }));
      }
    } finally { if (watched.get(id) && watched.get(id).owner === owner) watched.delete(id); }
  }

  /* ---------- a run ---------- */
  async function run(task, run) {
    const t = task.command || {};
    const cwd = String(t.cwd || '');
    if (platform === 'win32' && /^[\\/]{2}/.test(cwd)) return { outcome: 'failed', reason: `cannot-start: ${cwd} is a network path, which cmd.exe cannot run in` };
    let real = '';
    try { real = realpath(cwd); } catch (_) { return { outcome: 'skipped', reason: `folder-changed: its folder ${cwd} is not there` }; }
    const was = task.trust && typeof task.trust.realPath === 'string' ? task.trust.realPath : '';
    if (was && !sameFolder(real, was, { platform })) return { outcome: 'skipped', reason: `folder-changed: its folder ${cwd} is ${real} now, not ${was}` };
    let tr = null;
    try { tr = trustOf(cwd); } catch (_) { tr = null; }
    if (tr && tr.state === 'untrusted') return { outcome: 'skipped', reason: `untrusted: VS Code does not trust its folder ${tr.realPath || real}` };
    const owner = run.owner;
    await readCodePages();
    const log = path.join(store.paths.runsOf(task.id), `${run.slot}-${run.n}.log`);
    const e = await envFor(task, run, log);
    if (e.error) return { outcome: 'failed', reason: e.error.slice(0, 300), command: { env: '', log: '', logGone: true } };
    /* A model's command runs only with the files the user approved: they are looked at before the keeper starts. */
    const held = await filesNow(task);
    if (held && held.change) return { outcome: 'skipped', reason: `script-changed: ${held.change}`.slice(0, 300) };
    let fingerprint = null;
    if (held) fingerprint = held.fingerprint.map((f) => ({ path: f.real, real: f.real, size: f.size, sha256: f.sha256 }));
    else {
      try {
        const files = commandFiles.filesOf(t.line, { cwd, env: e.env, platform });
        const known = [...(Array.isArray(run.previousFingerprint) ? run.previousFingerprint : []), ...files.map((x) => hashes.get(x.real)).filter(Boolean)];
        fingerprint = await commandFiles.fingerprintOf(files, { known });
        remember(fingerprint);
      } catch (_) { fingerprint = null; }
    }
    const fp = fingerprint ? { files: fingerprint, changed: !!run.previousFingerprint && !commandFiles.sameFingerprint(run.previousFingerprint, fingerprint) } : null;
    Object.assign(owner, { kind: 'command', nonce: crypto.randomBytes(12).toString('hex'), gen: 1, log, env: e.source });
    store.heartbeat(task.id, owner);
    const spec = Object.assign({ format: 1, runId: run.runId, nonce: owner.nonce, log, cwd, env: e.env, timeoutMs: Math.max(1, Number(t.timeoutMinutes) || 30) * 60e3 },
      held ? modelCommand.argvOf(held.program, held.args, platform) : shellOf(t.line, { platform }));
    let child;
    try {
      if (!keeperScript) keeperScript = installKeeper(deps.d);
      child = spawn(node, [keeperScript, claimDir(task.id)], { detached: true, stdio: ['pipe', 'ignore', 'ignore'], env: Object.assign({}, process.env, nodeEnv), cwd: deps.d ? deps.d.base : undefined, windowsHide: true });
    } catch (err) { return { outcome: 'failed', reason: `cannot-start: the keeper could not be started: ${String((err && err.message) || err).slice(0, 200)}` }; }
    child.on('error', (err) => say(`the keeper of ${run.runId}: ${(err && err.message) || err}`));
    if (child.stdin) { child.stdin.on('error', () => {}); child.stdin.end(JSON.stringify(spec)); }
    if (typeof child.unref === 'function') child.unref();
    owner.keeperPid = Number(child.pid) || 0;
    owner.keeperStart = owner.keeperPid ? procStart(owner.keeperPid) : null;
    store.heartbeat(task.id, owner);
    say(`task ${task.id}: started the keeper of ${run.runId}${owner.keeperPid ? ` (process ${owner.keeperPid})` : ''} with the environment of ${e.source}`);
    return afterRun(task, await watch(task, owner, { env: e.source, fingerprint: fp }));
  }

  /* A run an earlier host left in task `task`'s claim, whose owner.json is `o`; `owner` the object the core keeps as
     this host's claim, filled in here. Resolves what finish() gives, a skip, or { lost }. */
  async function adopt(task, o, owner) {
    const id = task.id;
    const base = Object.assign({}, o);
    await readCodePages();
    const take = () => {
      Object.assign(owner, base, { pid, procStart: procStart(pid), gen: (Number(base.gen) || 1) + 1, heartbeatAt: now(), at: now() });
      store.heartbeat(id, owner);
      return ours(id, owner);
    };
    const r0 = resultOf(id, base);
    if (r0) { if (!take()) return { lost: true }; return afterRun(task, finish(task, owner, r0, { env: base.env })); }
    let meta = readJson(file(id, 'keeper.json'));
    if (!meta && Number(base.keeperPid) > 0) {
      for (let waited = 0; waited < startGraceMs && !meta; waited += pollMs) { await sleep(pollMs); meta = readJson(file(id, 'keeper.json')); }
      if (!meta) {
        if (platform !== 'win32' && alive(Number(base.keeperPid), base.keeperStart || null)) kill(Number(base.keeperPid), 'SIGKILL');
        if (!take()) return { lost: true };
        return { outcome: 'skipped', reason: 'host-stopped: the process that claimed it stopped before the command started' };
      }
    }
    if (!meta) { if (!take()) return { lost: true }; return { outcome: 'skipped', reason: 'host-stopped: the process that claimed it stopped before the command started' }; }
    let running = keeperRuns(id, base, meta);
    if (!running) {
      const b = beatOf(id);
      if (b && now() - Number(b.at) < beatFreshMs) running = true;
    }
    if (!running) {
      const r1 = resultOf(id, base);
      if (!take()) return { lost: true };
      if (r1) return afterRun(task, finish(task, owner, r1, { env: base.env }));
      return finish(task, owner, null, { env: base.env, left: clean(meta) });
    }
    if (!take()) return { lost: true };
    say(`task ${id}: took on the run ${base.runId} an earlier host left under way`);
    return afterRun(task, await watch(task, owner, { env: base.env }));
  }

  /* Asks the keeper of task `id`'s run under way to stop; the run's id, '' when none is watched here. */
  function stop(id, reason) {
    const w = watched.get(id);
    if (!w || !REASONS.includes(reason)) return '';
    try { require('./files').writeAtomic(file(id, 'stop.json'), JSON.stringify({ runId: w.runId, reason, at: now() }), 0o600); } catch (e) { say(`asking ${w.runId} to stop: ${(e && e.message) || e}`); return ''; }
    say(`asked ${w.runId} to stop (${reason})`);
    return w.runId;
  }

  /* The claims of tasks deleted while their command ran (deleted.json in them): removed once the keeper is gone. */
  function sweep() {
    let names = [];
    try { names = fs.readdirSync(store.tasks); } catch (_) { return; }
    for (const n of names) {
      const m = /^([0-9a-f]{12})\.running$/.exec(n);
      if (!m || fs.existsSync(path.join(store.tasks, `${m[1]}.json`)) || !fs.existsSync(path.join(store.tasks, n, 'deleted.json'))) continue;
      const o = readJson(path.join(store.tasks, n, 'owner.json')) || {};
      const meta = readJson(path.join(store.tasks, n, 'keeper.json'));
      const b = readJson(path.join(store.tasks, n, 'beat.json'));
      const p = Number((meta && meta.pid) || o.keeperPid) || 0;
      const runs = p > 0 && (platform !== 'win32' ? alive(p, (meta && meta.procStart) || o.keeperStart || null) : alive(p, null) && !!b && now() - Number(b.at) < beatFreshMs);
      if (runs) continue;
      try { fs.rmSync(path.join(store.tasks, n), { recursive: true, force: true }); say(`removed the claim task ${m[1]} left when it was deleted`); } catch (_) { /* next time */ }
    }
  }

  return { run, adopt, stop, sweep, envFor, pathEnv, proposalOf, watched: () => [...watched.keys()], runIdOf: (id) => (watched.get(id) || {}).runId || '' };
}

/* Asks the keeper of every command task's run under way in the host's folder `base` to stop, for `reason`, without a
   host: the uninstall hook (src/uninstall.js) does, as no host may run then to do it. How many were asked. */
function stopAllIn(base, reason, { now = Date.now } = {}) {
  const tasks = path.join(base, 'schedules', 'tasks');
  let names = [];
  try { names = fs.readdirSync(tasks); } catch (_) { return 0; }
  let n = 0;
  for (const name of names) {
    if (!/^[0-9a-f]{12}\.running$/.test(name)) continue;
    const dir = path.join(tasks, name);
    try { if (fs.lstatSync(dir).isSymbolicLink()) continue; } catch (_) { continue; }
    const o = readJson(path.join(dir, 'owner.json'));
    if (!o || o.kind !== 'command' || typeof o.runId !== 'string' || !fs.existsSync(path.join(dir, 'keeper.json'))) continue;
    try { require('./files').writeAtomic(path.join(dir, 'stop.json'), JSON.stringify({ runId: o.runId, reason, at: now() }), 0o600); n++; } catch (_) { /* not asked */ }
  }
  return n;
}

module.exports = { createCommands, stopAllIn, outcomeOf, shellOf, finishEnv, installKeeper, STOPPED, NOT_FOUND, POLL_MS, CHECK_MS, STUCK_MS, START_GRACE_MS };
