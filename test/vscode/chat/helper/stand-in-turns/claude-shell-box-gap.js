// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-shell-box-gap]`, for the window test
   of where a shell call's box starts under its row (lib/claude-shell-box-gap.js). The model runs two Bash commands:
   GAP.plain as it asked for it, and GAP.changed, whose result says, as the program says of a command the user changed
   on its card before allowing it, that the call ran with input other than its own. Then the turn ends. */
const GAP = Object.freeze({
  plain: { command: 'echo plain-row', description: 'Print a word', output: 'plain-row' },
  changed: { command: "printf 'asked\\n'", description: 'Print another word', output: 'asked\nchanged' },
});
const OPENING = 'I will run two commands.';
const DONE = 'Both commands ran.';

async function play(ctx) {
  ctx.answer([{ type: 'text', text: OPENING }], 'tool_use');
  for (const which of ['plain', 'changed']) {
    const call = GAP[which];
    const toolId = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input: { command: call.command, description: call.description } }], 'tool_use');
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: call.output, is_error: false }] },
      parent_tool_use_id: null, ...ctx.base(), tool_use_result: { stdout: call.output, stderr: '', interrupted: false, isImage: false },
      ...(which === 'changed' ? { tool_result_meta: [{ id: toolId, input_changed: true }] } : {}) });
  }
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, GAP, OPENING, DONE };
