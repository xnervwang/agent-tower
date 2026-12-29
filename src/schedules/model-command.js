// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A command a model asks a scheduled task to run (kind 'command', command.origin 'model'): the one shape it may have,
 * the program it runs as, which is started directly and not through a shell, and the fingerprint of the files the user
 * approves, which each run checks before and after (src/agent-host/schedule-commands.js) and whose change makes the task
 * wait for the user's approval again (src/schedules/scheduler.js).
 *
 * The shape: the path of one script file, absolute or relative to the task's folder (./ or ../; on Windows .\ and ..\
 * as well, or a path on a drive letter), then plain arguments, each of which may be put in single or double quotes. No
 * $, backtick, ~, glob (* ? [), | & ; < > ( ) { }, nor a backslash on Linux and macOS; on Windows no % ! ^ either. No
 * control, zero-width or bidirectional control character anywhere. A script is a regular text file (UTF-8, no NUL) of at
 * most SCRIPT_MAX bytes. On Linux and macOS it starts with #!: `#!/absolute/path [one argument]` runs that program, and
 * `#!/usr/bin/env <name>` the program of that name the environment's PATH finds; on Windows a .ps1 runs in the system's
 * PowerShell (-NoProfile -ExecutionPolicy Bypass -File) and a .cmd or .bat in its cmd.exe (/d /s /c), any other kind not
 * at all. The program and the script are pinned by their real paths when the user approves (command.program), so that a
 * run with a window and one without start the same program whatever either PATH says.
 *
 * The fingerprint: the script, the program, and each argument that is the path of a regular file once resolved against
 * the folder, each by its real path with its SHA-256 (a file over HASH_MAX is refused), read in chunks of CHUNK bytes on
 * the handle it was opened and looked at by, so that a large program the user installed costs no more memory than a
 * chunk and lets the host's event loop run between chunks; only a file of at most COPY_MAX bytes is kept whole, as the
 * text an approval shows. Each entry has the file's identity (stamp: device, inode, size, and change and status-change
 * times in nanoseconds); a file whose identity is the one a known entry gives keeps that entry's hash and is not read
 * again, as a change of its content moves its status-change time, which no one but the system sets. A file of the system
 * is kept by its path alone (exempt): on Linux and macOS one whose owner is not the user and which the user cannot
 * write, nor any folder above it, which no folder of the user's holds either; on Windows one under SystemRoot,
 * ProgramFiles or ProgramFiles(x86). It is read without following a link at its last part, by its real path.
 *
 *   shapeOf(line, { platform })                       { script, args } or { refused }
 *   programOf(shape, { cwd, platform, env, envFrom, system })   { program, script: { real, bytes } } or { refused }
 *   filesOf(program, args, cwd)                       the real paths the fingerprint holds, the script and program first
 *   fingerprintOf(files, { platform, uid, env, known })   a Promise of { fingerprint: [{ real, size, mtime, stamp, sha256,
 *                                                    exempt }], texts } or { refused }; `known` entries { real, stamp,
 *                                                    sha256 } whose hash a file of that identity keeps
 *   keyOf(fingerprint)                               a string that is the same for the same files and contents
 *   changeOf(was, now)                               '' when the same, else which file and how, in words
 *   argvOf(program, args, platform)                  { file, args, verbatim } for the keeper (command-run.js)
 *   hashOf(command)                                  the hash of a command's line and folder, which an approval names
 *   proposalOf(command, { platform, env, envFrom, uid, system })   a Promise of the program, fingerprint and file texts
 *                                                    of a command now, every file read, or { refused }: `env` the command's environment, whose PATH
 *                                                    finds a program; `system` the machine's (the host's own), which says
 *                                                    where Windows is and which files are the system's
 *   saveCopies(dir, proposal), readCopies(dir)        the files' texts as read for the fingerprint, kept 0600
 *   diffOf(was, now)                                 the lines of a script that changed, - and + before them
 *
 * No editor API here.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SCRIPT_MAX = 256 * 1024;
