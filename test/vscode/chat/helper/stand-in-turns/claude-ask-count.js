// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-ask-count]`, for the window test of
   the question card's answered count (lib/claude-ask-count.js): the model asks the two questions of ASK.questions with
   AskUserQuestion, waits for the answers and ends the turn with ASK.done; when the card is cancelled, the turn stops
   there if the refusal says to interrupt it, and ends with ASK.refused if it does not. */
const { DECLINED } = require('../claude-stand-in');
const ASK = Object.freeze({
  questions: [
    { question: 'Which drink?', header: 'Drink', multiSelect: false, options: [{ label: 'Tea', description: 'Hot leaf tea' }, { label: 'Coffee', description: 'Brewed coffee' }] },
    { question: 'Which colour?', header: 'Color', multiSelect: false, options: [{ label: 'Red', description: 'Warm' }, { label: 'Blue', description: 'Cool' }] },
  ],
  done: 'Both answered.',
  refused: 'No answers.',
});

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'Two questions first.' }], 'tool_use');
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
  /* Told to stop the turn with the refusal, as the page tells it when the card is cancelled, it stops as claude does:
     the interrupted line and an aborted end, no reply after it. */
  if (!answers && answer && answer.interrupt) {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] }, parent_tool_use_id: null, ...ctx.base() });
    ctx.end('', { subtype: 'error_during_execution', is_error: true, terminal_reason: 'aborted_tools' });
    return;
  }
  const last = answers ? ASK.done : ASK.refused;
  ctx.answer([{ type: 'text', text: last }], 'end_turn');
  ctx.end(last);
}

module.exports = { play, ASK };
