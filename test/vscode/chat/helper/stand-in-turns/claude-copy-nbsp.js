// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-copy-nbsp]`, for the window test of
   what a copy of words holding no-break spaces takes (lib/claude-copy-nbsp.js). The model Edits NBSP.file, which the
   test puts there as NBSP.before, replacing NBSP.old with NBSP.new, a line with a no-break space, without asking; and
   then replies REPLY, NBSP.words in a paragraph and NBSP.code in a block of code, each with no-break spaces. */
const fs = require('fs');
const path = require('path');
const { hunksOf } = require('./claude-row-context');

const NB = '\u00a0';
const NBSP = Object.freeze({
  file: 'nbsp/gap.js',
  before: 'const gap = 1;\nmodule.exports = gap;\n',
  old: 'const gap = 1;',
  new: `const${NB}gap = 2;`,
  words: `Keep${NB}these${NB}words together.`,
  code: `const${NB}width = 80;`,
});
const REPLY = `${NBSP.words}\n\n\`\`\`js\n${NBSP.code}\n\`\`\``;

async function play(ctx) {
  const at = path.join(ctx.cwd, NBSP.file);
  const edit = ctx.id('toolu');
  const input = { file_path: at, old_string: NBSP.old, new_string: NBSP.new, replace_all: false };
  ctx.answer([{ type: 'tool_use', id: edit, name: 'Edit', input }], 'tool_use');
  const was = fs.readFileSync(at, 'utf8');
  const now = was.replace(NBSP.old, NBSP.new);
  fs.writeFileSync(at, now);
  ctx.result(edit, `The file ${at} has been updated successfully.`, { filePath: at, oldString: input.old_string, newString: input.new_string, originalFile: was,
    structuredPatch: hunksOf(was, now), userModified: false, replaceAll: false });
  ctx.answer([{ type: 'text', text: REPLY }], 'end_turn');
  ctx.end(REPLY);
}

module.exports = { play, NBSP, REPLY };
