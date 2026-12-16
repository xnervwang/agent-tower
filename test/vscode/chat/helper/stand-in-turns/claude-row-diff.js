// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-row-diff]`, for the window test of
   the lines of an edit's or a write's row and of a reply's code block (lib/claude-row-diff.js). The model asks, one
   after the other and each waiting for its answer:
   - to Edit EDIT.file, held as EDIT.before, replacing EDIT.old with EDIT.new: a version raised by one digit;
   - to Write WRITE.file, a file that is not there yet, with WRITE.after;
   - to Edit WRITE.file again, replacing DENIED.old with DENIED.new, which the test declines.
   An allow writes the file with the input the answer gives, as the program would run the call, and the call's result
   is the program's account of it, which for a file it made has no hunks; a deny is the error the program gives a
   declined call. The model then replies with REPLY, which holds a JavaScript code block. */
const fs = require('fs');
const path = require('path');
const { patchOf } = require('./claude-card-diff');

const EDIT = Object.freeze({
  file: 'rows/pyproject.toml',
  before: '[project]\nname = "expense-tracker"\nversion = "0.4.0"\nrequires-python = ">=3.9"\n',
  old: 'version = "0.4.0"',
  new: 'version = "0.5.0"',
});
const WRITE = Object.freeze({
  file: 'rows/total.js',
  after: 'function total(items) {\n  let sum = 0;\n  for (const item of items) sum += item.price * item.count;\n  return sum;\n}\n\nconst LIMIT = 10;\nmodule.exports = { total, LIMIT };\n',
});
const DENIED = Object.freeze({ old: 'const LIMIT = 10;', new: 'const LIMIT = 12;' });
const CODE = 'function total(items) {\n  let sum = 0;\n  for (const item of items) sum += item.price * item.count;\n  return sum;\n}';
const REPLY = `The version is raised and total.js is written; the limit stays at 10. The total now reads:\n\n\`\`\`js\n${CODE}\n\`\`\``;
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

/* Asks to run `name` with `input` and waits for the answer; an allow runs `apply` with the input it gives, and the
   call's result gives the program's account of it as Claude Code does; a deny gives the error it gives. */
async function call(ctx, name, input, apply) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: name, display_name: name, input, tool_use_id: toolId, description: path.basename(input.file_path),
    permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  if (!answer || answer.behavior !== 'allow') {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
    return false;
  }
  const used = { ...input, ...(answer.updatedInput || {}) };
  const before = fs.existsSync(used.file_path) ? fs.readFileSync(used.file_path, 'utf8') : null;
  apply(used);
  const now = fs.readFileSync(used.file_path, 'utf8');
  const structuredPatch = patchOf(before || '', now);
  const account = name === 'Write'
    ? { type: before === null ? 'create' : 'update', filePath: used.file_path, content: used.content, structuredPatch: before === null ? [] : structuredPatch, originalFile: before }
    : { filePath: used.file_path, oldString: used.old_string, newString: used.new_string, originalFile: before, structuredPatch, userModified: false, replaceAll: false };
  ctx.result(toolId, `The file ${used.file_path} has been updated.`, account);
  return true;
}

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  const edit = (i) => fs.writeFileSync(i.file_path, fs.readFileSync(i.file_path, 'utf8').replace(i.old_string, i.new_string));
  ctx.answer([{ type: 'text', text: 'I will raise the version, write the total and raise its limit.' }], 'tool_use');
  await call(ctx, 'Edit', { file_path: at(EDIT.file), old_string: EDIT.old, new_string: EDIT.new, replace_all: false }, edit);
  await call(ctx, 'Write', { file_path: at(WRITE.file), content: WRITE.after }, (i) => { fs.mkdirSync(path.dirname(i.file_path), { recursive: true }); fs.writeFileSync(i.file_path, i.content); });
  await call(ctx, 'Edit', { file_path: at(WRITE.file), old_string: DENIED.old, new_string: DENIED.new, replace_all: false }, edit);
  ctx.answer([{ type: 'text', text: REPLY }], 'end_turn');
  ctx.end(REPLY);
}

module.exports = { play, EDIT, WRITE, DENIED, CODE, REPLY };
