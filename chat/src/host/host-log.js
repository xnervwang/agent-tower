// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host's log (src/agent-host/main.js, run/<host>/host.log), for Show Logs: what the host and its
 * engines wrote since it was last shown, the programs' standard error among it, which goes into the chat pages' own
 * log before it is shown. The file is read only then. The first time, its last FIRST_LINES lines; after that, what
 * came since. A file moved aside and begun again is read from its start.
 */
const fs = require('fs');

const FIRST_LINES = 200;
/* The most of the file read at once. */
const MAX_BYTES = 256 * 1024;

function createHostLog({ file }) {
  let offset = -1;
  /* The lines added since the last call, [] for none or no file. */
  function newLines() {
    let st;
    try { st = fs.statSync(file()); } catch (_) { return []; }
    if (!st.isFile()) return [];
    const first = offset < 0;
    /* Where the last read ended, or the start of a file begun again since. */
    const start = first || offset > st.size ? 0 : offset;
    const from = Math.max(start, st.size - MAX_BYTES);
    const n = st.size - from;
    offset = st.size;
    if (n <= 0) return [];
    let text = '';
    try {
      const fd = fs.openSync(file(), 'r');
      try {
        const buf = Buffer.alloc(n);
        const got = fs.readSync(fd, buf, 0, n, from);
        text = buf.subarray(0, got).toString('utf8');
      } finally { fs.closeSync(fd); }
    } catch (_) { return []; }
    let lines = text.split('\n');
    if (lines[lines.length - 1] === '') lines.pop();
    /* A read that starts past where the last one ended may start inside a line, which it leaves out. */
    if (from > start) lines = lines.slice(1);
    return first ? lines.slice(-FIRST_LINES) : lines;
  }
  return { newLines, file };
}

module.exports = { createHostLog, FIRST_LINES };
