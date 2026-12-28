// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The environment of the user's login shell, for a conversation host that no window has configured (host.js
 * noWindowConfigure): started at boot or at login by the launcher, the host has cron's or launchd's few variables, and
 * the programs it starts need what the user's shell sets up (PATH with nvm's node, AWS_PROFILE, a proxy). A window's
 * configure gives its own environment instead, and this is not used then. What it reads stays in memory: nothing here
 * writes it anywhere.
 *
 * The shell is the user's login shell from the account database: os.userInfo().shell, else the user's line of
 * /etc/passwd. $SHELL is not read: cron sets it to /bin/sh whatever the user's shell is. As VS Code reads the shell's
 * environment for its own windows, the shell runs as an interactive login shell (-i -l -c; csh and tcsh take -l only
 * alone, so they run -i -c), with no input, in a process group of its own, one command: the Node this host runs on
 * (process.execPath, a node or VS Code's own program run as one) printing
 *
 *   <start> JSON.stringify(process.env) <end>
 *
 * <start> and <end> are made anew for each read, so what the shell's startup files print before and after (a banner, a
 * fortune, a notice of updates) is told apart from the environment: only the text between the two marks is read, and
 * what is outside is only counted (`noise`). Node is on every system the host runs on, where an env that writes NUL
 * separators is not. The shell gets AGENT_TOWER_RESOLVING_ENVIRONMENT=1 and VSCODE_RESOLVING_ENVIRONMENT=1, by which a
 * startup file can tell that no one sits at this shell and skip what waits for a person, and ELECTRON_RUN_AS_NODE=1 for
 * VS Code's program to run as Node; these, the variables that describe the shell process itself (_, SHLVL, PWD,
 * OLDPWD) and XDG_RUNTIME_DIR, which belongs to the login session the shell ran in and not to the programs started
 * later, are left out of what comes back.
 *
 * read() resolves { ok: true, env, shell, ms, noise } or { ok: false, reason, detail, shell, ms }, reason one of:
 *   no-shell    no login shell could be found, or it is not a program this user can run
 *   spawn       the shell could not be started
 *   timeout     it ran past timeoutMs (a startup file waits for input or a network share): its whole process group is
 *               killed
 *   exit        it ended with a code other than 0, or by a signal, even when the environment came out whole
 *   no-markers  it ended with 0 but the marks were not both there, or not in order: the command did not run as given
 *   bad-output  what came between the marks is not an environment in JSON
 *   too-big     it printed more than MAX_BYTES
 * There is no empty environment to fall back on: the caller decides what a failure means (the scheduler records the run
 * as failed with reason env-failed). On Windows there is no login shell to ask: the host's own environment is the
 * user's, as Windows gives every process of a session the same user variables, and read() resolves that.
 */
const childProcess = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

/* How long the shell may take. Interactive startup files that set up nvm, conda, pyenv or a prompt framework take a few
   seconds on a loaded machine; one that waits for input or a share that does not answer never ends. Nobody waits on
   this read but a scheduled run, whose times are whole minutes. */
const LOGIN_ENV_MS = 15000;
/* The most the shell may print, banners included: an environment is tens of kilobytes. */
const MAX_BYTES = 4 * 1024 * 1024;
/* The variables of the shell process itself and of the session it ran in, and those this read gives the shell: none of
   them is the user's environment for the programs started later. */
const SHELL_OWN = Object.freeze(['_', 'SHLVL', 'PWD', 'OLDPWD', 'XDG_RUNTIME_DIR']);
const RESOLVING = Object.freeze({ AGENT_TOWER_RESOLVING_ENVIRONMENT: '1', VSCODE_RESOLVING_ENVIRONMENT: '1', ELECTRON_RUN_AS_NODE: '1' });
/* How long after the shell ended its output may still come. */
const EXIT_GRACE_MS = 1000;

