// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-long-folds]`, for the window test of
   how long outputs and long lines fold on a Claude Code page (lib/claude-long-folds.js). The model, without asking:
   - runs three commands with Bash: one printing FOLD.rows lines of 206 characters, one printing FOLD.short lines, and
     `cat` of a file of FOLD.listed lines, each result the output as Claude Code gives it;
   - Edits FOLD.early, which the test puts there as EARLY_FILE, renaming a key near the start of a line of 951
     characters that has a line of 866 under it;
   - Edits FOLD.wide, which the test puts there as WIDE_FILE, renaming a key near the start of a line of 2398;
   each Edit's result the program's account of the call as Claude Code 2.1.347 gives it (structuredPatch in hunks). The
   model then replies FOLD.done. */
const fs = require('fs');
const path = require('path');
const { hunksOf } = require('./claude-row-context');

/* `count` short quoted pairs after `head`, closed with a brace, as long lines of settings are written. */
const pairs = (head, prefix, count) => `${head}${Array.from({ length: count }, (_, i) => `"${prefix}${String(i + 1).padStart(2, '0')}": "${'abcdefgh'.slice(0, ((i + 1) % 8) + 1)}"`).join(', ')}}`;
const rows = (n, w) => Array.from({ length: n }, (_, i) => `row${String(i + 1).padStart(2, '0')} ${'x'.repeat(w)}`).join('\n');
const FOLD = Object.freeze({
  rows: 30, short: 11, listed: 10,
  early: 'longfolds/early.py', wide: 'longfolds/wide.py', list: 'longfolds/listed.txt',
  line: pairs('CONFIG = {"alpha_key": 1, ', 'w', 60),
  context: pairs('CONTEXT = {', 'c', 55),
  wideLine: pairs('WIDE = {"beta_key": 3, ', 'v', 150),
  done: 'The commands ran and both files are edited.',
});
const EARLY_FILE = `import json\n${FOLD.line}\n${FOLD.context}\n\ndef main():\n    return CONFIG, CONTEXT\n`;
const WIDE_FILE = `import json\n${FOLD.wideLine}\n\ndef wide():\n    return WIDE\n`;
const LISTED = `${Array.from({ length: FOLD.listed }, (_, i) => `item ${i + 1}`).join('\n')}\n`;

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  const bash = (command, out) => {
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name: 'Bash', input: { command, description: 'Print lines' } }], 'tool_use');
    ctx.result(id, out, { stdout: out, stderr: '', interrupted: false, isImage: false });
  };
  bash(`python3 rows.py ${FOLD.rows} 200`, rows(FOLD.rows, 200));
  bash(`python3 rows.py ${FOLD.short} 40`, rows(FOLD.short, 40));
  bash(`cat ${FOLD.list}`, LISTED.trimEnd());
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
  edit(FOLD.early, 'alpha_key', 'alpha_value');
  edit(FOLD.wide, 'beta_key', 'beta_value');
  ctx.answer([{ type: 'text', text: FOLD.done }], 'end_turn');
  ctx.end(FOLD.done);
}

module.exports = { play, FOLD, EARLY_FILE, WIDE_FILE, LISTED, DONE: FOLD.done };
