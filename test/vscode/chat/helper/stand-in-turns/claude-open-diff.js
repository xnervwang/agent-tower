// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-open-diff]`, for the window test of
   Open diff on a Claude Code page's edit rows (lib/claude-open-diff.js). The model edits DONE.file, replacing DONE.old
   with DONE.new, its result right after it; then edits FAILED.file, whose FAILED.old is not in it, and the edit fails
   as Claude Code's does then, leaving the file as it was; then asks to edit WAIT.file the same way and waits for the
   answer, and ends the turn once the call's result is in. The step writes the files first. */
const { DECLINED } = require('../claude-stand-in');
const fs = require('fs');
const path = require('path');

const DONE = Object.freeze({ file: 'expenses/other_rates.py', before: 'RATE_X = 1\nRATE_Y = 2\n', old: 'RATE_X = 1', new: 'RATE_X = 10' });
const FAILED = Object.freeze({ file: 'expenses/missing_rates.py', before: 'RATE_P = 1\nRATE_R = 2\n', old: 'RATE_Q = 1', new: 'RATE_Q = 10' });
const WAIT = Object.freeze({ file: 'expenses/sample_rates.py', before: 'RATE_A = 1\nRATE_B = 2\n', old: 'RATE_A = 1', new: 'RATE_A = 10' });
const END = 'Changed both rates.';

/* What Claude Code's Edit gives back for a change of `was` in `file`. */
function edited(file, was, e) {
  return { filePath: file, oldString: e.old, newString: e.new, originalFile: was,
    structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: [`-${e.old}`, `+${e.new}`] }], userModified: false, replaceAll: false };
}

async function play(ctx) {
  const done = path.join(ctx.cwd, DONE.file);
  const first = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: first, name: 'Edit', input: { file_path: done, old_string: DONE.old, new_string: DONE.new, replace_all: false } }], 'tool_use');
  const was = fs.readFileSync(done, 'utf8');
  fs.writeFileSync(done, was.replace(DONE.old, DONE.new));
  ctx.result(first, `The file ${done} has been updated successfully.`, edited(done, was, DONE));

  const missing = path.join(ctx.cwd, FAILED.file);
  const failed = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: failed, name: 'Edit', input: { file_path: missing, old_string: FAILED.old, new_string: FAILED.new, replace_all: false } }], 'tool_use');
  const why = `String to replace not found in file.\nString: ${FAILED.old}`;
  ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: failed, content: `<tool_use_error>${why}</tool_use_error>`, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base(), tool_use_result: `Error: ${why}` });

  const other = path.join(ctx.cwd, WAIT.file);
  const asked = ctx.id('toolu');
  const input = { file_path: other, old_string: WAIT.old, new_string: WAIT.new, replace_all: false };
  ctx.answer([{ type: 'tool_use', id: asked, name: 'Edit', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Edit', display_name: 'Edit', input, tool_use_id: asked, description: path.basename(other) });
  if (answer && answer.behavior === 'allow') {
    const before = fs.readFileSync(other, 'utf8');
    fs.writeFileSync(other, before.replace(WAIT.old, WAIT.new));
    ctx.result(asked, `The file ${other} has been updated successfully.`, edited(other, before, WAIT));
  } else ctx.result(asked, DECLINED);
  ctx.answer([{ type: 'text', text: END }], 'end_turn');
  ctx.end(END);
}

module.exports = { play, DONE, FAILED, WAIT, END };
