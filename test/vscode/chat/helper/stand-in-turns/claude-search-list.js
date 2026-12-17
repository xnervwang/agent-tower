// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-search-list]`, for the window test of
 * the list of files a Claude Code Grep or Glob found, which its count folds under its row (lib/claude-search-list.js):
 * the model globs a folder for three files and for nine, greps it for a list of two files and for lines, then ends its
 * turn. Each file is written first; the results are as the program gives them, its paths relative to the folder it
 * works in, which its account of each call names (cwd). The words are made up.
 */
const fs = require('fs');
const path = require('path');

const LIST = Object.freeze({
  three: Object.freeze(['shelf/tests/test_a.py', 'shelf/tests/test_b.py', 'shelf/README.md']),
  nine: Object.freeze(Array.from({ length: 9 }, (_, i) => `shelf/books/vol${i + 1}.py`)),
  grep: Object.freeze(['shelf/books/vol1.py', 'shelf/books/vol2.py']),
  lines: Object.freeze(['shelf/books/vol1.py:1:def total(rows):', 'shelf/books/vol2.py:1:def total(rows):', 'shelf/books/vol3.py:1:def total(rows):']),
  done: 'The tests and the books are listed.',
});

async function play(ctx) {
  for (const rel of new Set([...LIST.three, ...LIST.nine])) {
    const file = path.join(ctx.cwd, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'def total(rows):\n    return sum(rows)\n');
  }
  const call = (name, input) => { const id = ctx.id('toolu'); ctx.answer([{ type: 'tool_use', id, name, input }], 'tool_use'); return id; };
  const glob = (files) => ({ filenames: files, durationMs: 4, numFiles: files.length, truncated: false, cwd: ctx.cwd });
  ctx.result(call('Glob', { pattern: 'shelf/tests/*' }), LIST.three.join('\n'), glob(LIST.three));
  ctx.result(call('Glob', { pattern: 'shelf/books/*.py' }), LIST.nine.join('\n'), glob(LIST.nine));
  ctx.result(call('Grep', { pattern: 'def total' }), `Found ${LIST.grep.length} files\n${LIST.grep.join('\n')}`,
    { mode: 'files_with_matches', filenames: LIST.grep, numFiles: LIST.grep.length, totalFiles: LIST.grep.length, cwd: ctx.cwd });
  ctx.result(call('Grep', { pattern: 'def total', output_mode: 'content', '-n': true }), LIST.lines.join('\n'),
    { mode: 'content', numFiles: 0, filenames: [], content: LIST.lines.join('\n'), numLines: LIST.lines.length, cwd: ctx.cwd });
  ctx.answer([{ type: 'text', text: LIST.done }], 'end_turn');
  ctx.end(LIST.done);
}

module.exports = { play, LIST };
