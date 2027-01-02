// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-command-desc]`, for the window test of
   the line under a command that says what it does (lib/claude-command-desc.js). The model asks, one after the other and
   each waiting for its answer, to run DESC.short with Bash, said in a few words, and then DESC.long, said in words that
   take more than one line of a narrow card. Each allowed command answers with no output; then the turn ends. */
const { DECLINED } = require('../claude-stand-in');
const DESC = Object.freeze({
  short: { command: 'ls notes', description: 'List the notes folder' },
  long: { command: 'wc -l notes/a.txt notes/b.txt', description: 'Count the lines of the two notes files in the notes folder and print a total line after them' },
  done: 'Asked to run two commands.',
});

/* Asks to run `cmd` with Bash and resolves whether it was allowed. */
async function asks(ctx, cmd) {
  const toolId = ctx.id('toolu');
  const input = { command: cmd.command, description: cmd.description };
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input, tool_use_id: toolId, display_name: 'Bash', description: cmd.description });
  if (answer && answer.behavior === 'allow') ctx.result(toolId, '', { stdout: '', stderr: '', interrupted: false, isImage: false });
  else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
}

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will run two commands.' }], 'tool_use');
  await asks(ctx, DESC.short);
  await asks(ctx, DESC.long);
  ctx.answer([{ type: 'text', text: DESC.done }], 'end_turn');
  ctx.end(DESC.done);
}

module.exports = { play, DESC };
