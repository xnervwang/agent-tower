// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-search-row]`, for the window test of a
   Claude Code page's search rows (lib/claude-search-row.js). The model reads SEARCH.read, then makes each call of
   SEARCH.calls, Grep and Glob with a folder in the program's folder and without one, each call's result after it, and
   ends the turn with SEARCH.done. The step writes SEARCH.read first. */
const fs = require('fs');
const path = require('path');

const SEARCH = Object.freeze({
  opening: 'I will read the report, then look for the totals, the imports, the tests and the project file.',
  read: Object.freeze({ file: 'expenses/report.py', text: 'def total(rows):\n    return sum(rows)\n' }),
  /* Each call: its tool, its pattern, the folder it searches under the program's folder ('' for none), the words its
     row shows (the pattern, two spaces, "in" and the folder) and the files it finds. */
  calls: Object.freeze([
    Object.freeze({ tool: 'Grep', pattern: 'def total', folder: 'expenses', words: 'def total  in expenses', found: ['expenses/report.py'] }),
    Object.freeze({ tool: 'Grep', pattern: 'import json', folder: '', words: 'import json', found: ['expenses/store.py'] }),
    Object.freeze({ tool: 'Glob', pattern: '**/*.py', folder: 'tests', words: '**/*.py  in tests', found: ['tests/test_report.py', 'tests/test_store.py'] }),
    Object.freeze({ tool: 'Glob', pattern: '*.toml', folder: '', words: '*.toml', found: ['pyproject.toml'] }),
  ]),
  done: 'The totals are in the report and the tests cover it.',
});

function play(ctx) {
  const file = path.join(ctx.cwd, SEARCH.read.file);
  const read = ctx.id('toolu');
  ctx.answer([{ type: 'text', text: SEARCH.opening }, { type: 'tool_use', id: read, name: 'Read', input: { file_path: file } }], 'tool_use');
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split('\n').filter((l, i, all) => i < all.length - 1 || l);
  ctx.result(read, lines.map((l, i) => `${String(i + 1).padStart(6)}\t${l}`).join('\n'),
    { type: 'text', file: { filePath: file, content, numLines: lines.length, startLine: 1, totalLines: lines.length } });
  for (const c of SEARCH.calls) {
    const id = ctx.id('toolu');
    const input = { pattern: c.pattern, ...(c.folder ? { path: path.join(ctx.cwd, c.folder) } : {}) };
    ctx.answer([{ type: 'tool_use', id, name: c.tool, input }], 'tool_use');
    const names = c.found.map((f) => path.join(ctx.cwd, f));
    if (c.tool === 'Grep') {
      ctx.result(id, `Found ${names.length} file${names.length === 1 ? '' : 's'}\n${names.join('\n')}`, { mode: 'files_with_matches', filenames: names, numFiles: names.length });
    } else ctx.result(id, names.join('\n'), { filenames: names, numFiles: names.length, durationMs: 3, truncated: false });
  }
  ctx.answer([{ type: 'text', text: SEARCH.done }], 'end_turn');
  ctx.end(SEARCH.done);
}

module.exports = { play, SEARCH };
