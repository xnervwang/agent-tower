// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-long-word-marks]`, for the window
   test of which characters a call row marks on a long line it cuts short (lib/claude-long-word-marks.js). The model,
   without asking, Edits MARKS.file (first writing it as MARKS.before if it does not hold MARKS.old), adding a comment
   of 240 letters to the end of its 60-character line MARKS.old to give MARKS.new; the call's result is what Claude
   Code 2.1.347 returns for such an Edit. The model then replies MARKS.done. */
const fs = require('fs');
const path = require('path');
const { hunksOf } = require('./claude-row-context');

const OLD = 'TOTAL = sum(item.price * item.count for item in basket_list)';
const MARKS = Object.freeze({
  file: 'marks/total.py',
  old: OLD,
  new: `${OLD}  # ${'a'.repeat(240)}`,
  done: 'The total has its note.',
});
const BEFORE = `${MARKS.old}\nCOUNT = 1\n`;

async function play(ctx) {
  const file = path.join(ctx.cwd, MARKS.file);
  if (!fs.existsSync(file) || !fs.readFileSync(file, 'utf8').includes(`${MARKS.old}\n`)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, BEFORE);
  }
  const id = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id, name: 'Edit', input: { file_path: file, old_string: MARKS.old, new_string: MARKS.new, replace_all: false } }], 'tool_use');
  const was = fs.readFileSync(file, 'utf8');
  const now = was.replace(MARKS.old, MARKS.new);
  fs.writeFileSync(file, now);
  ctx.result(id, `The file ${file} has been updated successfully.`, { filePath: file, oldString: MARKS.old, newString: MARKS.new, originalFile: was,
    structuredPatch: hunksOf(was, now), userModified: false, replaceAll: false });
  ctx.answer([{ type: 'text', text: MARKS.done }], 'end_turn');
  ctx.end(MARKS.done);
}

module.exports = { play, MARKS, BEFORE, DONE: MARKS.done };
