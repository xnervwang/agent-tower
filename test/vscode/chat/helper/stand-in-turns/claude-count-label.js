// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-count-label]`, for the window test of
   what a screen reader says for the count of a call's row (lib/claude-count-label.js). The model makes, one after the
   other and without asking, the calls of CALLS on files the test puts there: an Edit of one line, a Write of a new
   file of three lines, an Edit that puts 1,204 lines in place of 31, and an Edit that takes two lines out. Each call
   changes the file and its result is the program's account of it as Claude Code 2.1.347 gives it: for a file it
   made, its type 'create' and no hunks. The model then replies with DONE. */
const fs = require('fs');
const path = require('path');
const { patchOf } = require('./claude-card-diff');

const rows = (n, word) => Array.from({ length: n }, (_, i) => `${word} ${i + 1}`).join('\n');
/* Each call: the file it changes (relative to the folder) and the text the test puts there first (null for a new
   file); its tool and input; the row's counts and what a screen reader says for them. */
const CALLS = Object.freeze([
  { file: 'count/limits.js', before: 'const LIMIT = 10;\nmodule.exports = { LIMIT };\n', tool: 'Edit', old: 'const LIMIT = 10;', new: 'const LIMIT = 12;',
    counts: '+1 −1', label: '1 line added, 1 removed' },
  { file: 'count/total.js', before: null, tool: 'Write', content: 'const a = 1;\nconst b = 2;\nmodule.exports = a + b;\n',
    counts: '+3', label: '3 lines added' },
  { file: 'count/table.js', before: `${rows(31, 'old row')}\n`, tool: 'Edit', old: rows(31, 'old row'), new: rows(1204, 'new row'),
    counts: '+1,204 −31', label: '1,204 lines added, 31 removed' },
  { file: 'count/notes.md', before: '# Notes\ndraft one\ndraft two\nkept\n', tool: 'Edit', old: 'draft one\ndraft two\n', new: '',
    counts: '−2', label: '0 lines added, 2 removed' },
].map((c) => Object.freeze(c)));
const DONE = 'The limit is 12, the total is written, the table is filled and the drafts are gone.';

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will raise the limit, write the total, fill the table and drop the drafts.' }], 'tool_use');
  for (const c of CALLS) {
    const file = path.join(ctx.cwd, c.file);
    const input = c.tool === 'Write' ? { file_path: file, content: c.content } : { file_path: file, old_string: c.old, new_string: c.new, replace_all: false };
    const toolId = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id: toolId, name: c.tool, input }], 'tool_use');
    const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, c.tool === 'Write' ? c.content : before.replace(c.old, c.new));
    const now = fs.readFileSync(file, 'utf8');
    const structuredPatch = patchOf(before || '', now);
    const account = c.tool === 'Write'
      ? { type: before === null ? 'create' : 'update', filePath: file, content: c.content, structuredPatch: before === null ? [] : structuredPatch, originalFile: before }
      : { filePath: file, oldString: c.old, newString: c.new, originalFile: before, structuredPatch, userModified: false, replaceAll: false };
    ctx.result(toolId, c.tool === 'Write' ? `File created successfully at: ${file}` : `The file ${file} has been updated.`, account);
  }
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, CALLS, DONE };
