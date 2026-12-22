// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/antigravity/pyextra.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * What the Antigravity plugin's Node scripts need, beyond pycompat, to give what their Python forms gave: Python's
 * reading of a value (truth, str(), repr(), dict.get(), str.strip()), of a path (os.path.join() without normalising,
 * isabs(), abspath(), expanduser(), realpath() of a path that need not exist) and of a text file (the line ends Python's
 * text mode writes and reads). Each is the Python built-in of the same name, for the values a script reads from JSON.
 * No Python form: nothing in Python imports it.
 */
const fs = require('fs');
const os = require('os');
const nodePath = require('path');
const { json_dumps } = require('./pycompat');

const WIN = process.platform === 'win32';

/* Whether Python takes `v` as true: an empty string, list or object is false, as are 0, None and False. */
function truthy(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string' || Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object') return Object.keys(v).length > 0;
  return true;
}

/* dict.get(key): the value at `key` of object `o`, or null when it has none. */
const get = (o, key) => (o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, key) && o[key] !== undefined ? o[key] : null);

/* `v or ""`: `v` when Python takes it as true, else ''. */
const or_empty = (v) => (truthy(v) ? v : '');

/* The characters Python's repr writes as escapes in a string: those str.isprintable() refuses, other than the space. */
const UNPRINTABLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u;
const hex = (c, n) => c.toString(16).padStart(n, '0');

/* Python's repr of string `s`: in single quotes unless it holds one and no double quote. */
function reprString(s) {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = q;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (ch === q || ch === '\\') out += `\\${ch}`;
    else if (ch === '\t') out += '\\t';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch !== ' ' && UNPRINTABLE.test(ch)) out += c < 0x100 ? `\\x${hex(c, 2)}` : c < 0x10000 ? `\\u${hex(c, 4)}` : `\\U${hex(c, 8)}`;
    else out += ch;
  }
  return out + q;
}

/* repr(v) of a value read from JSON. A number is written as Python wrote it (pycompat.json_dumps), which cannot tell a
   whole float such as 1.0 from an int: JSON.parse reads both as 1. */
function repr(v) {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') return json_dumps(v);
  if (typeof v === 'string') return reprString(v);
  if (Array.isArray(v)) return `[${v.map(repr).join(', ')}]`;
  return `{${Object.keys(v).map((k) => `${reprString(k)}: ${repr(v[k])}`).join(', ')}}`;
}

/* str(v) of a value read from JSON. */
const str = (v) => (typeof v === 'string' ? v : repr(v));

/* The characters str.strip() takes off: Python's whitespace, which has the separators U+001C to U+001F and U+0085 and
   not the U+FEFF that String.prototype.trim() also takes. */
const PY_SPACE = '\\t\\n\\x0b\\x0c\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const STRIP = new RegExp(`^[${PY_SPACE}]+|[${PY_SPACE}]+$`, 'g');
/* str.strip() with no argument. */
const strip = (s) => s.replace(STRIP, '');

/* os.path.join(first, *parts) for parts that are names, not paths: a separator between two unless the first ends with
   one (or, on Windows, is a drive such as C:), and nothing normalised, as Python joins. */
function join(first, ...parts) {
  let out = String(first);
  for (const p of parts) {
    const ends = WIN ? (out === '' || /[\\/]$/.test(out) || /^[A-Za-z]:$/.test(out)) : (out === '' || out.endsWith('/'));
    out += `${ends ? '' : (WIN ? '\\' : '/')}${p}`;
  }
  return out;
}

/* os.path.expanduser("~"): USERPROFILE on Windows (else HOMEDRIVE and HOMEPATH), elsewhere HOME without a trailing
   slash (else the user's entry in the password file). */
function user_home() {
  const env = process.env;
  if (WIN) {
    if (env.USERPROFILE !== undefined) return env.USERPROFILE;
    if (env.HOMEPATH === undefined) return '~';
    return join(env.HOMEDRIVE || '', env.HOMEPATH);
  }
  const home = env.HOME !== undefined ? env.HOME : os.homedir();
  return home.replace(/\/+$/, '') || '/';
}

/* os.path.isabs(p), as Python 3.13 and later read it: on Windows a drive with a separator after it, or two separators at
   the start; elsewhere a / at the start. */
const isabs = (p) => (WIN ? /^([A-Za-z]:[\\/]|[\\/]{2})/.test(String(p)) : String(p).startsWith('/'));

/* os.path.abspath(p): `p` against the current folder, with . and .. taken out. */
const abspath = (p) => nodePath.resolve(String(p));

/* The home folder of user `name` in the password file, or null when it has none there. */
function passwdHome(name) {
  try { const me = os.userInfo(); if (me.username === name) return me.homedir; } catch (_) { /* read below */ }
  try {
    for (const line of fs.readFileSync('/etc/passwd', 'utf8').split('\n')) {
      const f = line.split(':');
      if (f.length >= 7 && f[0] === name) return f[5];
    }
  } catch (_) { /* no password file */ }
  return null;
}

/* os.path.expanduser(p): a ~ or ~<user> at the start as that user's home folder. On Windows another user's is the
   folder beside this user's named for them, as Python guesses it; elsewhere it is read from the password file. */
function expanduser(p) {
  const s = String(p);
  if (!s.startsWith('~')) return s;
  let i = 1;
  while (i < s.length && !(s[i] === '/' || (WIN && s[i] === '\\'))) i += 1;
  const rest = s.slice(i);
  if (WIN) {
    const env = process.env;
    let home;
    if (env.USERPROFILE !== undefined) home = env.USERPROFILE;
    else if (env.HOMEPATH !== undefined) home = join(env.HOMEDRIVE || '', env.HOMEPATH);
    else return s;
    if (i !== 1) {
      const target = s.slice(1, i);
      const current = env.USERNAME;
      if (target !== current) {
        if (current !== nodePath.win32.basename(home)) return s;
        home = join(nodePath.win32.dirname(home), target);
      }
    }
    return home + rest;
  }
  let home = i === 1 ? (process.env.HOME !== undefined ? process.env.HOME : os.homedir()) : passwdHome(s.slice(1, i));
  if (home === null) return s;
  home = home.replace(/\/+$/, '');
  return (home + rest) || '/';
}

/* os.path.realpath(p): `p` made absolute, its links resolved as far as it exists, the rest kept as it is. Python
   resolves a path that is not there without complaint, and so names the file a plan will be in before it is written.
   The system's own resolution (realpathSync.native), as Python's, which on Windows also gives the long form of a
   short name. */
function realpath(p) {
  const a = abspath(p);
  try { return fs.realpathSync.native(a); } catch (_) { /* resolved below as far as it exists */ }
  const parent = nodePath.dirname(a);
  if (parent === a) return a;
  return nodePath.join(realpath(parent), nodePath.basename(a));
}

/* `text` as a file Python opened for writing in text mode holds it: on Windows each \n as \r\n. */
const text_out = (text) => (WIN ? String(text).replace(/\n/g, '\r\n') : String(text));

/* The lines of `text` as file.readlines() in text mode gives them: \r\n and a lone \r read as \n, each line with its
   \n. */
const lines_in = (text) => String(text).replace(/\r\n?/g, '\n').match(/[^\n]*\n|[^\n]+$/g) || [];

module.exports = { truthy, get, or_empty, repr, str, strip, join, user_home, isabs, abspath, expanduser, realpath, text_out, lines_in };
