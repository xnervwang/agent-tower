// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The files a user's scheduled command names, and a fingerprint of them, so that a run's record can say that they
 * changed since the run before (src/agent-host/schedule-commands.js). It is a best effort and only a record: a shell
 * command can reach files in ways no reading of its text shows, and nothing is held back for it.
 *
 *   wordsOf(line)    the words of `line` as a POSIX shell splits them, quotes and backslashes taken out, each simple
 *                    command's words in a list of its own; a word with an expansion ($, a backtick) is left out, and an
 *                    assignment before a command's program is not a word of it
 *   filesOf(line, { cwd, env, platform, home })
 *                    the regular files the line names: each simple command's program, found through PATH (and PATHEXT on
 *                    Windows) when its name has no folder in it, and each other word that is the path of a file,
 *                    relative to `cwd`, `~` the home folder; each once, by its real path
 *   fingerprintOf(files, { known })   a Promise of [{ path, real, size, sha256, stamp }], the SHA-256 of a file up to
 *                    HASH_MAX, its size and change time in place of it for a larger one, a size of -1 for one that is
 *                    not there; read as file-hash.js reads a command's files, in chunks between turns of the event loop,
 *                    a file whose identity (stamp) is that of a `known` entry { real, stamp, sha256 } keeping its hash
 *   sameFingerprint(a, b)  whether two fingerprints name the same files with the same contents
 *
 * No editor API here.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { realPath } = require('../folders');
const fileHash = require('./file-hash');

const HASH_MAX = 16 * 1024 * 1024;
const OPERATORS = /^(?:;|&&|\|\||\||&|\(|\)|<|>|>>|<&|>&|2>|2>>|2>&1|&>)$/;

function wordsOf(line) {
  const cmds = [[]];
  let w = '', has = false, dyn = false, i = 0;
  const s = String(line || '');
  const push = () => { if (has && !dyn) cmds[cmds.length - 1].push(w); w = ''; has = false; dyn = false; };
  const next = () => { push(); if (cmds[cmds.length - 1].length) cmds.push([]); };
  while (i < s.length) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length) { w += s[i + 1]; has = true; i += 2; continue; }
    if (c === "'") { const e = s.indexOf("'", i + 1); w += s.slice(i + 1, e < 0 ? s.length : e); has = true; i = e < 0 ? s.length : e + 1; continue; }
    if (c === '"') {
      let j = i + 1;
      while (j < s.length && s[j] !== '"') { if (s[j] === '\\' && j + 1 < s.length) { w += s[j + 1]; j += 2; continue; } if (s[j] === '$' || s[j] === '`') dyn = true; w += s[j]; j++; }
      has = true; i = j + 1; continue;
    }
    if (c === '$' || c === '`') { dyn = true; has = true; w += c; i++; continue; }
    if (c === '\n' || c === ';' || c === '|' || c === '&' || c === '(' || c === ')') { next(); i++; continue; }
    if (c === '<' || c === '>') { push(); i++; continue; }
    if (/\s/.test(c)) { push(); i++; continue; }
    w += c; has = true; i++;
  }
  push();
  return cmds.filter((c) => c.length).map((c) => { let k = 0; while (k < c.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(c[k])) k++; return c.slice(k); }).filter((c) => c.length && !OPERATORS.test(c[0]));
}

const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch (_) { return false; } };

/* Program `name` found through `env`'s PATH, or ''. */
function onPath(name, env, platform) {
  const sep = platform === 'win32' ? ';' : ':';
  const get = (k) => { const key = Object.keys(env || {}).find((x) => (platform === 'win32' ? x.toLowerCase() === k.toLowerCase() : x === k)); return key ? env[key] : ''; };
  const exts = platform === 'win32' ? ['', ...String(get('PATHEXT') || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean)] : [''];
  for (const dir of String(get('PATH') || '').split(sep).filter(Boolean)) {
    for (const e of exts) { const p = path.join(dir, name + e); if (isFile(p)) return p; }
  }
  return '';
}

function filesOf(line, { cwd = process.cwd(), env = process.env, platform = process.platform, home = os.homedir() } = {}) {
  const out = new Map();
  const add = (p) => { if (!p || !isFile(p)) return; const real = realPath(p); if (!out.has(real)) out.set(real, { path: p, real }); };
  const resolve = (w) => (w.startsWith('~/') || w === '~' ? path.join(home, w.slice(1)) : path.resolve(cwd, w));
  for (const words of wordsOf(line)) {
    const [prog, ...rest] = words;
    if (/[\\/]/.test(prog)) add(resolve(prog));
    else add(onPath(prog, env, platform));
    /* An option's value (--config=file) is a word too; an option alone is not. */
    for (const w of rest) { const v = w.replace(/^-{1,2}[A-Za-z0-9-]+=/, ''); if (v && (v !== w || !w.startsWith('-'))) add(resolve(v)); }
  }
  return [...out.values()];
}

async function fingerprintOf(files, { known } = {}) {
  const k = fileHash.knownOf(known);
  const out = [];
  for (const f of Array.isArray(files) ? files : []) {
    const real = f.real || f.path;
    let r;
    try { r = await fileHash.hashFile(real, { max: HASH_MAX, known: k }); } catch (_) { out.push({ path: f.path, real, size: -1, sha256: '' }); continue; }
    if (r.why === 'too-large') { out.push({ path: f.path, real, size: r.size, mtimeMs: r.mtimeMs, sha256: '', stamp: r.stamp }); continue; }
    out.push({ path: f.path, real, size: r.size, sha256: r.why ? '' : r.sha256, ...(r.why ? {} : { stamp: r.stamp }) });
  }
  return out;
}

const keyOf = (fp) => JSON.stringify((Array.isArray(fp) ? fp : []).map((f) => [f.real, f.size, f.sha256 || '', f.sha256 ? 0 : f.mtimeMs || 0]).sort());
const sameFingerprint = (a, b) => keyOf(a) === keyOf(b);

module.exports = { wordsOf, filesOf, fingerprintOf, sameFingerprint, onPath, HASH_MAX };
