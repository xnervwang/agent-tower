// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-command-lifted]`, used by the window
   test of a Bash row above its permission request's card while the card is folded to its title
   (lib/claude-command-lifted.js). The model asks to run CMD, a one-line command whose hyphenated words wrap in the
   panel's pieces, and waits for the answer. If the call is allowed it gets its output; if it is denied it gets the
   error the program gives a declined call. The model then replies DONE. */
const CMD = 'python3 -c "print(\'alpha-beta-gamma-delta-epsilon-zeta-eta-theta-iota-kappa-lambda-mu-nu-xi-omicron-pi-rho-sigma-tau-upsilon-1\'); print(\'two\')"';
const DONE = 'The two lines were not printed.';
/* The call's description, which its row's head shows. */
const WHAT = 'Print two test lines';
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

async function play(ctx) {
  const input = { command: CMD, description: WHAT };
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'text', text: 'I will print the two lines.' }], 'tool_use');
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', display_name: 'Bash', input, tool_use_id: toolId, description: input.description });
  if (answer && answer.behavior === 'allow') {
    const out = 'alpha-beta-gamma-delta-epsilon-zeta-eta-theta-iota-kappa-lambda-mu-nu-xi-omicron-pi-rho-sigma-tau-upsilon-1\ntwo';
    ctx.result(toolId, out, { stdout: out, stderr: '', interrupted: false, isImage: false });
  } else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
  }
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, CMD, DONE, WHAT };
