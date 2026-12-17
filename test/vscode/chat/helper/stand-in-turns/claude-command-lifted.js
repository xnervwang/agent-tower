// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-command-lifted]`, for the window test
   of a Bash row over its permission request's card folded to its title (lib/claude-command-lifted.js): the model asks
   to run CMD, a command of one line whose words with hyphens wrap in the panel's pieces, then LINES, a command of four
   lines two of which wrap, then SHORT, a command of one line too short to fold that still wraps, each call waiting for
   its answer. An allow gives the call its output; a deny is the error the program gives a declined call. The model
   then replies DONE. */
const CMD = 'python3 -c "print(\'alpha-beta-gamma-delta-epsilon-zeta-eta-theta-iota-kappa-lambda-mu-nu-xi-omicron-pi-rho-sigma-tau-upsilon-1\'); print(\'two\')"';
const LINES = [
  'python3 -c "print(\'alpha-beta-gamma-delta-epsilon-zeta-eta-theta-iota-kappa-lambda-mu-nu-xi-omicron-pi-rho-1\')"',
  'echo second-line-of-the-pair-that-wraps-in-a-narrow-box-and-keeps-going-on-and-on-to-the-end',
  'echo three',
  'echo four',
].join('\n');
const SHORT = 'python3 -c "print(\'alpha-beta-gamma-delta-epsilon-zeta-eta-theta-iota-kappa-lambda-mu\')"';
const DONE = 'The two lines were not printed.';
/* What the call says it does, as its row's head shows it. */
const WHAT = 'Print two test lines';
const WHAT_LINES = 'Print four test lines';
const WHAT_SHORT = 'Print one test line';
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

/* One Bash call of `command`, said to do `what`, asked for and answered; its output `out` once allowed. */
async function call(ctx, command, what, out) {
  const input = { command, description: what };
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', display_name: 'Bash', input, tool_use_id: toolId, description: what });
  if (answer && answer.behavior === 'allow') {
    ctx.result(toolId, out, { stdout: out, stderr: '', interrupted: false, isImage: false });
  } else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
  }
}

async function play(ctx) {
  const greek = 'alpha-beta-gamma-delta-epsilon-zeta-eta-theta-iota-kappa-lambda-mu';
  ctx.answer([{ type: 'text', text: 'I will print the two lines.' }], 'tool_use');
  await call(ctx, CMD, WHAT, `${greek}-nu-xi-omicron-pi-rho-sigma-tau-upsilon-1\ntwo`);
  await call(ctx, LINES, WHAT_LINES, `${greek}-nu-xi-omicron-pi-rho-1\nsecond-line-of-the-pair-that-wraps-in-a-narrow-box-and-keeps-going-on-and-on-to-the-end\nthree\nfour`);
  await call(ctx, SHORT, WHAT_SHORT, greek);
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, CMD, LINES, SHORT, DONE, WHAT, WHAT_LINES, WHAT_SHORT };
