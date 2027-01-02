// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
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

/* A line of the host's log as the chat pages' log shows it. That log puts its own time before each line, the moment
   Show Logs took them in, the same for all; so the host's own time, UTC in the file (src/agent-host/main.js logTo),
   goes after its process as this machine's clock gives it, and the file's stamp goes. A line without that start, as
   the rest of a long entry, is kept as it is. Each is indented under the line that says whose log it is. */
const STAMPED = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z) \[(\d+)\] ([\s\S]*)$/;
const pad = (n, k = 2) => String(n).padStart(k, '0');
function shownLine(line) {
  const l = String(line);
  const m = STAMPED.exec(l);
  const d = m ? new Date(m[1]) : null;
  if (!m || !Number.isFinite(d.getTime())) return `  ${l}`;
  return `  host ${m[2]} at ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}: ${m[3]}`;
}

module.exports = { createHostLog, FIRST_LINES, shownLine };
