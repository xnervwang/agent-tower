// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-removed-fold]`, for the window test of
   how a call row folds a change's removed lines (lib/claude-removed-fold.js). The model, without asking, Edits
   FOLD.file, which the test puts there as BEFORE, its 14 lines, replacing all of them with AFTER, each line's call
   renamed. The result is the program's account of the call as Claude Code 2.1.347 gives it (an Edit's structuredPatch
   in hunks). The model then replies FOLD.done. */
const fs = require('fs');
const path = require('path');
const { hunksOf } = require('./claude-row-context');

const LINES = 14;
const FOLD = Object.freeze({
  file: 'removedfold/fold14.py',
  done: 'Every compute call in fold14.py is now evaluate.',
});
const lineOf = (name) => (_, i) => `value_${i + 1} = ${name}(${i + 1})`;
const BEFORE = `${Array.from({ length: LINES }, lineOf('compute')).join('\n')}\n`;
const AFTER = `${Array.from({ length: LINES }, lineOf('evaluate')).join('\n')}\n`;

async function play(ctx) {
  const file = path.join(ctx.cwd, FOLD.file);
  const edit = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: edit, name: 'Edit', input: { file_path: file, old_string: BEFORE, new_string: AFTER, replace_all: false } }], 'tool_use');
  const was = fs.readFileSync(file, 'utf8');
  const now = was.replace(BEFORE, AFTER);
  fs.writeFileSync(file, now);
  ctx.result(edit, `The file ${file} has been updated successfully.`, { filePath: file, oldString: BEFORE, newString: AFTER, originalFile: was,
    structuredPatch: hunksOf(was, now), userModified: false, replaceAll: false });
  ctx.answer([{ type: 'text', text: FOLD.done }], 'end_turn');
  ctx.end(FOLD.done);
}

module.exports = { play, FOLD, LINES, BEFORE, AFTER, DONE: FOLD.done };
