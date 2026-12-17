// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-cut-colors]`, for the window test of
   the colours of a call row's long lines (lib/claude-cut-colors.js). The model, without asking:
   - Edits CUT.values, which the test puts there as VALUES, replacing `  return 1;` with `  return 2;` and CUT.long under
     it, a line of JavaScript over 500 characters long;
   - Edits CUT.message, which the test puts there as MESSAGE, changing the end of CUT.old, a line whose first 200
     characters stay, to that of CUT.new;
   - Writes CUT.table, a file that is not there yet, with TABLE: a short line, CUT.huge, a line of JavaScript of some
     1,900 characters, and another short line.
   Each result is the program's account of the call as Claude Code 2.1.347 gives it (an Edit's structuredPatch in
   hunks, a new file's Write of type 'create' with no hunks). The model then replies CUT.done. */
const fs = require('fs');
const path = require('path');
const { hunksOf } = require('./claude-row-context');

/* A line of JavaScript naming `name` the numbers 0 to n - 1, after `lead`. */
const numbers = (lead, name, n) => `${lead}const ${name} = [${Array.from({ length: n }, (_, i) => i).join(', ')}];`;
const HEAD = `const message = "${'word '.repeat(40)}`;
const CUT = Object.freeze({
  values: 'cutcolors/values.js',
  long: numbers('  ', 'values', 160),
  message: 'cutcolors/message.js',
  old: `${HEAD}one";`,
  new: `${HEAD}two";`,
  table: 'cutcolors/table.js',
  first: 'const name = "table";',
  huge: numbers('', 'rows', 400),
  last: 'function size() { return rows.length; }',
  done: 'The values are longer, the message is changed and the table is written.',
});
const VALUES = 'function load() {\n  return 1;\n}\n';
const MESSAGE = `${CUT.old}\nsend(message);\n`;
const TABLE = `${CUT.first}\n${CUT.huge}\n${CUT.last}\n`;

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  const edit = (rel, from, to) => {
    const id = ctx.id('toolu');
    const file = at(rel);
    ctx.answer([{ type: 'tool_use', id, name: 'Edit', input: { file_path: file, old_string: from, new_string: to, replace_all: false } }], 'tool_use');
    const was = fs.readFileSync(file, 'utf8');
    const now = was.replace(from, to);
    fs.writeFileSync(file, now);
    ctx.result(id, `The file ${file} has been updated successfully.`, { filePath: file, oldString: from, newString: to, originalFile: was,
      structuredPatch: hunksOf(was, now), userModified: false, replaceAll: false });
  };
  edit(CUT.values, '  return 1;', `  return 2;\n${CUT.long}`);
  edit(CUT.message, CUT.old, CUT.new);

  const write = ctx.id('toolu');
  const target = at(CUT.table);
  ctx.answer([{ type: 'tool_use', id: write, name: 'Write', input: { file_path: target, content: TABLE } }], 'tool_use');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, TABLE);
  ctx.result(write, `File created successfully at: ${target}`, { type: 'create', filePath: target, content: TABLE, structuredPatch: [], originalFile: null });

  ctx.answer([{ type: 'text', text: CUT.done }], 'end_turn');
  ctx.end(CUT.done);
}

module.exports = { play, CUT, VALUES, MESSAGE, TABLE, DONE: CUT.done };
