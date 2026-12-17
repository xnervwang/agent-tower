// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-long-lines]`, for the window test of
   how a call row draws a long line of its change (lib/claude-long-lines.js). The model, without asking:
   - Edits LONG.edit, which the test puts there as LONG.before, replacing its first line, LONG.old (126 characters),
     with LONG.new (125), the line under it LONG.note (an unchanged line longer than the row);
   - Writes LONG.write, a file that is not there yet, with TEXT: a short line, then LONG.indented, indented 4 spaces
     and 154 characters long.
   Each result is the program's account of the call as Claude Code 2.1.347 gives it (an Edit's structuredPatch in
   hunks, a new file's Write of type 'create' with no hunks). The model then replies LONG.done. */
const fs = require('fs');
const path = require('path');
const { hunksOf } = require('./claude-row-context');

const LONG = Object.freeze({
  edit: 'longline/long_line.py',
  old: 'SUMMARY = "monthly grocery and household expense summary for the december statements of twenty twenty six, with every receipt"',
  new: 'SUMMARY = "weekly grocery and household expense summary for the december statements of twenty twenty six, with every receipt"',
  note: `# ${'the totals below are rounded to the nearest cent and checked against the bank export '.repeat(2).trim()}`,
  write: 'longline/report.py',
  indented: `    return "${'monthly totals by category and by shop, '.repeat(3).trim()} in the house currency"`,
  done: 'The summary is renamed and the report is written.',
});
const BEFORE = `${LONG.old}\n${LONG.note}\nCOUNT = 1\n`;
const TEXT = `def report():\n${LONG.indented}\n`;

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  const edit = ctx.id('toolu');
  const file = at(LONG.edit);
  ctx.answer([{ type: 'tool_use', id: edit, name: 'Edit', input: { file_path: file, old_string: LONG.old, new_string: LONG.new, replace_all: false } }], 'tool_use');
  const was = fs.readFileSync(file, 'utf8');
  const now = was.replace(LONG.old, LONG.new);
  fs.writeFileSync(file, now);
  ctx.result(edit, `The file ${file} has been updated successfully.`, { filePath: file, oldString: LONG.old, newString: LONG.new, originalFile: was,
    structuredPatch: hunksOf(was, now), userModified: false, replaceAll: false });

  const write = ctx.id('toolu');
  const target = at(LONG.write);
  ctx.answer([{ type: 'tool_use', id: write, name: 'Write', input: { file_path: target, content: TEXT } }], 'tool_use');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, TEXT);
  ctx.result(write, `File created successfully at: ${target}`, { type: 'create', filePath: target, content: TEXT, structuredPatch: [], originalFile: null });

  ctx.answer([{ type: 'text', text: LONG.done }], 'end_turn');
  ctx.end(LONG.done);
}

module.exports = { play, LONG, BEFORE, TEXT, DONE: LONG.done };
