// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-word-underline]`, for the window test
   of the underline of a change's changed characters (lib/claude-word-underline.js). The model asks, one after the
   other and each waiting for its answer:
   - to Edit PLAN.file, held as PLAN.before, replacing RENAME.old with RENAME.new: a line removed and a line added
     between unchanged lines, the characters each changed marked;
   - to Edit PLAN.file again, replacing OWNER.old with OWNER.new, which the test declines.
   An allow writes the file with the input the answer gives, and the call's result is the program's account of it, its
   structuredPatch in hunks as Claude Code gives them; a deny is the error the program gives a declined call. The model
   then replies DONE. */
const fs = require('fs');
const path = require('path');
const { hunksOf } = require('./claude-row-context');

const PLAN = Object.freeze({
  file: 'under/plan.py',
  before: '# Plan helpers.\nRATE = 0.05\nNAME = "budget"\nLIMIT = 100\nOWNER = "ops"\n',
});
const RENAME = Object.freeze({ old: 'NAME = "budget"', new: 'NAME = "planner"', removed: 'budget', added: 'planner' });
const OWNER = Object.freeze({ old: 'OWNER = "ops"', new: 'OWNER = "finance"', removed: 'ops', added: 'finance' });
const DONE = 'The plan is renamed; its owner stays.';
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

/* Asks to Edit with `input` and waits for the answer; an allow writes the edit and the call's result gives the program's
   account of it; a deny gives the error the program gives. */
async function edit(ctx, input) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Edit', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Edit', display_name: 'Edit', input, tool_use_id: toolId, description: path.basename(input.file_path),
    permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  if (!answer || answer.behavior !== 'allow') {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
    return false;
  }
  const used = { ...input, ...(answer.updatedInput || {}) };
  const before = fs.readFileSync(used.file_path, 'utf8');
  fs.writeFileSync(used.file_path, before.replace(used.old_string, used.new_string));
  const now = fs.readFileSync(used.file_path, 'utf8');
  ctx.result(toolId, `The file ${used.file_path} has been updated.`, {
    filePath: used.file_path, oldString: used.old_string, newString: used.new_string, originalFile: before,
    structuredPatch: hunksOf(before, now), userModified: false, replaceAll: false,
  });
  return true;
}

async function play(ctx) {
  const file = path.join(ctx.cwd, PLAN.file);
  ctx.answer([{ type: 'text', text: 'I will rename the plan and hand it to finance.' }], 'tool_use');
  await edit(ctx, { file_path: file, old_string: RENAME.old, new_string: RENAME.new, replace_all: false });
  await edit(ctx, { file_path: file, old_string: OWNER.old, new_string: OWNER.new, replace_all: false });
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, PLAN, RENAME, OWNER, DONE };
