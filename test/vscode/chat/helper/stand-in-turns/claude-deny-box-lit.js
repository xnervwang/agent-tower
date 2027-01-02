// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-deny-box-lit]`, for the window test
   of the request card's box for other words lit as its fourth answer (lib/claude-deny-box-lit.js). The model asks to
   call the editor's getDiagnostics tool (LIT.tool) with no arguments, waits for the answer and ends the turn saying
   what the answer was (said): allowed, denied with the words it carried, or denied as the turn was stopped. */
const { DECLINED } = require('../claude-stand-in');
const LIT = Object.freeze({
  tool: 'mcp__claude-vscode__getDiagnostics',
  opening: 'I will read the problems of the editor.',
  done: 'The request was answered:',
});

/* What the turn says of `answer`, the engine's answer to its request. */
function said(answer) {
  if (!answer || answer.error) return 'no answer';
  if (answer.behavior === 'allow') return 'allowed';
  if (answer.interrupt) return 'denied as the turn stopped';
  return `denied with the words ${JSON.stringify(String(answer.message || ''))}`;
}

async function play(ctx) {
  ctx.answer([{ type: 'text', text: LIT.opening }], 'tool_use');
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name: LIT.tool, input: {} }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: LIT.tool, input: {}, tool_use_id: toolId,
    permission_suggestions: [{ type: 'addRules', rules: [{ toolName: LIT.tool }], behavior: 'allow', destination: 'localSettings' }] });
  if (answer && answer.behavior === 'allow') ctx.result(toolId, [{ type: 'text', text: '[]' }], [{ type: 'text', text: '[]' }]);
  else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
  const words = `${LIT.done} ${said(answer)}.`;
  ctx.answer([{ type: 'text', text: words }], 'end_turn');
  ctx.end(words);
}

module.exports = { play, LIT, said };
