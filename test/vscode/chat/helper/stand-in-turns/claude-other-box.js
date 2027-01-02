// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-other-box]`, for the window test of
   the question card's box for an answer of one's own (lib/claude-other-box.js): the model asks the one question of
   ASK.questions with AskUserQuestion, waits for the answer and ends the turn with ASK.done followed by the answer it was
   given, or with ASK.refused when the card is cancelled. */
const { DECLINED } = require('../claude-stand-in');
const ASK = Object.freeze({
  questions: [
    { question: 'Which fruit?', header: 'Fruit', multiSelect: false, options: [{ label: 'Apple', description: 'A crisp one' }, { label: 'Banana', description: 'A soft one' }] },
  ],
  done: 'Answered:',
  refused: 'No answer.',
});

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'One question first.' }], 'tool_use');
  const toolId = ctx.id('toolu');
  const input = { questions: ASK.questions };
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'AskUserQuestion', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input, tool_use_id: toolId });
  const answers = answer && answer.behavior === 'allow' && answer.updatedInput && answer.updatedInput.answers ? answer.updatedInput.answers : null;
  if (answers) {
    const content = `User has answered your questions: ${Object.entries(answers).map(([k, v]) => `"${k}"="${v}"`).join(', ')}. You can now continue with the user's answers in mind.`;
    ctx.result(toolId, content, { questions: ASK.questions, answers });
  } else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
  const last = answers ? `${ASK.done} ${Object.values(answers).join(', ')}` : ASK.refused;
  ctx.answer([{ type: 'text', text: last }], 'end_turn');
  ctx.end(last);
}

module.exports = { play, ASK };
