// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-ask-three]`, for the window test of
   the question card's keys and folding (lib/claude-ask-keys-fold.js): the model asks the three questions of
   ASK.questions with AskUserQuestion, the second of several answers, waits for the answers and ends the turn with
   ASK.done followed by the answers as they came, or with ASK.refused when the card is cancelled. */
const { DECLINED } = require('../claude-stand-in');
const ASK = Object.freeze({
  questions: [
    { question: 'Which drink would you like?', header: 'Drink', multiSelect: false, options: [{ label: 'Tea', description: 'Hot leaf drink' }, { label: 'Coffee', description: 'Roasted beans' }] },
    { question: 'Which sides would you like?', header: 'Sides', multiSelect: true, options: [{ label: 'Chips', description: 'Fried potato' }, { label: 'Salad', description: 'Green leaves' }, { label: 'Bread', description: 'Baked dough' }] },
    { question: 'Which color do you like?', header: 'Color', multiSelect: false, options: [{ label: 'Red', description: 'Warm' }, { label: 'Blue', description: 'Cool' }] },
  ],
  done: 'Three answered:',
  refused: 'No answers to the three.',
});

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'Three questions first.' }], 'tool_use');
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
  const last = answers ? `${ASK.done} ${ASK.questions.map((q) => `${q.header}=[${answers[q.question] || ''}]`).join(' ')}` : ASK.refused;
  ctx.answer([{ type: 'text', text: last }], 'end_turn');
  ctx.end(last);
}

module.exports = { play, ASK };
