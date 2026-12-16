// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-write-open]`, for the window test of
   Open in editor on a Write's row that shows its whole text (lib/claude-write-open.js). The model asks three times, each
   after the one before is answered: to Write PLAN.file, held as PLAN.before, with PLAN.after, its tenth line of twenty
   changed; to Write NEW.file, which is not there, with NEW.content; and to Write PLAN.file with PLAN.after again. The
   test declines the first and allows the other two. An allow writes the file with the input the answer gives, as the
   program would run the call, and the call's result is the program's account of it: for a file it made, of type
   'create' with no hunks; for one it replaced, its structuredPatch in hunks with three unchanged lines on each side of
   the change. A deny is the error the program gives a declined call, with no account. The model then replies DONE. */
const fs = require('fs');
const path = require('path');
const { hunksOf } = require('./claude-row-context');

const LINES = Array.from({ length: 20 }, (_, i) => `step ${String(i + 1).padStart(2, '0')}: item number ${i + 1}`);
const BEFORE = `${LINES.join('\n')}\n`;
const PLAN = Object.freeze({ file: 'open-editor/plan.txt', before: BEFORE, after: BEFORE.replace('step 10: item number 10', 'step 10: item number ten') });
const NEW = Object.freeze({ file: 'open-editor/notes.md', content: '# Notes\n\n- first point\n- second point\n- third point\n\nEnd of notes.\n' });
const DONE = 'The plan and the notes are written.';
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
  let before = null;
  try { before = fs.readFileSync(used.file_path, 'utf8'); } catch (_) { before = null; }
  fs.mkdirSync(path.dirname(used.file_path), { recursive: true });
  fs.writeFileSync(used.file_path, used.content);
  if (before === null) {
    ctx.result(toolId, `File created successfully at: ${used.file_path}`, { type: 'create', filePath: used.file_path, content: used.content, structuredPatch: [], originalFile: null });
  } else {
    ctx.result(toolId, `The file ${used.file_path} has been updated successfully.`,
      { type: 'update', filePath: used.file_path, content: used.content, structuredPatch: hunksOf(before, used.content), originalFile: before });
  }
  return true;
}

async function play(ctx) {
  const plan = { file_path: path.join(ctx.cwd, PLAN.file), content: PLAN.after };
  ctx.answer([{ type: 'text', text: 'I will write the plan and the notes.' }], 'tool_use');
  await write(ctx, plan);
  await write(ctx, { file_path: path.join(ctx.cwd, NEW.file), content: NEW.content });
  await write(ctx, plan);
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, PLAN, NEW, DONE };
