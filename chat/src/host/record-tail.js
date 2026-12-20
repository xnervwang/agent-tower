// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The newest records of a conversation's record on disk, a Claude Code transcript or a Codex rollout, which hold one
 * JSON object per line. A window or the conversation host reads them to confirm a request from a conversation it does
 * not run (src/host/retitle.js, src/host/messages.js): the call that made the request is among the last records the
 * agent wrote, so only the end of the file is read.
 *
 * No editor API here: the conversation host loads this file too.
 */
const fs = require('fs');

const TAIL_BYTES = 2 * 1024 * 1024;

/* The records in the last TAIL_BYTES of `file`, oldest first; [] when it cannot be read. A line cut at the start of
   the tail, and any line that is not a JSON object, is left out. */
function tailRecords(file) {
  let text = '';
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size, len = Math.min(size, TAIL_BYTES);
    const b = Buffer.alloc(len);
    const n = fs.readSync(fd, b, 0, len, size - len);
    text = b.toString('utf8', 0, n);
  } catch (_) { return []; } finally { if (fd !== undefined) { try { fs.closeSync(fd); } catch (_) { /* closed */ } } }
  const out = [];
  for (const line of text.split('\n')) {
    if (line[0] !== '{') continue;
    try { const r = JSON.parse(line); if (r && typeof r === 'object') out.push(r); } catch (_) { /* a line cut at the start of the tail */ }
  }
  return out;
}

module.exports = { tailRecords, TAIL_BYTES };
