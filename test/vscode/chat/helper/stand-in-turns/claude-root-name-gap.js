// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-root-name-gap]`, for the window test of
   the room between a call's name and the file's name on a row that draws no folder (lib/claude-root-name-gap.js). The
   model reads FILES.top, a file at the top of the workspace folder, then FILES.deep, in a folder of it; edits FILES.top;
   writes FILES.created, a new file at the top; edits a cell of FILES.notebook, a notebook at the top; and ends the turn.
   The step writes FILES.top, FILES.deep and FILES.notebook first. */
const fs = require('fs');
const path = require('path');

const FILES = Object.freeze({
  top: 'notes.md', topBefore: '# Notes\n', old: '# Notes', new: '# Notes\n\nThe first line.',
  deep: 'ledger/books.py', deepContent: 'import json\n',
  created: 'agenda.md', createdContent: 'monday\n',
  notebook: 'sheet.ipynb', cell: 'c1',
});
const NOTEBOOK = `${JSON.stringify({ cells: [{ cell_type: 'code', execution_count: null, id: FILES.cell, metadata: {}, outputs: [], source: ['print(1)'] }],
  metadata: { language_info: { name: 'python' } }, nbformat: 4, nbformat_minor: 5 })}\n`;
const OPENING = 'I will look at the files and change them.';
const DONE = 'Looked at the files and changed them.';

const numbered = (content) => content.split('\n').filter((l, i, all) => i < all.length - 1 || l).map((l, i) => `${String(i + 1).padStart(6)}\t${l}`).join('\n');

async function play(ctx) {
  ctx.answer([{ type: 'text', text: OPENING }], 'tool_use');
  for (const rel of [FILES.top, FILES.deep]) {
    const file = path.join(ctx.cwd, rel);
    const id = ctx.id('toolu');
    const content = fs.readFileSync(file, 'utf8');
    ctx.answer([{ type: 'tool_use', id, name: 'Read', input: { file_path: file } }], 'tool_use');
    const lines = content.split('\n').filter((l, i, all) => i < all.length - 1 || l);
    ctx.result(id, numbered(content), { type: 'text', file: { filePath: file, content, numLines: lines.length, startLine: 1, totalLines: lines.length } });
  }

  const top = path.join(ctx.cwd, FILES.top);
  const editId = ctx.id('toolu');
  const before = fs.readFileSync(top, 'utf8');
  ctx.answer([{ type: 'tool_use', id: editId, name: 'Edit', input: { file_path: top, old_string: FILES.old, new_string: FILES.new, replace_all: false } }], 'tool_use');
  fs.writeFileSync(top, before.replace(FILES.old, FILES.new));
  const structuredPatch = [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 3, lines: [' # Notes', '+', '+The first line.'] }];
  ctx.result(editId, `The file ${top} has been updated successfully.`,
    { filePath: top, oldString: FILES.old, newString: FILES.new, originalFile: before, structuredPatch, userModified: false, replaceAll: false });

  const created = path.join(ctx.cwd, FILES.created);
  const writeId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: writeId, name: 'Write', input: { file_path: created, content: FILES.createdContent } }], 'tool_use');
  fs.writeFileSync(created, FILES.createdContent);
  ctx.result(writeId, `File created successfully at: ${created}`, { type: 'create', filePath: created, content: FILES.createdContent, structuredPatch: [], originalFile: null });

  const notebook = path.join(ctx.cwd, FILES.notebook);
  const cellId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: cellId, name: 'NotebookEdit', input: { notebook_path: notebook, cell_id: FILES.cell, new_source: 'print(2)', edit_mode: 'replace' } }], 'tool_use');
  ctx.result(cellId, `Updated cell ${FILES.cell} with print(2)`);

  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, FILES, NOTEBOOK, OPENING, DONE };
