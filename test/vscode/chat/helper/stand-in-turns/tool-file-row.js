// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:tool-file-row] <path>`, for the window test's
   file rows (lib/tool-file-row.js). The model reads, each call's result after it:
   - DEEP.file, in a folder longer than a narrow row is wide;
   - LONG.file, whose own name is longer than such a row;
   - ODD.file, in a folder that starts with a dot and ends with a bracket;
   - the file at the absolute path after the tag, outside the folder the program runs in;
   then edits DEEP.file, replacing DEEP.old with DEEP.new, and ends the turn. The step writes the files first. */
const fs = require('fs');
const path = require('path');

const DEEP = Object.freeze({
  file: 'docs/archive-of-monthly-expense-reports/fiscal-year-twenty-twenty-six/quarter-four-december-statements/category-groceries-and-household/final/notes.toml',
  before: 'title = "notes"\n',
  old: '"notes"',
  new: '"notes2"',
});
const LONG = Object.freeze({ file: 'docs/summary-of-every-household-expense-recorded-during-the-whole-fiscal-year-twenty-twenty-six.toml', before: 'total = 1\n' });
const ODD = Object.freeze({ file: '.drafts/notes (old)/todo.md', before: '- buy milk\n' });
const OUTSIDE = Object.freeze({
  folder: 'outside-of-the-workspace/archive-of-monthly-expense-reports/quarter-four-december-statements/category-groceries-and-household/final',
  name: 'notes.toml',
  before: 'title = "outside"\n',
});
const OPENING = 'I will read the four files and then edit the first.';
const DONE = 'Read the four files and changed the first.';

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
  const at = (rel) => path.join(ctx.cwd, rel);
  const outside = String(words || '').trim();
  ctx.answer([{ type: 'text', text: OPENING }], 'tool_use');
  read(ctx, at(DEEP.file));
  read(ctx, at(LONG.file));
  read(ctx, at(ODD.file));
  if (outside) read(ctx, outside);
  const id = ctx.id('toolu');
  const file = at(DEEP.file);
  const input = { file_path: file, old_string: DEEP.old, new_string: DEEP.new, replace_all: false };
  ctx.answer([{ type: 'tool_use', id, name: 'Edit', input }], 'tool_use');
  const before = fs.readFileSync(file, 'utf8');
  const after = before.replace(DEEP.old, DEEP.new);
  fs.writeFileSync(file, after);
  const structuredPatch = [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: [`-${before.trimEnd()}`, `+${after.trimEnd()}`] }];
  ctx.result(id, `The file ${file} has been updated successfully.`,
    { filePath: file, oldString: DEEP.old, newString: DEEP.new, originalFile: before, structuredPatch, userModified: false, replaceAll: false });
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, DEEP, LONG, ODD, OUTSIDE, OPENING, DONE };
