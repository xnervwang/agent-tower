// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-place-menu]`, for the window test of
   where the menu of places opens (lib/claude-place-menu.js). The model asks to run PLACE.command with Bash, offering a
   rule for it in the project's local settings, so that the second answer names a place the user can change and has the
   arrow that opens the menu of places; once it is answered the turn ends, a run answered with made-up words. */
const { DECLINED } = require('../claude-stand-in');
const PLACE = Object.freeze({
  command: 'mkdir -p menu/out && touch menu/out/ready.txt',
  description: 'Create the output folder and a marker file',
  rule: 'mkdir -p menu/out',
  done: 'Asked once.',
});

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will make the output folder.' }], 'tool_use');
  const toolId = ctx.id('toolu');
  const input = { command: PLACE.command, description: PLACE.description };
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input, tool_use_id: toolId, display_name: 'Bash', description: PLACE.description,
    permission_suggestions: [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: PLACE.rule }], behavior: 'allow', destination: 'localSettings' }] });
  if (answer && answer.behavior === 'allow') ctx.result(toolId, '', { stdout: '', stderr: '', interrupted: false, isImage: false });
  else ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base() });
  ctx.answer([{ type: 'text', text: PLACE.done }], 'end_turn');
  ctx.end(PLACE.done);
}

module.exports = { play, PLACE };
