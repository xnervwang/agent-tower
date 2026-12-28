// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Matching a path a page row carries, or one a message names, against one a window test builds, and reading what a
 * screen reader hears from Playwright's accessibility tree, the same way on every system
 * (test/parts/96zzz-file-path-match.js checks them).
 */
const path = require('path');

/* Whether `a` and `b` name the same file under path module `p` (path.win32 or path.posix; the running system's by
   default). On Windows the case of the letters and the kind of slash do not count: VS Code gives a folder's drive in
   lower case ("c:\..."), while Node and the test write it in upper case ("C:\..."). */
function samePath(a, b, p = path) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  if (p.sep !== '\\') return a === b;
  return p.normalize(a).toLowerCase() === p.normalize(b).toLowerCase();
}

/* Whether `text` names `file` at `line` as "<file>:<line>", with no further digit after the line. On Windows, as in
   samePath, the case of the letters and the kind of slash do not count: a message built from VS Code's path for a
   document (Uri.fsPath) has its drive in lower case ("c:\..."), while the test builds the path from Node's, in upper
   case ("C:\..."). */
function namesFileAt(text, file, line, p = path) {
  if (typeof text !== 'string' || typeof file !== 'string' || !file) return false;
  const fold = (s) => (p.sep === '\\' ? s.replace(/\//g, '\\').toLowerCase() : s);
  const hay = fold(text);
  const want = fold(`${file}:${line}`);
  for (let at = hay.indexOf(want); at !== -1; at = hay.indexOf(want, at + 1)) {
    if (!/\d/.test(hay.charAt(at + want.length))) return true;
  }
  return false;
}

/* The words of an accessibility tree as Playwright writes it (ariaSnapshot), with the quoting of its "..." names
   undone, so that a Windows path in a name reads "C:\w\a" rather than "C:\\w\\a". */
function unquoted(tree) {
  return String(tree).replace(/\\(["\\])/g, '$1');
}

/* Whether what a screen reader hears, `heard`, offers to open a file by its path: "Open /..." or "Open C:\...". */
function opensPath(heard) {
  return /Open (?:\/|[A-Za-z]:[\\/]|\\\\)/.test(unquoted(heard));
}

/* The words an accessibility tree (ariaSnapshot) reads out, in order and joined by single spaces: each node's name
   ('- link "notes.txt"') and each run of text ('- text: tips'), whether the row is one button named by all of them or
   a line of text and a link. */
function heardWords(tree) {
  const words = String(tree).split('\n').map((line) => {
    const text = /^\s*- text: (.*)$/.exec(line);
    if (text) {
      const v = text[1].trim();
      return v.length > 1 && v.startsWith('"') && v.endsWith('"') ? unquoted(v.slice(1, -1)) : v;
    }
    const named = /^\s*- '?[\w-]+ "((?:[^"\\]|\\.)*)"/.exec(line);
    return named ? unquoted(named[1]) : '';
  });
  return words.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

module.exports = { samePath, namesFileAt, unquoted, opensPath, heardWords };
