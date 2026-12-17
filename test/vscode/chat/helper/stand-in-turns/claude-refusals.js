// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-refusals]`, for the window test of a
   refused shell call's box (lib/claude-refusal-line.js): the model runs each command of REFUSALS.calls with Bash, one
   after another, each short enough to take one row of its box. The program turns the first three down without asking,
   as Claude Code 2.1.348 does: a deny rule of the settings, a PreToolUse hook and Don't ask mode, each result an error
   in the program's words with its tool_result_meta (non_execution_kind permission-rule, refused_by and the decision);
   the last runs and fails with an exit code, as any command can. The turn ends with REFUSALS.done. */
const REFUSALS = Object.freeze({
  opening: 'I will run the four commands.',
  calls: Object.freeze([
    Object.freeze({ key: 'rule', command: 'mkdir -p notes/r1', description: 'Make notes/r1', refusedBy: 'rule',
      result: 'Permission to use Bash with command mkdir -p notes/r1 has been denied.', decision: { decision: 'reject', source: 'config', reason_type: 'subcommandResults' } }),
    Object.freeze({ key: 'hook', command: 'echo hooked', description: 'Print a word', refusedBy: 'hook',
      result: 'PreToolUse:Bash hook error: Notes are kept in another folder.', decision: { decision: 'reject', source: 'hook', reason_type: 'hook' } }),
    Object.freeze({ key: 'dontAsk', command: 'touch notes-d1.txt', description: 'Make notes-d1.txt', refusedBy: 'dont_ask',
      result: 'Permission to use Bash has been denied because Claude Code is running in don\'t ask mode.', decision: { decision: 'reject', source: 'config', reason_type: 'mode' } }),
    Object.freeze({ key: 'failed', command: 'ls missing', description: 'List a missing folder', refusedBy: '',
      result: 'Exit code 2\nls: cannot access \'missing\': No such file or directory' }),
  ]),
  done: 'REFUSALS-DONE',
});

async function play(ctx) {
  ctx.answer([{ type: 'text', text: REFUSALS.opening }], 'tool_use');
  for (const c of REFUSALS.calls) {
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name: 'Bash', input: { command: c.command, description: c.description } }], 'tool_use');
    const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: c.result, is_error: true }] };
    const meta = c.refusedBy ? [{ id, non_execution_kind: 'permission-rule', refused_by: c.refusedBy, permission_decision: c.decision }] : [];
    ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base(), tool_use_result: `Error: ${c.result}`, ...(meta.length ? { tool_result_meta: meta } : {}) });
    ctx.keep({ type: 'user', message, toolUseResult: `Error: ${c.result}` });
  }
  ctx.answer([{ type: 'text', text: REFUSALS.done }], 'end_turn');
  ctx.end(REFUSALS.done);
}

module.exports = { play, REFUSALS };
