// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-agent-declined]`, used by the window
 * test of a declined subagent on a Claude Code page (lib/claude-agent-declined.js): the model calls Agent, whose call
 * fails of itself (the subagent ran out of turns), then calls Agent again, and the user declines that call, then a
 * third time, and the user stops that call; the model then ends its turn. Each call's result is an error, as Claude
 * Code 2.1.352 sends it and keeps it in the transcript: the declined one with the program's account
 * "User rejected tool use" and its tool_result_meta entry saying the user refused it, with the decision that refused it
 * (permission_decision, permissionDecision in the transcript). The ids and words are made up.
 */
const RUN = Object.freeze({
  failing: Object.freeze({ description: 'Check the other readers', prompt: 'Find each place that reads a whole file at once.', subagent_type: 'general-purpose' }),
  failed: 'Agent stopped: the subagent ran out of turns',
  declined: Object.freeze({ description: 'Look through the tests', prompt: 'Find each test that reads a whole file at once.', subagent_type: 'general-purpose' }),
  refusal: 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.',
  stopping: Object.freeze({ description: 'Count the readers', prompt: 'Count each place that reads a whole file at once.', subagent_type: 'general-purpose' }),
  stopped: '[Request interrupted by user for tool use]',
  closing: 'One subagent failed, you declined one and stopped one.',
});

/* The error result of call `toolId`, `refused` when the user declined it, as the program sends it and keeps it. */
function errorResult(ctx, toolId, text, refused) {
  const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: text, is_error: true }] };
  const account = refused ? 'User rejected tool use' : `Error: ${text}`;
  const meta = refused ? { tool_result_meta: [{ id: toolId, non_execution_kind: 'user-rejected', call_ended: 'refused', permission_decision: { decision: 'reject', source: 'user_reject' } }] } : {};
  ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base(), tool_use_result: account, ...meta });
  ctx.keep({ type: 'user', message, toolUseResult: account,
    ...(refused ? { toolDenialKind: 'user-rejected', toolCallEnded: 'refused', permissionDecision: { decision: 'reject', source: 'user_reject' } } : {}) });
}

async function play(ctx) {
  const failing = ctx.id('toolu'), declined = ctx.id('toolu'), stopping = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: failing, name: 'Agent', input: RUN.failing }], 'tool_use');
  errorResult(ctx, failing, RUN.failed, false);
  ctx.answer([{ type: 'tool_use', id: declined, name: 'Agent', input: RUN.declined }], 'tool_use');
  errorResult(ctx, declined, RUN.refusal, true);
  ctx.answer([{ type: 'tool_use', id: stopping, name: 'Agent', input: RUN.stopping }], 'tool_use');
  errorResult(ctx, stopping, RUN.stopped, false);
  ctx.answer([{ type: 'text', text: RUN.closing }], 'end_turn');
  ctx.end(RUN.closing);
}

module.exports = { play, RUN };
