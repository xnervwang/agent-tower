// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-read-row]`, for the window test of a
   Read's row that opens nothing (lib/claude-read-row.js). The model reads the files under the workspace's FOLDER once
   for each of READS, none of them asking first: part of a file, the whole of it, an empty file, a file that is not
   there, a range from an offset, a file the program cannot open and the folder itself. Each gets the result the program
   gives for it, a failed one the program's error with its tool_result_meta entry naming the reason (file_refusal) where
   the program gives one, as Claude Code 2.1.347 run with stream-json sends them. Then it ends the turn. The step writes
   the files first. */
const path = require('path');

const FOLDER = 'notes';
const SAMPLE = 'sample.txt';
const SAMPLE_LINES = 40;
const EMPTY = 'empty.txt';
const MISSING = 'missing.txt';
const LOCKED = 'locked.txt';
const lineOf = (n) => `Line ${n} of the sample file, with some words to read.`;
const textOf = (count) => `${Array.from({ length: count }, (_, i) => lineOf(i + 1)).join('\n')}\n`;
/* Lines `from` to `to` of SAMPLE as the program gives them to the model: each after its number and a tab. */
const numbered = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `${from + i}\t${lineOf(from + i)}`).join('\n');
const account = (file, content, numLines, startLine, totalLines) => ({ type: 'text', file: { filePath: file, content, numLines, startLine, totalLines } });

/* Each Read: its file under FOLDER ('' for the folder), its input past the file's path, and either the lines it gives
   [first, last] or the program's error and its reason; `end` what its row says at its right, `sentence` the line a
   failed one has under it ('' for its words alone in their box), `shows` words of its error that its box shows whatever
   the folder's path. */
const READS = Object.freeze([
  Object.freeze({ file: SAMPLE, input: { limit: 5 }, lines: [1, 5], end: 'lines 1-5' }),
  Object.freeze({ file: SAMPLE, input: {}, lines: [1, SAMPLE_LINES], end: '' }),
  Object.freeze({ file: EMPTY, input: {}, empty: true, end: 'Empty file' }),
  Object.freeze({ file: MISSING, input: {}, error: (cwd) => `File does not exist. Note: your current working directory is ${cwd}.`, refusal: { reason: 'file_not_found' }, end: '', sentence: 'The file doesn’t exist.', shows: 'File does not exist.' }),
  Object.freeze({ file: SAMPLE, input: { offset: 10, limit: 4 }, lines: [10, 13], end: '' }),
  Object.freeze({ file: LOCKED, input: {}, error: (cwd) => `EACCES: permission denied, open '${path.join(cwd, FOLDER, LOCKED)}'`, refusal: null, end: '', sentence: '', shows: `EACCES: permission denied, open '` }),
  Object.freeze({ file: '', input: {}, error: (cwd) => `EISDIR: illegal operation on a directory, read '${path.join(cwd, FOLDER)}'`, refusal: { reason: 'is_folder' }, end: '', sentence: 'This is a folder, not a file.', shows: 'EISDIR: illegal operation on a directory' }),
]);
const OPENING = 'I will read the notes one way after another.';
const DONE = 'Read the notes every way.';

async function play(ctx) {
  ctx.answer([{ type: 'text', text: OPENING }], 'tool_use');
  for (const r of READS) {
    const file = r.file ? path.join(ctx.cwd, FOLDER, r.file) : path.join(ctx.cwd, FOLDER);
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name: 'Read', input: { file_path: file, ...r.input } }], 'tool_use');
    if (r.error) {
      const words = r.error(ctx.cwd);
      ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: `<tool_use_error>${words}</tool_use_error>`, is_error: true }] },
        parent_tool_use_id: null, ...ctx.base(), tool_use_result: `Error: ${words}`, ...(r.refusal ? { tool_result_meta: [{ id, file_refusal: r.refusal }] } : {}) });
    } else if (r.empty) {
      ctx.result(id, '<system-reminder>Warning: the file exists but the contents are empty.</system-reminder>', account(file, '', 1, 1, 1));
    } else {
      const [from, to] = r.lines;
      ctx.result(id, numbered(from, to), account(file, textOf(SAMPLE_LINES), to - from + 1, from, SAMPLE_LINES + 1));
    }
  }
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, FOLDER, SAMPLE, SAMPLE_LINES, EMPTY, READS, textOf, DONE };
