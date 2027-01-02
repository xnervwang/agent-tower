// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-hc-answer-gap]`, for the window test of
   the space between a request card's answers (lib/claude-hc-answer-gap.js). The model asks to run GAP.command with Bash,
   and once that is answered presents GAP.plan with ExitPlanMode, each waiting for its answer. An allowed command answers
   with no output, an accepted plan with the words Claude Code answers one with; then the turn ends. */
const { DECLINED } = require('../claude-stand-in');
const GAP = Object.freeze({
  command: { command: 'ls notes', description: 'List the notes folder' },
  plan: '# Tidy the notes\n\nList the notes folder and sort its files by name.\n',
  done: 'Asked to run a command and presented a plan.',
});

/* The tool_result of call `toolId` refused. */
const refused = (ctx, toolId) => ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
  parent_tool_use_id: null, ...ctx.base() });

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will list the notes, then present a plan.' }], 'tool_use');
  const bashId = ctx.id('toolu');
  const input = { command: GAP.command.command, description: GAP.command.description };
  ctx.answer([{ type: 'tool_use', id: bashId, name: 'Bash', input }], 'tool_use');
  const ran = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input, tool_use_id: bashId, display_name: 'Bash', description: GAP.command.description });
  if (ran && ran.behavior === 'allow') ctx.result(bashId, '', { stdout: '', stderr: '', interrupted: false, isImage: false });
  else refused(ctx, bashId);

  const planId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: planId, name: 'ExitPlanMode', input: {} }], 'tool_use');
  const plan = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'ExitPlanMode', input: { plan: GAP.plan }, tool_use_id: planId });
  if (plan && plan.behavior === 'allow') ctx.result(planId, 'User has approved your plan. You can now start coding.', { plan: GAP.plan, isAgent: false });
  else refused(ctx, planId);
  ctx.answer([{ type: 'text', text: GAP.done }], 'end_turn');
  ctx.end(GAP.done);
}

module.exports = { play, GAP };
