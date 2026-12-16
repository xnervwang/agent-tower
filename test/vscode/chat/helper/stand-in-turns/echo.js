// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:echo] <words>`: the model answers with the
   words, or, for words that begin with "ask ", first asks the engine to approve a Bash call running the rest and then
   says what the answer was. */
async function play(ctx, words) {
  if (!words.startsWith('ask ')) {
    ctx.answer([{ type: 'text', text: words }], 'end_turn');
    ctx.end(words);
    return;
  }
  const command = words.slice(4);
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input: { command } }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input: { command }, tool_use_id: toolId });
  const allowed = !!answer && answer.behavior === 'allow';
  ctx.result(toolId, allowed ? 'ran' : 'refused', { stdout: allowed ? 'ran' : '', stderr: '', interrupted: false, isImage: false });
  const said = allowed ? 'Allowed.' : 'Refused.';
  ctx.answer([{ type: 'text', text: said }], 'end_turn');
  ctx.end(said);
}

module.exports = { play };
