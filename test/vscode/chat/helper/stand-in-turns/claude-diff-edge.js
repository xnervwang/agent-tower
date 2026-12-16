// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-diff-edge]`, for the window test of
   the left edge of a change's lines (lib/claude-diff-edge.js). The model asks, one after the other and each waiting for
   its answer:
   - to Edit PLAN.file, held as PLAN.before, replacing PLAN.old with PLAN.new: two lines removed and one added between an
     unchanged line on each side;
   - to Write TOTAL.file, a file the folder does not hold, with TOTAL.content: a whole file;
   - to Edit PLAN.file again, replacing DENIED.old with DENIED.new, which the test declines.
   An allow writes the file with the input the answer gives, and the call's result is the program's account of it, its
   structuredPatch in hunks as Claude Code gives them; a deny is the error the program gives a declined call. The model
   then replies DONE. */
const fs = require('fs');
const path = require('path');
const { hunksOf } = require('./claude-row-context');

const PLAN = Object.freeze({
  file: 'edge/plan.py',
  before: '# Budget helpers.\nRATE = 0.05\ndef monthly(total):\n    return total / 12\nLIMIT = 100\nNAME = "budget"\n',
  old: 'RATE = 0.05\ndef monthly(total):\n    return total / 12\nLIMIT = 100',
  new: 'RATE = 0.05\nmonthly = lambda total: total / 12\nLIMIT = 100',
  removed: Object.freeze(['def monthly(total):', '    return total / 12']),
  added: 'monthly = lambda total: total / 12',
});
const TOTAL = Object.freeze({ file: 'edge/total.js', content: 'function total(items) {\n  return items.length;\n}\n' });
const DENIED = Object.freeze({ old: 'NAME = "budget"', new: 'NAME = "planner"' });
const DONE = 'The plan is shorter and the total is written; the name stays.';
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

/* Asks to run `name` with `input` and waits for the answer; an allow runs `apply` with the input it gives, and the
   call's result gives the program's account of it; a deny gives the error the program gives. */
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
  fs.mkdirSync(path.dirname(used.file_path), { recursive: true });
  apply(used);
  const now = fs.readFileSync(used.file_path, 'utf8');
  /* A new file's account is its type 'create' and its content with no hunks, as Claude Code 2.1.347 gives it. */
  const structuredPatch = before === null ? [] : hunksOf(before, now);
  const account = name === 'Write'
    ? { type: before === null ? 'create' : 'update', filePath: used.file_path, content: used.content, structuredPatch, originalFile: before }
    : { filePath: used.file_path, oldString: used.old_string, newString: used.new_string, originalFile: before, structuredPatch, userModified: false, replaceAll: false };
  ctx.result(toolId, name === 'Write' && before === null ? `File created successfully at: ${used.file_path}` : `The file ${used.file_path} has been updated.`, account);
  return true;
}

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  const edit = (i) => fs.writeFileSync(i.file_path, fs.readFileSync(i.file_path, 'utf8').replace(i.old_string, i.new_string));
  ctx.answer([{ type: 'text', text: 'I will fold the monthly helper into one line, write the total and rename the plan.' }], 'tool_use');
  await call(ctx, 'Edit', { file_path: at(PLAN.file), old_string: PLAN.old, new_string: PLAN.new, replace_all: false }, edit);
  await call(ctx, 'Write', { file_path: at(TOTAL.file), content: TOTAL.content }, (i) => fs.writeFileSync(i.file_path, i.content));
  await call(ctx, 'Edit', { file_path: at(PLAN.file), old_string: DENIED.old, new_string: DENIED.new, replace_all: false }, edit);
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, PLAN, TOTAL, DENIED, DONE };
