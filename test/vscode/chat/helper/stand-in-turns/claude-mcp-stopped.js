// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-mcp-stopped]`, for the window test of
   the rows of a turn the user stopped by refusing a call (lib/claude-mcp-stopped.js). The model, without asking, Greps
   for STOP.pattern in STOP.folder (finding STOP.found), then asks to call a made-up MCP tool STOP.mcp with the
   arguments STOP.input. A deny gets the error the program returns for a call it did not run, with its
   tool_result_meta, and the turn ends the way the program ends a turn stopped by the user's answer: the message
   "[Request interrupted by user for tool use]" and a result whose terminal reason is aborted_tools, as Claude Code
   2.1.347 gives them. An allow gets STOP.result and the turn ends with STOP.done. Nothing is written to the disk. */
const path = require('path');

const STOP = Object.freeze({
  pattern: 'rate',
  folder: 'rates',
  found: Object.freeze(['rates/table.json']),
  mcp: 'mcp__rates__lookup_rate',
  input: Object.freeze({ category: 'groceries', month: '2026-11' }),
  result: 'category: groceries\nrate: 0.07',
  opening: 'I will look up the rate for groceries.',
  done: 'The rate is 0.07.',
});
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";
const INTERRUPT = '[Request interrupted by user for tool use]';

async function play(ctx) {
  const grep = ctx.id('toolu');
  const names = STOP.found.map((f) => path.join(ctx.cwd, f));
  ctx.answer([{ type: 'tool_use', id: grep, name: 'Grep', input: { pattern: STOP.pattern, path: path.join(ctx.cwd, STOP.folder) } }], 'tool_use');
  ctx.result(grep, `Found ${names.length} file${names.length === 1 ? '' : 's'}\n${names.join('\n')}`, { mode: 'files_with_matches', filenames: names, numFiles: names.length });
  const id = ctx.id('toolu');
  const input = { ...STOP.input };
  ctx.answer([{ type: 'text', text: STOP.opening }, { type: 'tool_use', id, name: STOP.mcp, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: STOP.mcp, display_name: STOP.mcp, input, tool_use_id: id });
  if (answer && answer.behavior === 'allow') {
    ctx.result(id, [{ type: 'text', text: STOP.result }]);
    ctx.answer([{ type: 'text', text: STOP.done }], 'end_turn');
    ctx.end(STOP.done);
    return;
  }
  const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: DECLINE, is_error: true }] };
  ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base(), tool_use_result: 'User rejected tool use',
    tool_result_meta: [{ id, non_execution_kind: 'user-rejected', ...(answer && answer.decisionClassification === 'user_reject' ? { call_ended: 'refused' } : {}) }] });
  ctx.keep({ type: 'user', message, toolUseResult: 'User rejected tool use', toolDenialKind: 'user-rejected', toolDenialBeforeRun: true });
  const note = { role: 'user', content: [{ type: 'text', text: INTERRUPT }] };
  ctx.out({ type: 'user', message: note, parent_tool_use_id: null, ...ctx.base() });
  ctx.keep({ type: 'user', message: note });
  ctx.end('', { subtype: 'error_during_execution', is_error: true, stop_reason: 'tool_use', terminal_reason: 'aborted_tools' });
}

module.exports = { play, STOP, DECLINE, INTERRUPT };
