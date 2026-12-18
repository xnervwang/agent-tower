// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-call-entries]`, for the window test
 * of how a Claude Code page's rows open a call's result or its file (lib/claude-call-entries.js): the model greps a
 * folder for lines, greps it for files, globs it, edits a cell of a notebook that is not there, which fails, edits a
 * cell of a notebook in that folder, and runs a command in the background, then ends its turn. The command runs on
 * until the window step opens the gate ENTRIES.end (t7-bg-kit.js), when its task ends. The folder's files and the
 * notebook in it are written first; the results are as the program gives them, with its account of each call. The ids
 * and words are made up.
 */
const fs = require('fs');
const path = require('path');
const kit = require('./t7-bg-kit');

const ENTRIES = Object.freeze({
  folder: 'entries/books',
  files: Object.freeze({ 'sum.py': 'def total(rows):\n    return sum(rows)\n\ndef total_by(kind):\n    return 0\n', 'cli.py': 'from sum import total\n', 'notes.md': 'Totals by month.\n' }),
  notebook: 'entries/books/calc.ipynb',
  cell: 'c1',
  /* A notebook that does not exist, and the program's words when the turn edits it. */
  gone: 'entries/books/gone.ipynb',
  goneSource: 'plot(sizes)',
  goneSaid: 'Notebook file does not exist.',
  serve: Object.freeze({ command: 'python3 -m http.server 8765', description: 'Serve the books folder', run_in_background: true }),
  task: 'b4wq7n2kx',
  printed: 'Serving HTTP on 0.0.0.0 port 8765\n',
  done: 'The searches ran and the server runs in the background.',
  end: 'call-entries-end',
});

/* The results, with the program's account of each call, given the folder `at` the turn searches. */
function searches(at) {
  const lines = [`${at}/sum.py:1:def total(rows):`, `${at}/sum.py:4:def total_by(kind):`, `${at}/cli.py:1:from sum import total`];
  const files = [`${at}/cli.py`, `${at}/notes.md`, `${at}/sum.py`, `${at}/calc.ipynb`];
  return {
    lines: { input: { pattern: 'total', path: at, output_mode: 'content', '-n': true }, text: lines.join('\n'), meta: { mode: 'content', numFiles: 0, filenames: [], content: lines.join('\n'), numLines: 3 }, words: '3 lines' },
    files: { input: { pattern: 'total', path: at }, text: `Found 2 files\n${at}/sum.py\n${at}/cli.py`, meta: { mode: 'files_with_matches', numFiles: 2, filenames: [`${at}/sum.py`, `${at}/cli.py`] }, words: '2 files' },
    glob: { input: { pattern: '*', path: at }, text: files.join('\n'), meta: { filenames: files, durationMs: 4, numFiles: 4, truncated: false }, words: '4 files' },
  };
}

async function play(ctx) {
  const at = (rel) => `${ctx.cwd}/${rel}`;
  const put = (rel, text) => { fs.mkdirSync(path.dirname(at(rel)), { recursive: true }); fs.writeFileSync(at(rel), text); };
  for (const [name, text] of Object.entries(ENTRIES.files)) put(`${ENTRIES.folder}/${name}`, text);
  put(ENTRIES.notebook, JSON.stringify({ cells: [{ cell_type: 'code', id: ENTRIES.cell, metadata: {}, outputs: [], execution_count: null, source: ['x = 1'] }], metadata: {}, nbformat: 4, nbformat_minor: 5 }));
  const call = (name, input) => { const id = ctx.id('toolu'); ctx.answer([{ type: 'tool_use', id, name, input }], 'tool_use'); return id; };
  const s = searches(at(ENTRIES.folder));
  for (const k of ['lines', 'files']) ctx.result(call('Grep', s[k].input), s[k].text, s[k].meta);
  ctx.result(call('Glob', s.glob.input), s.glob.text, s.glob.meta);
  const gone = call('NotebookEdit', { notebook_path: at(ENTRIES.gone), cell_id: ENTRIES.cell, new_source: ENTRIES.goneSource });
  ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: gone, content: ENTRIES.goneSaid, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base() });
  ctx.result(call('NotebookEdit', { notebook_path: at(ENTRIES.notebook), cell_id: ENTRIES.cell, new_source: 'x = 2' }), `Updated cell ${ENTRIES.cell} with x = 2`,
    { new_source: 'x = 2', cell_id: ENTRIES.cell, cell_type: 'code', language: 'python', edit_mode: 'replace' });
  const serve = call('Bash', ENTRIES.serve);
  const file = kit.fileOf(`${ENTRIES.task}.output`);
  fs.writeFileSync(file, ENTRIES.printed);
  const task = { taskId: ENTRIES.task, toolId: serve, description: ENTRIES.serve.description };
  kit.started(ctx, task);
  kit.backgroundResult(ctx, serve, ENTRIES.task, file);
  ctx.answer([{ type: 'text', text: ENTRIES.done }], 'end_turn');
  ctx.end(ENTRIES.done);
  kit.endAt(ctx, ENTRIES.end, { ...task, file });
}

module.exports = { play, ENTRIES, searches };
