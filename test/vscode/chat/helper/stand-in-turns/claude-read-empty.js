// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-read-empty]`, for the window test of
   "Empty file" at the right of a Read's row (lib/claude-read-empty.js). The model reads the files of FILES under the
   workspace's notes folder once for each of READS, each with its input, the result the program gives for it and its
   account of the call, as the program gives them for an empty file and for files of nothing but newlines or spaces;
   two of them are results the panel also reads as an empty file's that the program gave for one before: its note for
   an offset past the end of a file of no lines, and a note of one line where its account says the file has none. Then
   it ends the turn. The step writes the files first. */
const path = require('path');

const FOLDER = 'notes';
const FILES = Object.freeze({ 'empty.txt': '', 'newline.txt': '\n', 'blank3.txt': '\n\n\n', 'space.txt': '   ', 'short.txt': 'alpha\nbeta\ngamma\n' });
const EMPTY_NOTE = '<system-reminder>Warning: the file exists but the contents are empty.</system-reminder>';
const past = (offset, lines) => `<system-reminder>Warning: the file exists but is shorter than the provided offset (${offset}). The file has ${lines} lines.</system-reminder>`;
/* The account of a Read of `file`: its text as the program keeps it, the lines it gave, from which, of how many. */
const account = (file, content, numLines, startLine, totalLines) => ({ type: 'text', file: { filePath: file, content, numLines, startLine, totalLines } });
/* Each Read: its file, its input past the file's path, the result and the account, and what its row says after the
   file's name (`range`) and at its right (`end`). */
const READS = Object.freeze([
  Object.freeze({ file: 'empty.txt', input: {}, text: EMPTY_NOTE, account: ['', 1, 1, 1], range: '', end: 'Empty file' }),
  Object.freeze({ file: 'empty.txt', input: { limit: 5 }, text: EMPTY_NOTE, account: ['', 1, 1, 1], range: '', end: 'Empty file' }),
  Object.freeze({ file: 'empty.txt', input: { offset: 5 }, text: past(5, 1), account: ['', 0, 5, 1], range: ' (from line 5)', end: '' }),
  Object.freeze({ file: 'empty.txt', input: { offset: 5, limit: 3 }, text: past(5, 1), account: ['', 0, 5, 1], range: ' (lines 5-7)', end: '' }),
  Object.freeze({ file: 'empty.txt', input: { offset: 3 }, text: past(3, 0), account: ['', 0, 3, 0], range: ' (from line 3)', end: 'Empty file' }),
  Object.freeze({ file: 'empty.txt', input: {}, text: '<system-reminder>This file has nothing in it.</system-reminder>', account: ['', 0, 1, 0], range: '', end: 'Empty file' }),
  Object.freeze({ file: 'newline.txt', input: {}, text: '1\t\n2\t', account: ['\n', 2, 1, 2], range: '', end: '' }),
  Object.freeze({ file: 'blank3.txt', input: {}, text: '1\t\n2\t\n3\t\n4\t', account: ['\n\n\n', 4, 1, 4], range: '', end: '' }),
  Object.freeze({ file: 'space.txt', input: {}, text: '1\t   ', account: ['   ', 1, 1, 1], range: '', end: '' }),
  Object.freeze({ file: 'short.txt', input: { offset: 10 }, text: past(10, 4), account: ['', 0, 10, 4], range: ' (from line 10)', end: '' }),
  Object.freeze({ file: 'short.txt', input: { limit: 2 }, text: '1\talpha\n2\tbeta', account: ['alpha\nbeta\ngamma\n', 2, 1, 4], range: '', end: 'lines 1-2' }),
]);
const OPENING = 'I will read the notes.';
const DONE = 'Read the notes.';

async function play(ctx) {
  ctx.answer([{ type: 'text', text: OPENING }], 'tool_use');
  for (const r of READS) {
    const file = path.join(ctx.cwd, FOLDER, r.file);
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name: 'Read', input: { file_path: file, ...r.input } }], 'tool_use');
    ctx.result(id, r.text, account(file, ...r.account));
  }
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, FOLDER, FILES, READS, DONE };
