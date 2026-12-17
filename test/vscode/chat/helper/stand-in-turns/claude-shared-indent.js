// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-shared-indent]`, for the window test of
   how a call row draws the indent its lines share (lib/claude-shared-indent.js). The model, without asking:
   - Edits INDENT.edit, which the test puts there as BEFORE, replacing INDENT.old, indented 16 spaces, with INDENT.new,
     which holds a word of 24 characters; the lines around it are indented 16 spaces too;
   - Writes INDENT.write, a file that is not there yet, with SNIPPET: a line indented 4 spaces and one indented 8 that
     holds a word of 40 characters;
   - Writes INDENT.deep, with DEEP: a line indented 2 spaces and one indented 14 that holds a word of 35.
   Each result is the program's account of the call as Claude Code 2.1.347 gives it (an Edit's structuredPatch in
   hunks, a new file's Write of type 'create' with no hunks). The model then replies INDENT.done. */
const fs = require('fs');
const path = require('path');
const { hunksOf } = require('./claude-row-context');

const sp = (n) => ' '.repeat(n);
const INDENT = Object.freeze({
  edit: 'indent/ledger.py',
  old: `${sp(16)}amount = price * count`,
  new: `${sp(16)}amount = item.unit_price_in_cents * item.count_in_the_basket / 100`,
  write: 'indent/snippet.py',
  first: `${sp(4)}def total(self):`,
  second: `${sp(8)}return self.sums["grocery_and_household_items"] + self.sums["garden_and_patio"] + self.sums["other"]`,
  deep: 'indent/deep.txt',
  start: `${sp(2)}start = 1`,
  far: `${sp(14)}the_quite_long_identifier_name_here = start + 2 + 3 + 4 + 5 + 6 + 7 + 8`,
  done: 'The amount is in cents now and the two files are written.',
});
const BEFORE = [
  'class Ledger:',
  `${sp(4)}def total(self, items):`,
  `${sp(8)}for item in items:`,
  `${sp(12)}if item.kind == "grocery":`,
  `${sp(16)}price = item.price`,
  `${sp(16)}count = item.count`,
  INDENT.old,
  `${sp(16)}self.sums["grocery"] += amount`,
  `${sp(16)}self.seen += 1`,
  `${sp(12)}elif item.kind == "household":`,
  `${sp(16)}self.sums["household"] += item.price`,
  `${sp(8)}return self.sums`,
  '',
].join('\n');
const SNIPPET = `${INDENT.first}\n${INDENT.second}\n`;
const DEEP = `${INDENT.start}\n${INDENT.far}\n`;

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  const edit = ctx.id('toolu');
  const file = at(INDENT.edit);
  ctx.answer([{ type: 'tool_use', id: edit, name: 'Edit', input: { file_path: file, old_string: INDENT.old, new_string: INDENT.new, replace_all: false } }], 'tool_use');
  const was = fs.readFileSync(file, 'utf8');
  const now = was.replace(INDENT.old, INDENT.new);
  fs.writeFileSync(file, now);
  ctx.result(edit, `The file ${file} has been updated successfully.`, { filePath: file, oldString: INDENT.old, newString: INDENT.new, originalFile: was,
    structuredPatch: hunksOf(was, now), userModified: false, replaceAll: false });

  for (const [rel, text] of [[INDENT.write, SNIPPET], [INDENT.deep, DEEP]]) {
    const write = ctx.id('toolu');
    const target = at(rel);
    ctx.answer([{ type: 'tool_use', id: write, name: 'Write', input: { file_path: target, content: text } }], 'tool_use');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
    ctx.result(write, `File created successfully at: ${target}`, { type: 'create', filePath: target, content: text, structuredPatch: [], originalFile: null });
  }

  ctx.answer([{ type: 'text', text: INDENT.done }], 'end_turn');
  ctx.end(INDENT.done);
}

module.exports = { play, INDENT, BEFORE, SNIPPET, DEEP, DONE: INDENT.done };