/* The login shell of the user `uid`/`name` from /etc/passwd text `text`, or ''. */
function passwdShell(text, { uid, name } = {}) {
  for (const line of String(text || '').split('\n')) {
    const f = line.split(':');
    if (f.length < 7) continue;
    if ((uid !== undefined && uid !== null && Number(f[2]) === Number(uid)) || (name && f[0] === name)) return f[6].trim();
  }
  return '';
}

/* The user's login shell, or '' when none can be found: os.userInfo().shell, else the user's line of /etc/passwd. */
function shellOf({ userInfo = () => os.userInfo(), readFile = (f) => fs.readFileSync(f, 'utf8') } = {}) {
  let info = null;
  try { info = userInfo(); } catch (_) { info = null; }
  const given = info && typeof info.shell === 'string' ? info.shell.trim() : '';
  if (given) return given;
  try { return passwdShell(readFile('/etc/passwd'), { uid: info ? info.uid : (typeof process.getuid === 'function' ? process.getuid() : undefined), name: info && info.username }); } catch (_) { return ''; }
}

/* The arguments that run `command` in `shell` as a login and interactive shell. */
function argsOf(shell, command) {
  const name = path.basename(shell);
  if (name === 'csh' || name === 'tcsh') return ['-i', '-c', command];
  return ['-i', '-l', '-c', command];
}

/* Marks that no startup file prints: a fixed word and random hex. */
function marks() {
  const id = crypto.randomBytes(12).toString('hex');
  return { start: `__AGENT_TOWER_ENV_START_${id}__`, end: `__AGENT_TOWER_ENV_END_${id}__` };
}

/* `s` in single quotes, as sh, bash, zsh, fish and csh all read it. */
const quote = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

/* The command the shell runs: `node` printing the environment between the marks. */
const commandOf = (m, node = process.execPath) => `${quote(node)} -e ${quote(`process.stdout.write(${JSON.stringify(m.start)} + JSON.stringify(process.env) + ${JSON.stringify(m.end)})`)}`;

/* The environment between the marks of `out` (a Buffer or string), as { env, noise }; null when the marks are not both
   there in order, { bad: true } when what is between them is not an object of strings in JSON. */
function parse(out, m) {
  const text = Buffer.isBuffer(out) ? out.toString('utf8') : String(out || '');
  const s = text.indexOf(m.start);
  if (s < 0) return null;
  const from = s + m.start.length;
  const e = text.indexOf(m.end, from);
  if (e < 0) return null;
  let got = null;
  try { got = JSON.parse(text.slice(from, e)); } catch (_) { got = null; }
  if (!got || typeof got !== 'object' || Array.isArray(got)) return { bad: true };
  const env = {};
  for (const [k, v] of Object.entries(got)) {
    if (typeof v !== 'string' || SHELL_OWN.includes(k) || Object.prototype.hasOwnProperty.call(RESOLVING, k)) continue;
    env[k] = v;
  }
  return { env, noise: s + (text.length - e - m.end.length) };
}

/*
 * opts: platform, env (the environment the shell starts from; the process's), node (the Node the shell runs to print
 * it; process.execPath), timeoutMs (LOGIN_ENV_MS), now, and the seams spawn (child_process.spawn), userInfo, readFile,
 * access (fs.accessSync), killGroup(pid, signal).
 */
