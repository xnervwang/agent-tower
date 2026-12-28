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
 *   fingerprintOf(files)  [{ path, real, size, sha256 }], the SHA-256 of a file up to HASH_MAX, its size and change time
 *                    in place of it for a larger one
 *   sameFingerprint(a, b)  whether two fingerprints name the same files with the same contents
 *
 * No editor API here.
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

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
  const add = (p) => { if (!p || !isFile(p)) return; let real = p; try { real = fs.realpathSync(p); } catch (_) { real = p; } if (!out.has(real)) out.set(real, { path: p, real }); };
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

function fingerprintOf(files) {
  return (Array.isArray(files) ? files : []).map((f) => {
    let st = null;
    try { st = fs.statSync(f.real || f.path); } catch (_) { return { path: f.path, real: f.real || f.path, size: -1, sha256: '' }; }
    if (st.size > HASH_MAX) return { path: f.path, real: f.real || f.path, size: st.size, mtimeMs: st.mtimeMs, sha256: '' };
    let sha256 = '';
    try { sha256 = crypto.createHash('sha256').update(fs.readFileSync(f.real || f.path)).digest('hex'); } catch (_) { sha256 = ''; }
    return { path: f.path, real: f.real || f.path, size: st.size, sha256 };
  });
}

const keyOf = (fp) => JSON.stringify((Array.isArray(fp) ? fp : []).map((f) => [f.real, f.size, f.sha256 || '', f.sha256 ? 0 : f.mtimeMs || 0]).sort());
const sameFingerprint = (a, b) => keyOf(a) === keyOf(b);

module.exports = { wordsOf, filesOf, fingerprintOf, sameFingerprint, onPath, HASH_MAX };
