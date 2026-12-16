// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-file-row-long-path] <path>`, for the
   window test of the rows of files whose paths are longer than 200 characters (lib/claude-file-row-long-path.js). The
   model reads INSIDE.file, in the workspace, whose path from the workspace alone is longer than that; then the file at
   the absolute path after the tag, outside the folder the program runs in; then edits INSIDE.file, replacing
   INSIDE.old with INSIDE.new, and ends the turn. Each path is joined with the system's own separator. The step writes
   the files first. */
const fs = require('fs');
const path = require('path');

const INSIDE = Object.freeze({
  file: 'ledger/archive-of-monthly-expense-reports-for-the-household/fiscal-year-twenty-twenty-six-second-half/quarter-four-october-november-december-statements/category-groceries-and-household-supplies/final-reviewed/notes.toml',
  before: 'title = "notes"\n',
  old: '"notes"',
  new: '"notes2"',
});
const OUTSIDE = Object.freeze({
  folder: 'outside-of-the-workspace-for-long-paths/archive-of-monthly-expense-reports-for-the-household/fiscal-year-twenty-twenty-six-second-half/quarter-four-october-november-december-statements/category-groceries-and-household-supplies/final-reviewed',
  name: 'notes.toml',
  before: 'title = "outside"\n',
});
const OPENING = 'I will read the two files and then edit the first.';
const DONE = 'Read the two files with long paths and changed the first.';

/* A Read of `file` and its result, as Claude Code 2.1.346 sends them. */
function read(ctx, file) {
  const id = ctx.id('toolu');
  const content = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  ctx.answer([{ type: 'tool_use', id, name: 'Read', input: { file_path: file } }], 'tool_use');
  const lines = content.split('\n').filter((l, i, all) => i < all.length - 1 || l);
  ctx.result(id, lines.map((l, i) => `${String(i + 1).padStart(6)}\t${l}`).join('\n'),
    { type: 'text', file: { filePath: file, content, numLines: lines.length, startLine: 1, totalLines: lines.length } });
}

async function play(ctx, words) {
  const inside = path.join(ctx.cwd, ...INSIDE.file.split('/'));
  const outside = String(words || '').trim();
  ctx.answer([{ type: 'text', text: OPENING }], 'tool_use');
  read(ctx, inside);
  if (outside) read(ctx, outside);
  const id = ctx.id('toolu');
  const input = { file_path: inside, old_string: INSIDE.old, new_string: INSIDE.new, replace_all: false };
  ctx.answer([{ type: 'tool_use', id, name: 'Edit', input }], 'tool_use');
  const before = fs.readFileSync(inside, 'utf8');
  const after = before.replace(INSIDE.old, INSIDE.new);
  fs.writeFileSync(inside, after);
  const structuredPatch = [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: [`-${before.trimEnd()}`, `+${after.trimEnd()}`] }];
  ctx.result(id, `The file ${inside} has been updated successfully.`,
    { filePath: inside, oldString: INSIDE.old, newString: INSIDE.new, originalFile: before, structuredPatch, userModified: false, replaceAll: false });
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, INSIDE, OUTSIDE, OPENING, DONE };
