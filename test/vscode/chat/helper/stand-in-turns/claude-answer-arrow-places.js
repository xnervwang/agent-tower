// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-answer-arrow-places]`, for the window
   test of when the second answer of a Claude Code request card ends in its arrow (lib/claude-answer-arrow-places.js).
   The model asks to run two commands with Bash, one after the other. For the first it suggests a rule for the command
   in the project's local settings, a grant the user may keep in any of the places Claude Code offers; for the second
   only a switch to plan mode for this session, a grant with no place to choose. Each call gives no output once allowed
   and is refused otherwise; the turn then ends. */
const { DECLINED } = require('../claude-stand-in');
const ARROW = Object.freeze({
  choice: { command: 'ls arrow-a1', description: 'List the first folder', rule: 'ls arrow-a1' },
  fixed: { command: 'ls arrow-b2', description: 'List the second folder', mode: 'plan' },
  done: 'Asked twice.',
});

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will list both folders.' }], 'tool_use');
  for (const [call, suggestions] of [
    [ARROW.choice, [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: ARROW.choice.rule }], behavior: 'allow', destination: 'localSettings' }]],
    [ARROW.fixed, [{ type: 'setMode', mode: ARROW.fixed.mode, destination: 'session' }]],
  ]) {
    const toolId = ctx.id('toolu');
    const input = { command: call.command, description: call.description };
    ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input }], 'tool_use');
    const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', display_name: 'Bash', input, tool_use_id: toolId, description: call.description,
      permission_suggestions: suggestions });
    if (answer && answer.behavior === 'allow') ctx.result(toolId, '', { stdout: '', stderr: '', interrupted: false, isImage: false });
    else ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
  ctx.answer([{ type: 'text', text: ARROW.done }], 'end_turn');
  ctx.end(ARROW.done);
}

module.exports = { play, ARROW };
