// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-diff-name]`, for the window test of
   what a screen reader calls a change's lines on Claude Code's request cards and on the calls' rows
   (lib/claude-diff-name.js). The model asks, one after the other and each waiting for its answer:
   - to Write NEW.file, a file that is not there yet, which the test allows;
   - to Edit EDIT.file, which the test puts there, replacing EDIT.old with EDIT.new, which the test declines;
   - to Write EXTRA.file, another new file, which the test declines;
   and then Edits EDIT.file again without asking, replacing STOPPED.old with STOPPED.new, a call whose result is the one
   the program gives a call stopped while it ran. An allow writes the file and the call's result is the program's
   account of a file it made, as Claude Code 2.1.347 gives it: its type 'create' and no hunks. A deny, and the stopped
   call, get the error the program gives them, with its tool_result_meta. The model then replies with DONE. */
const fs = require('fs');
const path = require('path');

const NEW = Object.freeze({ file: 'names/report.js', after: 'const a = 1;\nconst b = 2;\nmodule.exports = a + b;\n' });
const EDIT = Object.freeze({
  file: 'names/total.js',
  before: 'function total(items) {\n  let sum = 0;\n  for (const item of items) sum += item.price;\n  return sum;\n}\n\nmodule.exports = { total };\n',
  old: '  for (const item of items) sum += item.price;',
  new: '  for (const item of items) sum += item.price * item.count;',
});
const EXTRA = Object.freeze({ file: 'names/extra.js', after: 'const extra = true;\n' });
const STOPPED = Object.freeze({ old: '  let sum = 0;', new: '  let sum = 1;\n  let count = 0;' });
const DONE = 'report.js is written; the other changes were not made.';
/* What Claude Code answers a call the user declined, and one stopped while it ran. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";
const STOP = `${DECLINE} Correction to the text above: this call was stopped while running, not refused before it ran. It may have run in part or in full, and its changes may have been written. No permission prompt was involved. Work it started elsewhere (a remote command, a background process) may still be running, so check before starting the same work again. The instruction to stop and wait still stands.`;

/* The error result of call `toolId` with `content`, as the program sends that of a call it did not run. */
function refused(ctx, toolId, content, meta) {
  ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content, is_error: true }] }, parent_tool_use_id: null, ...ctx.base(),
    tool_use_result: 'User rejected tool use', tool_result_meta: [{ id: toolId, non_execution_kind: 'user-rejected', ...meta }] });
}

/* Asks to run `name` with `input` and waits for the answer; an allow runs `apply`, whose account of the call is its
   result; a deny gets the error the program gives a declined call. */
async function call(ctx, name, input, apply) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: name, display_name: name, input, tool_use_id: toolId, description: path.basename(input.file_path),
    permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  if (!answer || answer.behavior !== 'allow') { refused(ctx, toolId, DECLINE, {}); return; }
  const used = { ...input, ...(answer.updatedInput || {}) };
  ctx.result(toolId, `File created successfully at: ${used.file_path}`, apply(used));
}

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  const write = (i) => {
    fs.mkdirSync(path.dirname(i.file_path), { recursive: true });
    fs.writeFileSync(i.file_path, i.content);
    return { type: 'create', filePath: i.file_path, content: i.content, structuredPatch: [], originalFile: null };
  };
  ctx.answer([{ type: 'text', text: 'I will write the report, raise the total, add a flag and count the items.' }], 'tool_use');
  await call(ctx, 'Write', { file_path: at(NEW.file), content: NEW.after }, write);
  await call(ctx, 'Edit', { file_path: at(EDIT.file), old_string: EDIT.old, new_string: EDIT.new, replace_all: false }, () => null);
  await call(ctx, 'Write', { file_path: at(EXTRA.file), content: EXTRA.after }, write);
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Edit', input: { file_path: at(EDIT.file), old_string: STOPPED.old, new_string: STOPPED.new, replace_all: false } }], 'tool_use');
  refused(ctx, toolId, STOP, { call_ended: 'stopped_during_run' });
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, NEW, EDIT, EXTRA, STOPPED, DONE };
