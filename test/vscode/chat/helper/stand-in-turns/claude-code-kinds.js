// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-code-kinds]`, for the window test of
   the kinds the names and marks of a change's code and of a reply's code block are coloured in
   (lib/claude-code-kinds.js). The model asks, one after the other and each waiting for its answer:
   - to Edit PY.file, held as PY.before, replacing PY.old with PY.new: lines 1 and 3 of a Python file, the unchanged
     line 2 between them;
   - to Edit JS.file, held as JS.before, replacing JS.old with JS.new: line 1 of a JavaScript file, the unchanged line 2
     with it, so that the card shows that line too.
   An allow writes the file and the call's result is the program's account of it, its structuredPatch in hunks with
   three unchanged lines on each side of a change, as the turn of lib/claude-row-context.js gives them. The model then
   replies DONE with a JavaScript code block, BLOCK. */
const fs = require('fs');
const path = require('path');
const { hunksOf } = require('./claude-row-context');

const PY = Object.freeze({
  file: 'kinds/sample.py',
  before: 'RATE = 1\nLIMIT = 2.5\ndef total(items, scale=3):\n    """Sum the items."""\n    count = len(items) + 10\n    return count if count else -1\n',
  old: 'RATE = 1\nLIMIT = 2.5\ndef total(items, scale=3):',
  new: 'RATE = 4\nLIMIT = 2.5\ndef total(items, scale=5):',
});
const JS = Object.freeze({
  file: 'kinds/sample.js',
  before: 'const LIMIT = 10;\nlet page = items.map((x) => x * 2);\nmodule.exports = { total, LIMIT };\nfunction render(items, n = 3) {\n  return items.filter(x => x > 1).length;\n}\n',
  old: 'const LIMIT = 10;\nlet page = items.map((x) => x * 2);',
  new: 'const LIMIT = 12;\nlet page = items.map((x) => x * 2);',
});
const BLOCK = 'module.exports = { total, LIMIT };\nconsole.log(this.size, document.title);';
const DONE = `The rate and the limit are raised.\n\n\`\`\`js\n${BLOCK}\n\`\`\``;

/* Asks to run Edit with `input` and waits for the answer; an allow makes the edit and gives the program's account. */
async function edit(ctx, input) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Edit', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Edit', display_name: 'Edit', input, tool_use_id: toolId, description: path.basename(input.file_path),
    permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  if (!answer || answer.behavior !== 'allow') return;
  const used = { ...input, ...(answer.updatedInput || {}) };
  const before = fs.readFileSync(used.file_path, 'utf8');
  fs.writeFileSync(used.file_path, before.replace(used.old_string, used.new_string));
  const structuredPatch = hunksOf(before, fs.readFileSync(used.file_path, 'utf8'));
  ctx.result(toolId, `The file ${used.file_path} has been updated.`,
    { filePath: used.file_path, oldString: used.old_string, newString: used.new_string, originalFile: before, structuredPatch, userModified: false, replaceAll: false });
}

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  ctx.answer([{ type: 'text', text: 'I will raise the rate and the limit.' }], 'tool_use');
  await edit(ctx, { file_path: at(PY.file), old_string: PY.old, new_string: PY.new, replace_all: false });
  await edit(ctx, { file_path: at(JS.file), old_string: JS.old, new_string: JS.new, replace_all: false });
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, PY, JS, BLOCK, DONE };