const HASH_MAX = 256 * 1024 * 1024;
/* The texts kept beside an approval: those of the files of at most this many bytes. */
const COPY_MAX = 256 * 1024;
/* The bytes a file is read by at a time for its hash. */
const CHUNK = 1024 * 1024;
const LINE_MAX = 4000;
const SHAPE = 'command-shape: a model\'s command task runs one script file with plain arguments; put the work in a script file and name it first';
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/;
const FORBIDDEN = /[$`~*?[|&;<>(){}]/;
const FORBIDDEN_WIN = /[%!^]/;
const NOFOLLOW = fs.constants.O_NOFOLLOW || 0;
const WIN_KINDS = Object.freeze(['.ps1', '.cmd', '.bat']);

const refuse = (why) => ({ refused: String(why).slice(0, 300) });
/* Variable `key` of environment `env`, its name in any case, as Windows reads it. */
const envValue = (env, key) => {
  if (!env) return '';
  if (env[key]) return String(env[key]);
  const k = Object.keys(env).find((x) => x.toLowerCase() === key.toLowerCase());
  return k ? String(env[k] || '') : '';
};
const pathsOf = (platform) => (platform === 'win32' ? path.win32 : path.posix);

/* The words of `line`, quotes taken out, or null for a quote left open. */
function wordsOf(line) {
  const out = [];
  let w = '', has = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === "'" || c === '"') {
      const e = line.indexOf(c, i + 1);
      if (e < 0) return null;
      w += line.slice(i + 1, e);
      has = true;
      i = e;
      continue;
    }
    if (c === ' ') { if (has) out.push(w); w = ''; has = false; continue; }
    w += c;
    has = true;
  }
  if (has) out.push(w);
  return out;
}

function shapeOf(line, { platform = process.platform } = {}) {
  const s = typeof line === 'string' ? line : '';
  if (!s.trim() || s.length > LINE_MAX) return refuse(`${SHAPE} (1 to ${LINE_MAX} characters)`);
  if (INVISIBLE.test(s)) return refuse(`${SHAPE} (it has a control, zero-width or bidirectional character)`);
  const bad = s.match(FORBIDDEN) || (platform === 'win32' ? s.match(FORBIDDEN_WIN) : s.match(/\\/));
  if (bad) return refuse(`${SHAPE} (it has ${JSON.stringify(bad[0])})`);
  const words = wordsOf(s);
  if (!words) return refuse(`${SHAPE} (a quote is left open)`);
  if (!words.length) return refuse(SHAPE);
  const [script, ...args] = words;
  const P = pathsOf(platform);
  const rel = platform === 'win32' ? /^\.\.?[\\/]/ : /^\.\.?\//;
  if (!(P.isAbsolute(script) || rel.test(script))) return refuse(`${SHAPE} (${JSON.stringify(script.slice(0, 80))} is not the path of a file: give it as /path, ./path or ../path)`);
  if (platform === 'win32' && /^[\\/]{2}/.test(script)) return refuse(`${SHAPE} (a script on a network path cannot run)`);
  return { script, args };
}

/* The real path of `p`, or ''. */
const realOf = (p) => { try { return fs.realpathSync.native(p); } catch (_) { return ''; } };
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch (_) { return false; } };

/* Program `name` found through `env`'s PATH, its real path, or ''. */
function onPath(name, env) {
  for (const dir of String((env && env.PATH) || '').split(':').filter(Boolean)) {
    const p = path.posix.join(dir, name);
    try { fs.accessSync(p, fs.constants.X_OK); if (isFile(p)) return realOf(p); } catch (_) { /* not here */ }
  }
  return '';
}

function programOf(shape, { cwd, platform = process.platform, env = process.env, envFrom = '', system = process.env } = {}) {
  const P = pathsOf(platform);
  const given = P.resolve(String(cwd || ''), shape.script);
  const real = realOf(given);
  if (!real || !isFile(real)) return refuse(`command-script: ${given} is not a file on this machine`);
  let bytes;
  try {
    const st = fs.statSync(real);
    if (st.size > SCRIPT_MAX) return refuse(`command-script: ${given} is larger than ${SCRIPT_MAX / 1024} KB; a model's script is at most that`);
    bytes = fs.readFileSync(real);
  } catch (e) { return refuse(`command-script: ${given} cannot be read: ${(e && e.code) || e}`); }
  if (bytes.includes(0)) return refuse(`command-script: ${given} is not a text file`);
  try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (_) { return refuse(`command-script: ${given} is not UTF-8 text`); }
  if (platform === 'win32') {
    const kind = P.extname(real).toLowerCase();
    if (!WIN_KINDS.includes(kind)) return refuse(`command-script: on Windows a model's command runs a .ps1, .cmd or .bat file, not ${kind || 'a file with no extension'}`);
    const root = envValue(system, 'SystemRoot') || 'C:\\Windows';
    const program = kind === '.ps1'
      ? { interpreter: P.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), interpArgs: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File'], script: real, kind }
      : { interpreter: P.join(root, 'System32', 'cmd.exe'), interpArgs: ['/d', '/s', '/c'], script: real, kind };
    return { program, script: { real, bytes } };
  }
  const first = bytes.toString('utf8').split('\n')[0].replace(/\r$/, '');
  if (!first.startsWith('#!')) return refuse(`command-script: ${given} does not start with #!, which names the program that runs it`);
  const words = first.slice(2).trim().split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 2 || !words[0].startsWith('/')) return refuse(`command-script: its first line, ${JSON.stringify(first.slice(0, 120))}, is not #!/absolute/path with at most one argument`);
  let interpreter = '', interpArgs = [], pathFrom = '';
  if (path.posix.basename(words[0]) === 'env') {
    const name = words[1] || '';
    if (!/^[A-Za-z0-9][A-Za-z0-9._+-]*$/.test(name)) return refuse(`command-script: its first line, ${JSON.stringify(first.slice(0, 120))}, names no program for env to find`);
    interpreter = onPath(name, env);
    if (!interpreter) return refuse(`command-script: no program ${name} is on the PATH of ${envFrom || 'the environment'}`);
    pathFrom = envFrom || '';
  } else {
    interpreter = realOf(words[0]);
    if (!interpreter || !isFile(interpreter)) return refuse(`command-script: the program its first line names, ${words[0]}, is not on this machine`);
    if (words[1]) interpArgs = [words[1]];
  }
  return { program: Object.assign({ interpreter, interpArgs, script: real }, pathFrom ? { pathFrom } : {}), script: { real, bytes } };
}

