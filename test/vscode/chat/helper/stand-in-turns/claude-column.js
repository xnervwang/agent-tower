// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-column]`, for the window test of how
   wide the column of a Claude Code page is (lib/claude-column.js). The model asks to Edit FILE, held as BEFORE, replacing
   EDIT.old with EDIT.new, and waits for the answer; an allow writes the file and the call's result is the program's
   account of it, with its hunk, and a deny the error the program gives a declined call. The model then replies with REPLY, a numbered list of LINES fruits, long enough that the
   log scrolls in the widest page the test lays out and your message is pinned over the reply. */
const fs = require('fs');
const path = require('path');
const { patchOf } = require('./claude-card-diff');

const FILE = 'column/limits.js';
const BEFORE = "// The limits of the column example.\nconst LIMIT = 10;\nconst NAME = 'column';\nmodule.exports = { LIMIT, NAME };\n";
const EDIT = Object.freeze({ old: 'const LIMIT = 10;', new: 'const FLOOR = 1;\nconst LIMIT = 10;\nconst CEILING = 99;' });
const FRUITS = ['Apple', 'Banana', 'Cherry', 'Date', 'Elderberry', 'Fig', 'Grape', 'Honeydew', 'Kiwi', 'Lemon'];
const LINES = 70;
const REPLY = `The limit has a floor and a ceiling now. The fruits, as asked:\n\n${Array.from({ length: LINES }, (_, i) => `${i + 1}. ${FRUITS[i % FRUITS.length]}`).join('\n')}`;

async function play(ctx) {
  const file = path.join(ctx.cwd, FILE);
  const input = { file_path: file, old_string: EDIT.old, new_string: EDIT.new, replace_all: false };
  ctx.answer([{ type: 'text', text: 'I will give the limit a floor and a ceiling.' }], 'tool_use');
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Edit', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Edit', display_name: 'Edit', input, tool_use_id: toolId, description: path.basename(file),
    permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  if (answer && answer.behavior === 'allow') {
    const before = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(file, before.replace(EDIT.old, EDIT.new));
    const structuredPatch = patchOf(before, fs.readFileSync(file, 'utf8'));
    ctx.result(toolId, `The file ${file} has been updated.`,
      { filePath: file, oldString: EDIT.old, newString: EDIT.new, originalFile: before, structuredPatch, userModified: false, replaceAll: false });
  } else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: 'The user doesn\'t want to proceed with this tool use.', is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
  ctx.answer([{ type: 'text', text: REPLY }], 'end_turn');
  ctx.end(REPLY);
}

module.exports = { play, FILE, BEFORE, EDIT, LINES, REPLY };