function read(opts = {}) {
  const platform = opts.platform || process.platform;
  const now = opts.now || Date.now;
  const began = now();
  const base = opts.env || process.env;
  if (platform === 'win32') return Promise.resolve({ ok: true, env: { ...base }, shell: '', ms: 0, noise: 0 });
  const shell = shellOf(opts);
  const done = (r) => ({ shell, ms: now() - began, ...r });
  if (!shell || !path.isAbsolute(shell)) return Promise.resolve(done({ ok: false, reason: 'no-shell', detail: shell ? `the login shell ${shell} is not an absolute path` : 'no login shell is set for this user' }));
  try { (opts.access || fs.accessSync)(shell, fs.constants.X_OK); } catch (e) {
    return Promise.resolve(done({ ok: false, reason: 'no-shell', detail: `the login shell ${shell} cannot be run: ${(e && e.code) || e}` }));
  }
  const m = marks();
  const timeoutMs = opts.timeoutMs > 0 ? opts.timeoutMs : LOGIN_ENV_MS;
  const spawn = opts.spawn || childProcess.spawn;
  const killGroup = opts.killGroup || ((pid, sig) => { try { process.kill(-pid, sig); } catch (_) { /* gone */ } });
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(shell, argsOf(shell, commandOf(m, opts.node || process.execPath)), { stdio: ['ignore', 'pipe', 'pipe'], detached: true, windowsHide: true,
        cwd: os.homedir(), env: { ...base, SHELL: shell, ...(base.TERM ? {} : { TERM: 'dumb' }), ...RESOLVING } });
    } catch (e) {
      resolve(done({ ok: false, reason: 'spawn', detail: String((e && e.message) || e) }));
      return;
    }
    const out = [];
    let size = 0;
    let err = '';
    let over = false;
    let finished = false;
    const finish = (r) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve(done(r));
    };
    const timer = setTimeout(() => {
      killGroup(child.pid, 'SIGKILL');
      finish({ ok: false, reason: 'timeout', detail: `the login shell ${shell} did not finish within ${Math.round(timeoutMs / 1000)} s${err ? `; it said: ${tail(err)}` : ''}` });
    }, timeoutMs);
    if (typeof timer.unref === 'function') timer.unref();
    child.stdout.on('data', (b) => {
      size += b.length;
      if (size > MAX_BYTES) {
        if (!over) { over = true; killGroup(child.pid, 'SIGKILL'); finish({ ok: false, reason: 'too-big', detail: `the login shell ${shell} printed more than ${MAX_BYTES} bytes` }); }
        return;
      }
      out.push(b);
    });
    child.stderr.on('data', (b) => { if (err.length < 8192) err += b.toString('utf8'); });
    child.on('error', (e) => finish({ ok: false, reason: 'spawn', detail: String((e && e.message) || e) }));
    /* A program a startup file left running in the background may hold the output open after the shell has ended:
       what came by EXIT_GRACE_MS after the end is what is read. */
    child.on('exit', (code, signal) => {
      const t = setTimeout(() => {
        try { child.stdout.destroy(); child.stderr.destroy(); } catch (_) { /* closed */ }
        judge(code, signal);
      }, EXIT_GRACE_MS);
      if (typeof t.unref === 'function') t.unref();
    });
    child.on('close', (code, signal) => judge(code, signal));
    function judge(code, signal) {
      if (finished) return;
      if (code !== 0) {
        finish({ ok: false, reason: 'exit', detail: `the login shell ${shell} ended ${signal ? `by ${signal}` : `with code ${code}`}${err ? `; it said: ${tail(err)}` : ''}` });
        return;
      }
      const got = parse(Buffer.concat(out), m);
      if (!got) { finish({ ok: false, reason: 'no-markers', detail: `the login shell ${shell} did not print the environment between the marks${err ? `; it said: ${tail(err)}` : ''}` }); return; }
      if (got.bad) { finish({ ok: false, reason: 'bad-output', detail: `the login shell ${shell} printed something other than an environment between the marks` }); return; }
      finish({ ok: true, env: got.env, noise: got.noise });
    }
  });
}

/* The last lines of what a shell said on its error output, for a failure's detail. */
function tail(text) {
  return String(text).trim().split('\n').slice(-3).join(' / ').slice(0, 400);
}

module.exports = { read, shellOf, passwdShell, argsOf, parse, marks, commandOf, quote, LOGIN_ENV_MS, MAX_BYTES, SHELL_OWN, RESOLVING };