function filesOf(program, args, cwd, { platform = process.platform } = {}) {
  const P = pathsOf(platform);
  const out = [program.script, program.interpreter];
  for (const a of args || []) {
    if (!a) continue;
    const r = realOf(P.resolve(String(cwd || ''), a));
    if (r && isFile(r) && !out.includes(r)) out.push(r);
  }
  return out.filter((x, i) => out.indexOf(x) === i);
}

/* Whether file `real` (its stat `st`) is the system's, kept by its path alone. */
function exemptOf(real, st, { platform = process.platform, uid = typeof process.getuid === 'function' ? process.getuid() : -1, env = process.env } = {}) {
  if (platform === 'win32') {
    const low = real.toLowerCase();
    return ['SystemRoot', 'ProgramFiles', 'ProgramFiles(x86)'].map((k) => envValue(env, k)).filter(Boolean)
      .some((root) => { const r = root.toLowerCase().replace(/[\\/]+$/, ''); return low.startsWith(`${r}\\`); });
  }
  const writable = (p) => { try { fs.accessSync(p, fs.constants.W_OK); return true; } catch (_) { return false; } };
  if (st.uid === uid || writable(real)) return false;
  for (let d = path.posix.dirname(real); ; d = path.posix.dirname(d)) {
    let ds;
    try { ds = fs.statSync(d); } catch (_) { return false; }
    if (ds.uid === uid || writable(d)) return false;
    if (d === '/') return true;
  }
}

/* A file's identity, from its stat read with bigint: while none of it changed, neither did its content. */
const stampOf = (st) => [st.dev, st.ino, st.size, st.mtimeNs, st.ctimeNs].map(String).join(':');

