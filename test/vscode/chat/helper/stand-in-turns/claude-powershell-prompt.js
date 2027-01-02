// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-powershell-prompt]`, for the window
   test of the prompt before a command on a request card (lib/claude-powershell-prompt.js). The model asks to run
   PROMPT.powershell with PowerShell and waits for the answer, then asks to run PROMPT.bash with Bash and waits again;
   each allowed call gives PROMPT.output, a refused one says so. Then it ends the turn. */
const { DECLINED } = require('../claude-stand-in');
const PROMPT = Object.freeze({
  powershell: 'Get-ChildItem -Path notes -Filter *.md | Select-Object -ExpandProperty Name',
  powershellDescription: 'List the notes with PowerShell',
  bash: 'ls notes',
  bashDescription: 'List the notes with bash',
  output: 'alpha.md\nbeta.md',
  done: 'Asked to run two commands.',
});

/* Asks to run `command` with `tool`, and gives the call its result once the answer comes. */
async function run(ctx, tool, command, description) {
  const toolId = ctx.id('toolu');
  const input = { command, description };
  ctx.answer([{ type: 'tool_use', id: toolId, name: tool, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: tool, input, tool_use_id: toolId, display_name: tool, description });
  if (answer && answer.behavior === 'allow') ctx.result(toolId, PROMPT.output, { stdout: PROMPT.output, stderr: '', interrupted: false, isImage: false });
  else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
}

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will list the notes twice.' }], 'tool_use');
  await run(ctx, 'PowerShell', PROMPT.powershell, PROMPT.powershellDescription);
  await run(ctx, 'Bash', PROMPT.bash, PROMPT.bashDescription);
  ctx.answer([{ type: 'text', text: PROMPT.done }], 'end_turn');
  ctx.end(PROMPT.done);
}

module.exports = { play, PROMPT };
