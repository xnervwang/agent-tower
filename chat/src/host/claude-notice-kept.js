// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which of the warnings over a Claude Code page's message box that Don't show again closes for good the user closed on
 * this computer, kept in a file of the chat pages' folder (paths.js root()), so that one closed once stays closed in
 * every window, after a reload and after VS Code is quit and opened again. Claude Code's panel keeps each in its page's
 * storage, by the program's tag for it; the pages keep them there too, but that storage does not always last
 * (claude-mode-line-kept.js says why).
 *
 * The warnings are the program's that prompt caching is off, for every model (prompt_caching_off) or for some
 * (prompt_caching_partly_off); each is closed on its own, as in the panel.
 *
 * The file holds { closed: { <tag>: <time it was closed> } }.
 *
 *   fileOf(root?)          the file's path
 *   closedTags(file)       the tags closed, in TAGS' order; none for a file that is missing or not of this shape
 *   close(tag, file, now)  keeps `tag` closed; returns closedTags() after it. Throws when the file cannot be written
 */
const fs = require('fs');
const path = require('path');
const paths = require('../paths');
const { writeAtomic } = require('../../../src/files');

const FILE = 'claude-notices-closed.json';
const TAGS = Object.freeze(['prompt_caching_off', 'prompt_caching_partly_off']);

const fileOf = (root = paths.root()) => path.join(root, FILE);

/* The file's object, or {} for one missing or not an object. */
function readRecord(file) {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch (_) { return {}; }
}
const closedOf = (rec) => (rec.closed && typeof rec.closed === 'object' && !Array.isArray(rec.closed) ? rec.closed : {});

function closedTags(file) {
  const closed = closedOf(readRecord(file));
  return TAGS.filter((t) => Number(closed[t]) > 0);
}

function close(tag, file, now = Date.now()) {
  if (!TAGS.includes(tag)) return closedTags(file);
  const rec = readRecord(file);
  const closed = { ...closedOf(rec) };
  if (!(Number(closed[tag]) > 0)) {
    closed[tag] = now;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeAtomic(file, `${JSON.stringify({ ...rec, closed }, null, 2)}\n`, undefined, { tries: 3 });
  }
  return TAGS.filter((t) => Number(closed[t]) > 0);
}

module.exports = { fileOf, closedTags, close, TAGS, FILE };
