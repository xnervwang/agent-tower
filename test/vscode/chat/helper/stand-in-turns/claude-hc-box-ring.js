// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-hc-box-ring]`, for the window test of
   the ring round the request card's box for other words and round the question card's box for an answer of one's own
   while the focus is in them (lib/claude-hc-box-ring.js). The model asks to call the editor's getDiagnostics tool
   (RING.tool), whatever the answer then asks the one question of RING.questions with AskUserQuestion, and ends the turn
   with RING.done followed by the answer it was given, or with RING.refused when the question card is cancelled. */
const { DECLINED } = require('../claude-stand-in');
const RING = Object.freeze({
  tool: 'mcp__claude-vscode__getDiagnostics',
  questions: [
    { question: 'Which fruit?', header: 'Fruit', multiSelect: false, options: [{ label: 'Apple', description: 'A crisp one' }, { label: 'Banana', description: 'A soft one' }] },
  ],
  done: 'Answered:',
  refused: 'No answer.',
});

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will read the problems of the editor.' }], 'tool_use');
  const callId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: callId, name: RING.tool, input: {} }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: RING.tool, input: {}, tool_use_id: callId });
  if (answer && answer.behavior === 'allow') ctx.result(callId, [{ type: 'text', text: '[]' }], [{ type: 'text', text: '[]' }]);
  else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: callId, content: DECLINED, is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }

  ctx.answer([{ type: 'text', text: 'One question next.' }], 'tool_use');
  const askId = ctx.id('toolu');
  const input = { questions: RING.questions };
  ctx.answer([{ type: 'tool_use', id: askId, name: 'AskUserQuestion', input }], 'tool_use');
  const reply = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input, tool_use_id: askId });
  const answers = reply && reply.behavior === 'allow' && reply.updatedInput && reply.updatedInput.answers ? reply.updatedInput.answers : null;
  if (answers) {
    const content = `User has answered your questions: ${Object.entries(answers).map(([k, v]) => `"${k}"="${v}"`).join(', ')}. You can now continue with the user's answers in mind.`;
    ctx.result(askId, content, { questions: RING.questions, answers });
  } else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: askId, content: DECLINED, is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
  const last = answers ? `${RING.done} ${Object.values(answers).join(', ')}` : RING.refused;
  ctx.answer([{ type: 'text', text: last }], 'end_turn');
  ctx.end(last);
}

module.exports = { play, RING };
