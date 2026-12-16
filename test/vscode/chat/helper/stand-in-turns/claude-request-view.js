// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-request-view]`, for the window test of
   the view every request card is given (lib/claude-request-view.js). The model asks, the second once the first is
   answered:
   - to run, with Bash, VIEW.command: echo and a run of 3,000 letters into VIEW.file, a card with a command;
   - to WebFetch VIEW.url, an address 1,990 characters long, a card without one.
   An allowed call gives an empty result, a denied one the error the program gives a declined call; then the model
   replies VIEW.done. */
const VIEW = Object.freeze({
  file: 'notes/view-tall.txt',
  command: `echo ${'abcdefghij'.repeat(300)} > notes/view-tall.txt`,
  url: `https://example.com/${'klmnopqrst'.repeat(197)}`,
  done: 'Asked to run the command and to fetch the page.',
});
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

/* Asks to run `name` with `input` and waits for the answer; an allow gives the program's account `done`. */
async function asks(ctx, name, input, extra, done) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: name, display_name: name, input, tool_use_id: toolId, ...extra });
  if (answer && answer.behavior === 'allow') ctx.result(toolId, '', done);
  else ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
}

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will run a command and fetch a page.' }], 'tool_use');
  await asks(ctx, 'Bash', { command: VIEW.command, description: 'Write a long run of letters' }, { description: 'Write a long run of letters' },
    { stdout: '', stderr: '', interrupted: false, isImage: false });
  await asks(ctx, 'WebFetch', { url: VIEW.url, prompt: 'What does the page say?' }, {},
    { bytes: 0, code: 200, codeText: 'OK', result: '', durationMs: 1, url: VIEW.url });
  ctx.answer([{ type: 'text', text: VIEW.done }], 'end_turn');
  ctx.end(VIEW.done);
}

module.exports = { play, VIEW, DONE: VIEW.done };
