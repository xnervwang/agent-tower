// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
'use strict';
/*
 * Reads a file another process appends JSON lines to, such as the request log of the stand-in app-server
 * (test/fake-codex-app-server.js, FAKE_CODEX_LOG). A line is whole only once its newline is there: a reader can see the
 * start of a line the other process is still writing, as an append that crosses a page boundary reaches the file a page
 * at a time, so only the lines before the last newline are read. A file that is not there has no lines.
 */
const fs = require('fs');

function readJsonLines(file) {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e && e.code === 'ENOENT') return []; throw e; }
  const end = text.lastIndexOf('\n');
  return end < 0 ? [] : text.slice(0, end).split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
}

module.exports = { readJsonLines };
