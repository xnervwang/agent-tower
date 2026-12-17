// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-read-offset-zero]`, for the window test
   of where a Read's file name puts the cursor in an editor already open on its file (lib/claude-open-read-lines.js):
   the model reads FILES.ledger of claude-read-lines.js, which that step writes, once for each of READS, each with the
   lines of the file the program gives for it, and ends the turn. */
const fs = require('fs');
const path = require('path');
const { FILES, LEDGER_LINES } = require('./claude-read-lines');

/* Each Read: its input past the file's path and the lines it gives [first, last]. */
const READS = Object.freeze([
  Object.freeze({ input: { offset: 10, limit: 4 }, lines: [10, 13] }),
  Object.freeze({ input: {}, lines: [1, LEDGER_LINES] }),
  Object.freeze({ input: { offset: 0 }, lines: [1, LEDGER_LINES] }),
]);
const DONE = 'Read the ledger again.';

const lineOf = (n) => `entry ${n}: paid ${n * 3} coins`;
const numbered = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `${from + i}\t${lineOf(from + i)}`).join('\n');

async function play(ctx) {
  const ledger = path.join(ctx.cwd, FILES.ledger);
  const content = fs.readFileSync(ledger, 'utf8');
  for (const r of READS) {
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name: 'Read', input: { file_path: ledger, ...r.input } }], 'tool_use');
    const [from, to] = r.lines;
    ctx.result(id, numbered(from, to), { type: 'text', file: { filePath: ledger, content, numLines: to - from + 1, startLine: from, totalLines: LEDGER_LINES + 1 } });
  }
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, READS, DONE };
