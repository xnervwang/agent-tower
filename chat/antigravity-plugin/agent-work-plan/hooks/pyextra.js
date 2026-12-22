// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/antigravity/pyextra.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * What the Antigravity plugin's Node scripts need, beyond pycompat, to give what their Python forms gave: Python's
 * reading of a value (truth, str(), repr(), dict.get(), str.strip()) and of a path (os.path.join() without
 * normalising, expanduser(), realpath() of a path that need not exist). Each is the Python built-in of the same name,
 * for the values a script reads from JSON. No Python form: nothing in Python imports it.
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

/* os.path.realpath(p) of an absolute path: its links resolved as far as it exists, the rest kept as it is. Python
   resolves a path that is not there without complaint, and so names the file a plan will be in before it is written.
   The system's own resolution (realpathSync.native), as Python's, which on Windows also gives the long form of a
   short name. */
function realpath(p) {
  try { return fs.realpathSync.native(p); } catch (_) { /* resolved below as far as it exists */ }
  const parent = nodePath.dirname(p);
  if (parent === p) return p;
  return nodePath.join(realpath(parent), nodePath.basename(p));
}

module.exports = { truthy, get, or_empty, repr, str, strip, join, user_home, realpath };
