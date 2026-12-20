// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The two lines of the user's crontab that start the conversation host while no window is open (autostart.js), and
 * the tables they are written to. For the folder <base> of Agent Tower's files (dirs.js) they are
 *
 *   @reboot /bin/sh '<base>/bin/start-host' boot <id> # agent-tower autostart <id>
 *   * * * * * /bin/sh '<base>/bin/start-host' minute <id> # agent-tower autostart <id>
 *
 * <id> being dirs.js hashOf(<base>): another folder's lines, as on a test machine that runs one beside the user's, are
 * told apart from these. The launcher (launcher.js) gets the id as well, to remove its own lines. sh reads the mark that
 * ends each line as a comment. Only lines ending in this folder's mark are added or removed; every other line stays as
 * it was, byte for byte, which is why a table is handled as a string of its bytes (latin1), not as UTF-8 text.
 *
 * A table whose last line has no newline gets one before these lines go in, and the first of them then ends in
 * " +newline": removing them takes that newline away again when nothing came after them, so that the table is what it
 * was before. A table left with nothing once they go is removed (crontab -r): there was none before them.
 *
 * A table is { read(), write(text) }: read() resolves to { ok: true, text } (text null when the user has no table) or
 * { ok: false, reason }, write(text) to { ok: true } or { ok: false, reason }, text null removing the table. real() runs
 * the crontab program; memory() and file() keep a table in memory or in a file, the stand-in that the tests and an
 * isolated run of the extension use (autostart.js TABLE_FILE).
 *
 * real() runs nothing, and says why, where a change could not be the user's own: in a process a test runner started
 * (NODE_TEST_CONTEXT), with a HOME other than the account's (os.userInfo()), or for a folder other than ~/.agent-tower
 * of that home, as tests and isolated runs set them. The crontab is the system user's and is kept outside the home
 * folder, so a test that moves HOME does not keep off it. On a test machine AGENT_TOWER_TEST_MACHINE=1 lets the last
 * two through; nothing lets a test runner's process through.
 *
 * Reasons begin with a fixed word: 'crontab-missing' (no crontab program), 'denied' (cron.allow or cron.deny keeps the
 * user out), 'crontab-failed' (another non-zero exit, with what it said), 'timeout', 'guarded' (real() refused, above),
 * 'path' (a folder the lines cannot name).
 */
const childProcess = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { writeAtomic } = require('./files');

const MARK = 'agent-tower autostart';
const OWN = /\s#\sagent-tower autostart ([0-9a-f]{16})( \+newline)?$/;
const ADDED_NEWLINE = ' +newline';
const TEST_MACHINE = 'AGENT_TOWER_TEST_MACHINE';
const TIMEOUT_MS = 15000;

/* `text` (a JavaScript string) as the latin1 string of its UTF-8 bytes, as tables hold it. */
const bytesOf = (text) => Buffer.from(String(text), 'utf8').toString('latin1');

/* `p` in single quotes for sh, with % escaped for cron, which turns a bare % into a newline. */
function quoted(p) {
  return `'${String(p).replace(/'/g, `'\\''`)}'`.replace(/%/g, '\\%');
}

/* The two lines (without their newlines) for the launcher at `launcher` and the id `id`. Throws 'path' for a path a
   crontab line cannot hold. */
function linesFor({ launcher, id }) {
  const p = String(launcher || '');
  if (!path.isAbsolute(p) || /[\n\r\0]/.test(p)) throw Object.assign(new Error(`path: ${JSON.stringify(p)} cannot be named in a crontab line`), { reason: 'path' });
  if (!/^[0-9a-f]{16}$/.test(String(id))) throw Object.assign(new Error(`path: ${JSON.stringify(id)} is not an id`), { reason: 'path' });
  const run = (when, via) => bytesOf(`${when} /bin/sh ${quoted(p)} ${via} ${id} # ${MARK} ${id}`);
  return [run('@reboot', 'boot'), run('* * * * *', 'minute')];
}

/* The lines of `text`, each { body, nl }, nl '' for a last line with no newline. */
function split(text) {
  const out = [];
  const t = String(text || '');
  let i = 0;
  while (i < t.length) {
    const j = t.indexOf('\n', i);
    if (j < 0) { out.push({ body: t.slice(i), nl: '' }); break; }
    out.push({ body: t.slice(i, j), nl: '\n' });
    i = j + 1;
  }
  return out;
}

/* Whether line `body` is one of the lines of id `id`; the match, else null. */
function ownLine(body, id) {
  const m = OWN.exec(body);
  return m && m[1] === id ? m : null;
}

/* `text` without the lines of `id`: { text, removed }. */
function without(text, id) {
  const keep = [];
  let removed = 0;
  let addedAt = -1;
  for (const l of split(text)) {
    const m = ownLine(l.body, id);
    if (!m) { keep.push(l); continue; }
    removed++;
    if (m[2] && addedAt < 0) addedAt = keep.length;
  }
  /* The newline these lines brought is taken away when nothing follows where they were. */
  if (addedAt > 0 && addedAt === keep.length) keep[keep.length - 1] = { body: keep[keep.length - 1].body, nl: '' };
  return { text: keep.map((l) => l.body + l.nl).join(''), removed };
}

