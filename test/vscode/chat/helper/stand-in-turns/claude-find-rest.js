// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-find-rest]`, for the window test of
   Find in session over the lines a call's row leaves out of its change (lib/claude-find-rest.js). The model, without
   asking:
   - Writes FIND.list, a file that is not there yet, with LIST, 24 lines, line N "item" and 7 times N;
   - Writes FIND.long, another, with LONG, 40 lines, line N "row" and N;
   - Edits FIND.fold, which the test puts there as BEFORE, its 14 lines, replacing all of them with AFTER, each line's
     call renamed.
   Each result is the program's account of the call as Claude Code 2.1.347 gives it (a new file's Write of type 'create'
   with no hunks, an Edit's structuredPatch in hunks). The model then replies FIND.done. */
const fs = require('fs');
const path = require('path');
const { hunksOf } = require('./claude-row-context');

const FIND = Object.freeze({
  list: 'findrest/list.txt',
  long: 'findrest/long.txt',
  fold: 'findrest/fold14.py',
  done: 'The two lists are written and every call in fold14.py is renamed.',
});
const LIST = `${Array.from({ length: 24 }, (_, i) => `item ${7 * (i + 1)}`).join('\n')}\n`;
const LONG = `${Array.from({ length: 40 }, (_, i) => `row ${i + 1}`).join('\n')}\n`;
const lineOf = (name) => (_, i) => `value_${i + 1} = ${name}(${i + 1})`;
const BEFORE = `${Array.from({ length: 14 }, lineOf('compute')).join('\n')}\n`;
const AFTER = `${Array.from({ length: 14 }, lineOf('evaluate')).join('\n')}\n`;

async function play(ctx) {
  for (const [rel, content] of [[FIND.list, LIST], [FIND.long, LONG]]) {
    const file = path.join(ctx.cwd, rel);
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name: 'Write', input: { file_path: file, content } }], 'tool_use');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    ctx.result(id, `File created successfully at: ${file}`, { type: 'create', filePath: file, content, structuredPatch: [], originalFile: null });
  }
  const file = path.join(ctx.cwd, FIND.fold);
  const edit = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: edit, name: 'Edit', input: { file_path: file, old_string: BEFORE, new_string: AFTER, replace_all: false } }], 'tool_use');
  const was = fs.readFileSync(file, 'utf8');
  const now = was.replace(BEFORE, AFTER);
  fs.writeFileSync(file, now);
  ctx.result(edit, `The file ${file} has been updated successfully.`, { filePath: file, oldString: BEFORE, newString: AFTER, originalFile: was,
    structuredPatch: hunksOf(was, now), userModified: false, replaceAll: false });
  ctx.answer([{ type: 'text', text: FIND.done }], 'end_turn');
  ctx.end(FIND.done);
}

module.exports = { play, FIND, LIST, LONG, BEFORE, AFTER, DONE: FIND.done };
