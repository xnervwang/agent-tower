// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-stopped-request]`, for the window
   test of a call whose request was still waiting when the turn was stopped (lib/claude-stopped-request.js), with the
   profile stand-in-profiles/claude-stopped-request.js and the transcript on (CLAUDE_STAND_IN_TRANSCRIPT=1). The model
   says what it is about to do and asks to Edit EDIT.file, replacing EDIT.old with EDIT.new, and waits for the answer.
   A deny gets the error the program gives a call it did not run, with its tool_result_meta, as Claude Code 2.1.347
   gives them: user-rejected, and as call_ended stopped_before_run for a call whose turn was stopped while it waited (the
   profile heard an interrupt request before the answer), refused for an answer of no that says the user gave it on the
   card (decisionClassification user_reject, as Claude Code's card says it), and none for one that does not; a no that
   carries the user's words gets them as the program words such a result (REASON). The transcript keeps the same as
   toolDenialKind, toolDenialBeforeRun and toolCallEnded. With CLAUDE_STAND_IN_LOG set, each answer goes to that log as
   a line { pid, answered }, for a check of what a denial carried. Then the turn ends as the program ends one the
   user's answer stopped: the message "[Request interrupted by user for tool use]" and a result whose terminal reason
   is aborted_tools. An allow writes the file. */
const fs = require('fs');
const path = require('path');

const EDIT = Object.freeze({
  file: 'stopped/total.js',
  before: 'function total(items) {\n  let sum = 0;\n  for (const item of items) sum += item.price;\n  return sum;\n}\n\nmodule.exports = { total };\n',
  old: '  for (const item of items) sum += item.price;',
  new: '  for (const item of items) sum += item.price * item.count;',
});
const OPENING = 'I will count each item in the total.';
/* What Claude Code answers a call it did not run, and the message that follows once the user's answer stopped the turn. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";
const INTERRUPT = '[Request interrupted by user for tool use]';
const REASON = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). The user provided the following reason for the rejection: ";

/* Whether an interrupt request came since the turn began (the profile's control()). */
let stopped = false;
function interrupted() { stopped = true; }

async function play(ctx) {
  stopped = false;
  const file = path.join(ctx.cwd, EDIT.file);
  const input = { file_path: file, old_string: EDIT.old, new_string: EDIT.new, replace_all: false };
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'text', text: OPENING }, { type: 'tool_use', id: toolId, name: 'Edit', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Edit', display_name: 'Edit', input, tool_use_id: toolId, description: path.basename(file),
    permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  if (process.env.CLAUDE_STAND_IN_LOG) fs.appendFileSync(process.env.CLAUDE_STAND_IN_LOG, `${JSON.stringify({ pid: process.pid, answered: answer })}\n`);
  if (answer && answer.behavior === 'allow') {
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(EDIT.old, EDIT.new));
    ctx.result(toolId, `The file ${file} has been updated successfully.`, { filePath: file, oldString: EDIT.old, newString: EDIT.new, structuredPatch: [], userModified: false, replaceAll: false });
    ctx.end('');
    return;
  }
  const ended = stopped ? { call_ended: 'stopped_before_run' } : answer && answer.decisionClassification === 'user_reject' ? { call_ended: 'refused' } : {};
  const said = answer && typeof answer.message === 'string' && answer.message.startsWith(REASON) ? answer.message : DECLINE;
  const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: said, is_error: true }] };
  ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base(), tool_use_result: 'User rejected tool use',
    tool_result_meta: [{ id: toolId, non_execution_kind: 'user-rejected', ...ended }] });
  ctx.keep({ type: 'user', message, toolUseResult: 'User rejected tool use', toolDenialKind: 'user-rejected', toolDenialBeforeRun: true,
    ...(ended.call_ended ? { toolCallEnded: ended.call_ended } : {}) });
  const note = { role: 'user', content: [{ type: 'text', text: INTERRUPT }] };
  ctx.out({ type: 'user', message: note, parent_tool_use_id: null, ...ctx.base() });
  ctx.keep({ type: 'user', message: note });
  ctx.end('', { subtype: 'error_during_execution', is_error: true, stop_reason: 'tool_use', terminal_reason: 'aborted_tools' });
}

module.exports = { play, interrupted, EDIT, OPENING };