async function fingerprintOf(files, opts = {}) {
  const known = new Map();
  for (const k of Array.isArray(opts.known) ? opts.known : []) {
    if (!k || typeof k.real !== 'string' || typeof k.stamp !== 'string' || !k.stamp || typeof k.sha256 !== 'string' || !k.sha256) continue;
    if (!known.has(k.real)) known.set(k.real, new Map());
    if (!known.get(k.real).has(k.stamp)) known.get(k.real).set(k.stamp, k.sha256);
  }
  const fingerprint = [], texts = {};
  for (const real of files) {
    let fh = null;
    try {
      fh = await fs.promises.open(real, fs.constants.O_RDONLY | NOFOLLOW);
      const st = await fh.stat({ bigint: true });
      if (!st.isFile()) return refuse(`command-files: ${real} is not a regular file`);
      const size = Number(st.size);
      const entry = { real, size, mtime: Number(st.mtimeMs), stamp: stampOf(st) };
      if (exemptOf(real, { uid: Number(st.uid) }, opts)) { fingerprint.push(Object.assign(entry, { sha256: null, exempt: true })); continue; }
      const same = known.has(real) ? known.get(real).get(entry.stamp) : undefined;
      if (same) { fingerprint.push(Object.assign(entry, { sha256: same, exempt: false })); continue; }
      if (size > HASH_MAX) return refuse(`command-files: ${real} is larger than ${HASH_MAX / 1024 / 1024} MB, too large to fingerprint`);
      const hash = crypto.createHash('sha256');
      const chunk = Buffer.allocUnsafe(Math.max(1, Math.min(CHUNK, size)));
      let whole = size <= COPY_MAX ? [] : null;
      let at = 0;
      while (at < size) {
        const { bytesRead } = await fh.read(chunk, 0, Math.min(chunk.length, size - at), at);
        if (!bytesRead) break;
        hash.update(chunk.subarray(0, bytesRead));
        if (whole) whole.push(Buffer.from(chunk.subarray(0, bytesRead)));
        at += bytesRead;
      }
      fingerprint.push(Object.assign(entry, { size: at, sha256: hash.digest('hex'), exempt: false }));
      const read = whole ? Buffer.concat(whole) : null;
      whole = null;
      if (read && !read.includes(0)) {
        try { texts[real] = new TextDecoder('utf-8', { fatal: true }).decode(read); } catch (_) { /* not text: kept by its hash alone */ }
      }
    } catch (e) {
      return refuse(`command-files: ${real} cannot be read: ${(e && e.code) || e}`);
    } finally { if (fh) { try { await fh.close(); } catch (_) { /* closed */ } } }
  }
  return { fingerprint, texts };
}

const keyOf = (fp) => JSON.stringify((Array.isArray(fp) ? fp : []).map((f) => [String(f.real), f.exempt === true ? 'exempt' : String(f.sha256 || '')]).sort());

function changeOf(was, now) {
  const a = new Map((Array.isArray(was) ? was : []).map((f) => [f.real, f]));
  const b = new Map((Array.isArray(now) ? now : []).map((f) => [f.real, f]));
  for (const [real, f] of a) {
    const g = b.get(real);
    if (!g) return `${real} is no longer one of its files`;
    if ((f.exempt === true) !== (g.exempt === true)) return `${real} is ${g.exempt === true ? 'now' : 'no longer'} a file of the system`;
    if (f.exempt !== true && f.sha256 !== g.sha256) return `${real} changed`;
  }
  for (const real of b.keys()) if (!a.has(real)) return `${real} is a new file of it`;
  return '';
}

function argvOf(program, args, platform = process.platform) {
  const a = (args || []).map(String);
  if (platform === 'win32' && program.kind !== '.ps1') {
    /* cmd.exe /s takes away the outer quotes and runs the rest as written; the shape lets no quote into a word. */
    return { file: program.interpreter, args: [...program.interpArgs, `""${program.script}"${a.map((x) => ` "${x}"`).join('')}"`], verbatim: true };
  }
  return { file: program.interpreter, args: [...program.interpArgs, program.script, ...a], verbatim: false };
}

