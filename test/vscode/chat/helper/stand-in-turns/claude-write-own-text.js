// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-write-own-text]`, for the window test of
   a Write's row over a file that is there, before the call's result (lib/claude-write-own-text.js). The model asks
   twice, the second time after the first is answered, to Write PLAN.file, held as PLAN.before, with PLAN.after: its
   tenth line of twenty changed. The test declines the first and allows the second. An allow writes the file with the
   input the answer gives, as the program would run the call, and the call's result is the program's account of it, its
   structuredPatch in hunks with three unchanged lines on each side of the change as Claude Code gives them; a deny is
   the error the program gives a declined call, with no account. The model then replies DONE. */
const fs = require('fs');
const path = require('path');
const { hunksOf } = require('./claude-row-context');

const LINES = Array.from({ length: 20 }, (_, i) => `step ${String(i + 1).padStart(2, '0')}: item number ${i + 1}`);
const BEFORE = `${LINES.join('\n')}\n`;
const PLAN = Object.freeze({ file: 'own-text/plan.txt', before: BEFORE, after: BEFORE.replace('step 10: item number 10', 'step 10: item number ten') });
const DONE = 'Line ten of the plan now reads ten.';
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

/* Asks to Write `input` and waits for the answer; an allow writes the file and the result gives the program's account. */
async function write(ctx, input) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Write', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Write', display_name: 'Write', input, tool_use_id: toolId, description: path.basename(input.file_path),
    permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  if (!answer || answer.behavior !== 'allow') {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
    return false;
  }
  const used = { ...input, ...(answer.updatedInput || {}) };
  const before = fs.readFileSync(used.file_path, 'utf8');
  fs.writeFileSync(used.file_path, used.content);
  ctx.result(toolId, `The file ${used.file_path} has been updated successfully.`,
    { type: 'update', filePath: used.file_path, content: used.content, structuredPatch: hunksOf(before, used.content), originalFile: before });
  return true;
}

async function play(ctx) {
  const input = { file_path: path.join(ctx.cwd, PLAN.file), content: PLAN.after };
  ctx.answer([{ type: 'text', text: 'I will change line ten of the plan.' }], 'tool_use');
  await write(ctx, input);
  await write(ctx, input);
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, PLAN, DONE };