/* `text` with `lines` (linesFor) for `id` in place of any it had. */
function withLines(text, id, lines) {
  const rest = without(text, id).text;
  const join = rest.length > 0 && !rest.endsWith('\n');
  return `${rest}${join ? '\n' : ''}${lines[0]}${join ? ADDED_NEWLINE : ''}\n${lines[1]}\n`;
}

/* 'installed' when `text` holds both `lines` of `id` once each and nothing else of it, 'absent' when it holds none,
   'partial' otherwise (one of them, an earlier launcher's path, a line twice). */
function stateOf(text, id, lines) {
  const mine = split(text).filter((l) => ownLine(l.body, id)).map((l) => (l.body.endsWith(ADDED_NEWLINE) ? l.body.slice(0, -ADDED_NEWLINE.length) : l.body));
  if (!mine.length) return 'absent';
  return mine.length === 2 && mine.includes(lines[0]) && mine.includes(lines[1]) ? 'installed' : 'partial';
}

/* The account's home folder, which a HOME a test sets does not move. */
function accountHome() {
  try { return os.userInfo().homedir || ''; } catch (_) { return ''; }
}

/* `p` as a folder is compared: its real path, and on Windows in lower case, as its file names are told apart there. */
const resolved = (p, platform = process.platform) => {
  const P = platform === 'win32' ? path.win32 : path;
  let r;
  try { r = fs.realpathSync(p); } catch (_) { r = P.resolve(p); }
  return platform === 'win32' ? r.replace(/[\\/]+$/, '').toLowerCase() : r;
};

/*
 * Why the real crontab may not be run for folder `base` in environment `env`, '' when it may (see the top). The same
 * judgement keeps a test off the user's LaunchAgents (launchd.js) and scheduled tasks (schtasks.js): `platform` names
 * the variable that holds the home folder there, USERPROFILE on Windows, where os.homedir() reads it, HOME elsewhere;
 * os.userInfo() reads the account's home from the system on each of them.
 */
function refusal({ base, env = process.env, home = accountHome(), platform = process.platform, what = 'the crontab' }) {
  if (env.NODE_TEST_CONTEXT) return `guarded: a test runner started this process (NODE_TEST_CONTEXT), and ${what} is the user's own`;
  if (env[TEST_MACHINE] === '1') return '';
  const homeVar = platform === 'win32' ? 'USERPROFILE' : 'HOME';
  if (!home) return 'guarded: the account has no home folder';
  if (!env[homeVar] || resolved(env[homeVar], platform) !== resolved(home, platform)) return `guarded: ${homeVar} is not the account's home folder; ${TEST_MACHINE}=1 lets a test machine through`;
  if (!base || resolved(base, platform) !== resolved((platform === 'win32' ? path.win32 : path).join(home, '.agent-tower'), platform)) return `guarded: ${base} is not ~/.agent-tower; ${TEST_MACHINE}=1 lets a test machine through`;
  return '';
}

/* Runs `command` with `args`, `input` on its standard input (a latin1 string), and resolves to { code, stdout, stderr,
   error }, stdout as latin1. */
function runCommand(command, args, input, timeoutMs = TIMEOUT_MS) {
  return new Promise((resolve) => {
    let child;
    try { child = childProcess.spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }); } catch (e) { resolve({ code: null, stdout: '', stderr: '', error: e }); return; }
    const out = [];
    const err = [];
    let done = false;
    const finish = (r) => { if (done) return; done = true; clearTimeout(timer); resolve(r); };
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch (_) { /* gone */ }
      finish({ code: null, stdout: '', stderr: '', error: Object.assign(new Error(`${command} ${args.join(' ')} took longer than ${timeoutMs} ms`), { code: 'ETIMEDOUT' }) });
    }, timeoutMs);
    child.stdout.on('data', (b) => out.push(b));
    child.stderr.on('data', (b) => err.push(b));
    child.on('error', (e) => finish({ code: null, stdout: '', stderr: '', error: e }));
    child.on('close', (code) => finish({ code, stdout: Buffer.concat(out).toString('latin1'), stderr: Buffer.concat(err).toString('utf8') }));
    child.stdin.on('error', () => { /* it did not read it; its exit says why */ });
    child.stdin.end(input == null ? '' : Buffer.from(input, 'latin1'));
  });
}

/* The reason for a crontab run `r` that failed. */
function failureOf(r, what) {
  if (r.error) {
    if (r.error.code === 'ENOENT') return 'crontab-missing: there is no crontab program on PATH';
    if (r.error.code === 'ETIMEDOUT') return `timeout: ${r.error.message}`;
    return `crontab-failed: ${what}: ${r.error.message}`;
  }
  const said = String(r.stderr || '').trim().split('\n')[0] || `exit ${r.code}`;
  if (/not allowed to (use|access)|cron\.(allow|deny)/i.test(r.stderr || '')) return `denied: ${said}`;
  return `crontab-failed: ${what}: ${said}`;
}