const hashOf = (command) => crypto.createHash('sha256').update(JSON.stringify([String((command && command.line) || ''), String((command && command.cwd) || '')])).digest('hex');

async function proposalOf(command, { platform = process.platform, env = process.env, envFrom = '', uid, system = process.env } = {}) {
  const shape = shapeOf(command && command.line, { platform });
  if (shape.refused) return shape;
  const p = programOf(shape, { cwd: command.cwd, platform, env, envFrom, system });
  if (p.refused) return p;
  const files = filesOf(p.program, shape.args, command.cwd, { platform });
  /* Which files are the system's is the machine's to say, not the environment the command gets: each run's check
     (schedule-commands.js) reads the host's own, and the two must judge a file alike. */
  const f = await fingerprintOf(files, { platform, env: system, ...(uid === undefined ? {} : { uid }) });
  if (f.refused) return f;
  return { program: p.program, args: shape.args, fingerprint: f.fingerprint, texts: f.texts };
}

/* Keeps `proposal`'s program, fingerprint and texts in folder `dir` (made 0700, its files 0600), replacing what was. */
function saveCopies(dir, proposal) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const names = {};
  let n = 0;
  for (const [real, text] of Object.entries(proposal.texts || {})) {
    const name = `${n++}.txt`;
    names[real] = name;
    const tmp = path.join(dir, `${name}.${process.pid}.tmp`);
    fs.writeFileSync(tmp, text, { mode: 0o600 });
    fs.renameSync(tmp, path.join(dir, name));
  }
  const meta = { format: 1, program: proposal.program, args: proposal.args || [], fingerprint: proposal.fingerprint, names };
  const tmp = path.join(dir, `meta.json.${process.pid}.tmp`);
  fs.writeFileSync(tmp, `${JSON.stringify(meta)}\n`, { mode: 0o600 });
  fs.renameSync(tmp, path.join(dir, 'meta.json'));
  for (const x of fs.readdirSync(dir)) if (/^\d+\.txt$/.test(x) && !Object.values(names).includes(x)) { try { fs.unlinkSync(path.join(dir, x)); } catch (_) { /* left */ } }
}

/* What saveCopies() kept in `dir`: { program, args, fingerprint, texts }, or null. */
function readCopies(dir) {
  let meta;
  try { meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')); } catch (_) { return null; }
  if (!meta || typeof meta !== 'object') return null;
  const texts = {};
  for (const [real, name] of Object.entries(meta.names || {})) {
    if (!/^\d+\.txt$/.test(String(name))) continue;
    try { texts[real] = fs.readFileSync(path.join(dir, name), 'utf8'); } catch (_) { /* gone */ }
  }
  return { program: meta.program || null, args: Array.isArray(meta.args) ? meta.args : [], fingerprint: Array.isArray(meta.fingerprint) ? meta.fingerprint : [], texts };
}

/* The lines of `was` and `now` that differ, past the lines both start and end with: [' ' | '-' | '+', line]. */
function diffOf(was, now, { context = 3, max = 400 } = {}) {
  const a = String(was || '').split(/\r?\n/), b = String(now || '').split(/\r?\n/);
  /* The line end of both last lines is no line of its own. */
  if (a.length > 1 && b.length > 1 && a[a.length - 1] === '' && b[b.length - 1] === '') { a.pop(); b.pop(); }
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  if (s === a.length && s === b.length) return [];
  const out = [];
  for (let i = Math.max(0, s - context); i < s; i++) out.push([' ', a[i]]);
  for (let i = s; i < a.length - e; i++) out.push(['-', a[i]]);
  for (let i = s; i < b.length - e; i++) out.push(['+', b[i]]);
  for (let i = b.length - e; i < Math.min(b.length, b.length - e + context); i++) out.push([' ', b[i]]);
  return out.slice(0, max);
}

module.exports = { shapeOf, programOf, filesOf, fingerprintOf, exemptOf, keyOf, changeOf, argvOf, hashOf, proposalOf, saveCopies, readCopies, diffOf, SHAPE, SCRIPT_MAX, HASH_MAX, COPY_MAX, CHUNK, LINE_MAX };
