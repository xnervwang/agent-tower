// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-read-lines]`, for the window test of the
   lines a Read reads on its row (lib/claude-read-lines.js). The model reads FILES.ledger, a file of LEDGER_LINES lines
   in a folder of the workspace, once for each of READS, each with its input and the lines of the file the program
   gives for it, numbered as the program numbers them; then FILES.big, which the program cuts short (its account says
   file.truncatedByTokenCap) after BIG_SHOWN of its lines; and ends the turn. The step writes both files first. */
const fs = require('fs');
const path = require('path');

const FILES = Object.freeze({ ledger: 'ledger/accounts.txt', big: 'ledger/journal.txt' });
const LEDGER_LINES = 30;
const BIG_LINES = 400;
const BIG_SHOWN = 40;
/* Each Read of FILES.ledger: its input past the file's path, the lines it gives [first, last], and what its row says
   after the file's name (`range`) and at its right (`end`). */
const READS = Object.freeze([
  Object.freeze({ input: { limit: 5 }, lines: [1, 5], range: '', end: 'lines 1-5' }),
  Object.freeze({ input: { offset: 10, limit: 4 }, lines: [10, 13], range: ' (lines 10-13)', end: '' }),
  Object.freeze({ input: { offset: 25 }, lines: [25, 30], range: ' (from line 25)', end: '' }),
  Object.freeze({ input: {}, lines: [1, 30], range: '', end: '' }),
  Object.freeze({ input: { offset: 0, limit: 3 }, lines: [1, 3], range: ' (lines 1-3)', end: '' }),
  Object.freeze({ input: { limit: 100 }, lines: [1, 30], range: '', end: '' }),
  Object.freeze({ input: { limit: 1 }, lines: [1, 1], range: '', end: 'line 1' }),
]);
const BIG = Object.freeze({ range: '', end: `lines 1-${BIG_SHOWN}` });
const OPENING = 'I will read the ledger in parts.';
const DONE = 'Read the ledger in parts.';

const lineOf = (n) => `entry ${n}: paid ${n * 3} coins`;
const textOf = (count) => `${Array.from({ length: count }, (_, i) => lineOf(i + 1)).join('\n')}\n`;
/* Lines `from` to `to` of a file as the program gives them to the model: each after its number and a tab. */
const numbered = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `${from + i}\t${lineOf(from + i)}`).join('\n');

async function play(ctx) {
  ctx.answer([{ type: 'text', text: OPENING }], 'tool_use');
  const ledger = path.join(ctx.cwd, FILES.ledger);
  const content = fs.readFileSync(ledger, 'utf8');
  for (const r of READS) {
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name: 'Read', input: { file_path: ledger, ...r.input } }], 'tool_use');
    const [from, to] = r.lines;
    ctx.result(id, numbered(from, to), { type: 'text', file: { filePath: ledger, content, numLines: to - from + 1, startLine: from, totalLines: LEDGER_LINES + 1 } });
  }
  const big = path.join(ctx.cwd, FILES.big);
  const id = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id, name: 'Read', input: { file_path: big } }], 'tool_use');
  ctx.result(id, numbered(1, BIG_SHOWN), { type: 'text', file: { filePath: big, content: textOf(BIG_SHOWN), numLines: BIG_SHOWN, startLine: 1, totalLines: BIG_LINES + 1, truncatedByTokenCap: true } });
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, FILES, READS, BIG, LEDGER_LINES, BIG_LINES, textOf, DONE };