const NO_TABLE = /no crontab for/i;

/*
 * The user's crontab, through the crontab program. deps: base (the folder whose lines these are, for refusal()), env,
 * home (the account's home folder), run (runCommand, a test seam), command.
 */
function real({ base, env = process.env, home, run = runCommand, command = 'crontab' } = {}) {
  const refused = () => refusal({ base, env, home: home === undefined ? accountHome() : home });
  return {
    kind: 'crontab',
    async read() {
      const why = refused();
      if (why) return { ok: false, reason: why };
      const r = await run(command, ['-l'], null);
      if (!r.error && r.code === 0) return { ok: true, text: r.stdout };
      if (!r.error && NO_TABLE.test(r.stderr || '')) return { ok: true, text: null };
      return { ok: false, reason: failureOf(r, 'crontab -l') };
    },
    async write(text) {
      const why = refused();
      if (why) return { ok: false, reason: why };
      const r = text == null ? await run(command, ['-r'], null) : await run(command, ['-'], text);
      if (!r.error && r.code === 0) return { ok: true };
      if (text == null && !r.error && NO_TABLE.test(r.stderr || '')) return { ok: true };
      return { ok: false, reason: failureOf(r, text == null ? 'crontab -r' : 'crontab -') };
    },
  };
}

/*
 * A table in memory: `text` to start from (null for none). `fail` { read, write } makes that call fail with that
 * reason; `lost` makes a write say it worked and keep nothing, as a table that does not read back. `writes` lists what
 * was written.
 */
function memory({ text = null, fail = {}, lost = false } = {}) {
  let held = text == null ? null : String(text);
  const writes = [];
  return {
    kind: 'memory',
    writes,
    get text() { return held; },
    set text(v) { held = v == null ? null : String(v); },
    async read() { return fail.read ? { ok: false, reason: fail.read } : { ok: true, text: held }; },
    async write(t) {
      if (fail.write) return { ok: false, reason: fail.write };
      writes.push(t == null ? null : String(t));
      if (!lost) held = t == null ? null : String(t);
      return { ok: true };
    },
  };
}

/* A table kept in the file `file`, as crontab -l would print it; no file is no table. */
function file(at) {
  return {
    kind: 'file',
    file: at,
    async read() {
      try { return { ok: true, text: fs.readFileSync(at).toString('latin1') }; } catch (e) {
        return e && e.code === 'ENOENT' ? { ok: true, text: null } : { ok: false, reason: `crontab-failed: reading ${at}: ${e.message}` };
      }
    },
    async write(t) {
      try {
        if (t == null) { try { fs.unlinkSync(at); } catch (e) { if (!e || e.code !== 'ENOENT') throw e; } } else writeAtomic(at, Buffer.from(String(t), 'latin1'));
        return { ok: true };
      } catch (e) { return { ok: false, reason: `crontab-failed: writing ${at}: ${e.message}` }; }
    },
  };
}

/*
 * The entry made of the two lines in `table` for the launcher at `launcher` and id `id`: { kind, state(), install(),
 * remove() }, state() resolving to { ok, state: 'installed'|'absent'|'partial' } and the others to { ok, changed }, or
 * each to { ok: false, reason }.
 */
function entry({ table, launcher, id }) {
  let lines = null;
  let bad = '';
  try { lines = linesFor({ launcher, id }); } catch (e) { bad = e.message; }
  const read = async () => {
    if (bad) return { ok: false, reason: bad };
    try { return await table.read(); } catch (e) { return { ok: false, reason: `crontab-failed: ${(e && e.message) || e}` }; }
  };
  const write = async (t) => {
    try { return await table.write(t); } catch (e) { return { ok: false, reason: `crontab-failed: ${(e && e.message) || e}` }; }
  };
  return {
    kind: table.kind || 'crontab',
    table,
    lines: () => lines,
    async state() {
      const r = await read();
      return r.ok ? { ok: true, state: stateOf(r.text, id, lines) } : r;
    },
    async install() {
      const r = await read();
      if (!r.ok) return r;
      if (stateOf(r.text, id, lines) === 'installed') return { ok: true, changed: false };
      const w = await write(withLines(r.text, id, lines));
      return w.ok ? { ok: true, changed: true } : w;
    },
    async remove() {
      const r = await read();
      if (!r.ok) return r;
      const left = without(r.text, id);
      if (!left.removed) return { ok: true, changed: false };
      const w = await write(left.text === '' ? null : left.text);
      return w.ok ? { ok: true, changed: true } : w;
    },
  };
}

module.exports = { entry, real, memory, file, linesFor, withLines, without, stateOf, refusal, runCommand, quoted, MARK, TEST_MACHINE };
