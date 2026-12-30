// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a window writes to the extension's global state as it closes, kept in a file as well. VS Code calls an
 * extension's deactivate() only once it has stopped taking the extension's writes to its global state, so such a write
 * is lost; the next window that opens puts it in from the file, each kind of record as its own module decides
 * (src/host/recent-models.js foldClosingPicks, src/host/prompt-recall.js foldClosingPrompts). Each kind has a folder of
 * its own under the chat pages' folder (chat/src/paths.js root()), with one file in it for each closing process, named
 * after the process's id.
 *
 *   dirOf(name)              the folder of the records named `name`
 *   fileOf(name)             this process's file in it
 *   keepClosing(file, data)  writes `data`, an object, there at once with `format`; whether it was written
 *   takeClosing(dir)         the data of every process's file in `dir` of this format, the oldest file first; each such
 *                            file is taken out whatever it held. A file another window has not yet put in place (under
 *                            its temporary name, src/files.js writeAtomic) is left.
 */
const fs = require('fs');
const path = require('path');
const paths = require('../paths');
const { writeAtomic } = require('../../../src/files');

const FORMAT = 1;
const FOLDER = 'closing-writes';

const dirOf = (name) => path.join(paths.root(), FOLDER, String(name));
const fileOf = (name) => path.join(dirOf(name), `${process.pid}.json`);

function keepClosing(file, data) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeAtomic(file, JSON.stringify({ ...data, format: FORMAT }));
    return true;
  } catch (_) { return false; }
}

function takeClosing(dir) {
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => /^\d+\.json$/.test(n)); } catch (_) { return []; }
  const files = names.map((n) => {
    const file = path.join(dir, n);
    let at = 0;
    try { at = fs.statSync(file).mtimeMs; } catch (_) { at = 0; }
    return { file, at };
  }).sort((a, b) => a.at - b.at);
  const out = [];
  for (const { file } of files) {
    let d = null;
    try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { d = null; }
    try { fs.unlinkSync(file); } catch (_) { /* another window took it */ }
    if (d && typeof d === 'object' && d.format === FORMAT) out.push(d);
  }
  return out;
}

module.exports = { dirOf, fileOf, keepClosing, takeClosing, FORMAT };
