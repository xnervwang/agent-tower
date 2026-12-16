// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-card-groups]`, for the window test of
   what a screen reader calls an open request's card on a Claude Code page (lib/claude-card-groups.js). The model asks,
   one after the other and each waiting for its answer:
   - to Edit EDIT.file, which the test puts there, replacing EDIT.old with EDIT.new;
   - to leave plan mode with the plan PLAN (ExitPlanMode);
   - the one question of QUESTION (AskUserQuestion).
   An allowed Edit writes the file and its result is the program's account of it; any other answer gets the error the
   program gives a call it did not run. The model then replies with DONE. */
const fs = require('fs');
const path = require('path');

const EDIT = Object.freeze({
  file: 'groups/total.js',
  before: 'function total(items) {\n  let sum = 0;\n  for (const item of items) sum += item.price;\n  return sum;\n}\n\nmodule.exports = { total };\n',
  old: '  for (const item of items) sum += item.price;',
  new: '  for (const item of items) sum += item.price * item.count;',
});
const PLAN = '# Count the items\n\nMultiply each price by its count in total.js.';
const QUESTION = Object.freeze({ question: 'Which color?', header: 'Color', multiSelect: false,
  options: [{ label: 'Red', description: 'Like a stop sign' }, { label: 'Blue', description: 'Like the sky' }] });
const DONE = 'Nothing was changed.';
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

/* The error result of call `toolId`, as the program sends that of a call it did not run. */
function refused(ctx, toolId, content) {
  ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content, is_error: true }] }, parent_tool_use_id: null, ...ctx.base(),
    tool_use_result: `Error: ${content}` });
}

/* Calls `name` with `input` and asks whether it may run; an allow runs `apply`, which gives the call's result as
   [content, account]. */
async function call(ctx, name, input, ask, apply) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: name, display_name: name, input, tool_use_id: toolId, ...ask });
  if (!answer || answer.behavior !== 'allow') { refused(ctx, toolId, String((answer && answer.message) || DECLINE)); return; }
  const [content, account] = apply({ ...input, ...(answer.updatedInput || {}) });
  ctx.result(toolId, content, account);
}

async function play(ctx) {
  const file = path.join(ctx.cwd, EDIT.file);
  ctx.answer([{ type: 'text', text: 'I will count the items, propose the plan, then ask one thing.' }], 'tool_use');
  await call(ctx, 'Edit', { file_path: file, old_string: EDIT.old, new_string: EDIT.new, replace_all: false },
    { description: path.basename(file), permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] },
    (i) => {
      const before = fs.readFileSync(i.file_path, 'utf8');
      fs.writeFileSync(i.file_path, before.replace(i.old_string, i.new_string));
      return [`The file ${i.file_path} has been updated.`, { filePath: i.file_path, oldString: i.old_string, newString: i.new_string, originalFile: before, structuredPatch: [], userModified: false, replaceAll: false }];
    });
  await call(ctx, 'ExitPlanMode', { plan: PLAN }, {}, () => ['User has approved your plan.', { plan: PLAN }]);
  await call(ctx, 'AskUserQuestion', { questions: [QUESTION] }, {}, (i) => [`User has answered your questions: ${JSON.stringify(i.answers || {})}.`, { questions: [QUESTION], answers: i.answers || {} }]);
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, EDIT, PLAN, QUESTION, DONE };
