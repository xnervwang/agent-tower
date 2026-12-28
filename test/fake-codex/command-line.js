// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line Codex's app-server gives a command as in a commandExecution item: the words Codex started the command with,
 * joined as the Rust crate shlex 1.3.0 joins them (shlex_join() in Codex's shell-command crate). Each word is cut into
 * chunks, and each chunk is left bare, put in single quotes or put in double quotes, the first of those that can hold
 * the whole chunk: a backslash goes only in double quotes, escaped there, and $, a backquote, ! and ^ only in single
 * quotes, ^ only right after the opening quote.
 */
const BARE = /^[-+./:@\]_0-9A-Za-z]$/;
const NOT_SINGLE = "'^\\";
const NOT_DOUBLE = '`$!^';
const [UNQUOTED, SINGLE, DOUBLE] = [1, 2, 4];

function quote(word) {
  const s = String(word);
  if (!s) return "''";
  let out = '';
  for (let i = 0; i < s.length;) {
    let ok = UNQUOTED | SINGLE | DOUBLE;
    let j = i;
    if (s[j] === '^') { ok = SINGLE; j++; }
    for (; j < s.length; j++) {
      const c = s[j];
      let now = ok;
      if (c.charCodeAt(0) >= 0x80 || !BARE.test(c)) now &= ~UNQUOTED;
      if (c.charCodeAt(0) < 0x80 && NOT_SINGLE.includes(c)) now &= ~SINGLE;
      if (c.charCodeAt(0) < 0x80 && NOT_DOUBLE.includes(c)) now &= ~DOUBLE;
      if (!now) break;
      ok = now;
    }
    const chunk = s.slice(i, j);
    if (ok & UNQUOTED) out += chunk;
    else if (ok & SINGLE) out += `'${chunk}'`;
    else out += `"${chunk.replace(/[$`"\\]/g, '\\$&')}"`;
    i = j;
  }
  return out;
}

const shlexJoin = (words) => words.map(quote).join(' ');

module.exports = { shlexJoin, quote };
