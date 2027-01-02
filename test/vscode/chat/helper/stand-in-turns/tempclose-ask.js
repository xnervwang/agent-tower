// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:tempclose-ask] bash` or
   `[turn:tempclose-ask] question`, for the window step of a temporary conversation closed while it waits
   (lib/temp-close.js): the model asks to run a Bash command, or asks a question with AskUserQuestion, waits for
   the answer and ends the turn with a line that says whether the tool call was allowed. */
const { DECLINED } = require('../claude-stand-in');
const QUESTION = Object.freeze({ question: 'Which branch?', header: 'Branch', multiSelect: false,
  options: [{ label: 'main', description: 'Everything merged so far' }, { label: 'release', description: 'Only the fixes picked for it' }] });

async function play(ctx, words) {
  const asks = /question/.test(String(words || ''));
  ctx.answer([{ type: 'text', text: asks ? 'One question first.' : 'One command first.' }], 'tool_use');
  const toolId = ctx.id('toolu');
  const name = asks ? 'AskUserQuestion' : 'Bash';
  const input = asks ? { questions: [QUESTION] } : { command: 'echo tempclose', description: 'Print a word' };
  ctx.answer([{ type: 'tool_use', id: toolId, name, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: name, input, tool_use_id: toolId });
  const allowed = !!answer && answer.behavior === 'allow';
  if (allowed) ctx.result(toolId, asks ? 'User has answered your questions.' : 'tempclose', asks ? { questions: [QUESTION], answers: (answer.updatedInput || {}).answers || {} } : undefined);
  else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
  const last = allowed ? 'Allowed and done.' : 'Refused.';
  ctx.answer([{ type: 'text', text: last }], 'end_turn');
  ctx.end(last);
}

module.exports = { play };
