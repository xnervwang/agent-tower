// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which of the auto mode lines at the top of a Claude Code page's message box (media/claude-permission-mode.js) the user
 * closed on this computer, kept in a file of the chat pages' folder (paths.js root()), so that a line closed once stays
 * closed in every window, after a reload and after VS Code is quit and opened again.
 *
 * A page keeps them in its own storage too, as Claude Code's panel does, but that storage does not always last: VS Code
 * gives a chat tab's page an origin it records in its own state database, and a VS Code that cannot open that database
 * keeps it in memory, so the next start gives the page a new origin with empty storage; another VS Code on this computer
 * (another installation or user data folder) has storage of its own. Claude Code's panel also has its program record the
 * default's line as seen, in the program's config file, but the program does that only for a process with the panel's
 * entry point, which the programs of these pages do not have.
 *
 * The file holds { closed: { <kind>: <time it was closed> } }, kind 'fromDefault' (Auto mode is now the default) or 'on'
 * (Auto mode is on). Closing the default's line closes the other one too, as in the panel.
 *
 *   fileOf(root?)           the file's path
 *   closedKinds(file)       the kinds closed, in KINDS' order; none for a file that is missing or not of this shape
 *   close(kind, file, now)  keeps `kind` closed, and with the default's the other one; returns closedKinds() after it.
 *                           Throws when the file cannot be written
 *   createReader(file)      a function giving closedKinds(file), which reads the file again only once its size or time
 *                           has changed: the host asks before each auto mode message it posts
 */
const fs = require('fs');
const path = require('path');
const paths = require('../paths');
const { writeAtomic } = require('../../../src/files');

const FILE = 'claude-mode-line.json';
const KINDS = Object.freeze(['fromDefault', 'on']);
/* The kinds that closing `kind` closes. */
const CLOSES = Object.freeze({ fromDefault: Object.freeze(['fromDefault', 'on']), on: Object.freeze(['on']) });

const fileOf = (root = paths.root()) => path.join(root, FILE);

/* The file's object, or {} for one missing or not an object. */
function readRecord(file) {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch (_) { return {}; }
}
const closedOf = (rec) => (rec.closed && typeof rec.closed === 'object' && !Array.isArray(rec.closed) ? rec.closed : {});

function closedKinds(file) {
  const closed = closedOf(readRecord(file));
  return KINDS.filter((k) => Number(closed[k]) > 0);
}

function close(kind, file, now = Date.now()) {
  const list = CLOSES[kind];
  if (!list) return closedKinds(file);
  const rec = readRecord(file);
  const closed = { ...closedOf(rec) };
  let changed = false;
  for (const k of list) if (!(Number(closed[k]) > 0)) { closed[k] = now; changed = true; }
  if (changed) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeAtomic(file, `${JSON.stringify({ ...rec, closed }, null, 2)}\n`, undefined, { tries: 3 });
  }
  return KINDS.filter((k) => Number(closed[k]) > 0);
}

function createReader(file) {
  let seen = null;
  let kinds = [];
  return () => {
    let key = 'none';
    try { const s = fs.statSync(file); key = `${s.size}:${s.mtimeMs}`; } catch (_) { key = 'none'; }
    if (key !== seen) { seen = key; kinds = key === 'none' ? [] : closedKinds(file); }
    return kinds.slice();
  };
}

module.exports = { fileOf, closedKinds, close, createReader, KINDS, FILE };
