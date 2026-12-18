// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-ask-always]`, for the window test of
   the question card's second answer, "Yes, and don't ask again" (lib/claude-ask-always.js): the model asks
   ASK.questions with AskUserQuestion, its can_use_tool request suggesting UNNAMED (../claude-stand-in.js), or no update
   at all when the words after the tag say `none`, as the program's own questions have none; it ends the turn with a
   line that says what the program was told, toldLine(): the behaviour, the answers and the permission updates, as JSON.
   */
const { UNNAMED } = require('../claude-stand-in');

const ASK = Object.freeze({
  questions: [
    { question: 'Which branch?', header: 'Branch', multiSelect: false, options: [{ label: 'main', description: 'Everything merged so far' }, { label: 'release', description: 'Only the fixes picked for it' }] },
  ],
});
const TOLD = 'Told: ';

/* The line that ends the turn for response `r` of the can_use_tool request. */
function toldLine(r) {
  const allowed = !!r && r.behavior === 'allow';
  const answers = allowed && r.updatedInput && r.updatedInput.answers ? r.updatedInput.answers : null;
  return `${TOLD}${JSON.stringify({ behavior: r ? r.behavior : null, answers, updatedPermissions: allowed && r.updatedPermissions ? r.updatedPermissions : null })}`;
}

async function play(ctx, words) {
  const none = /\bnone\b/.test(String(words || ''));
  ctx.answer([{ type: 'text', text: 'One question first.' }], 'tool_use');
  const toolId = ctx.id('toolu');
  const input = { questions: ASK.questions };
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'AskUserQuestion', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input, tool_use_id: toolId, permission_suggestions: none ? null : UNNAMED });
  const allowed = !!answer && answer.behavior === 'allow';
  const answers = allowed && answer.updatedInput && answer.updatedInput.answers ? answer.updatedInput.answers : null;
  if (allowed) {
    const content = answers ? `User has answered your questions: ${Object.entries(answers).map(([k, v]) => `"${k}"="${v}"`).join(', ')}.` : 'The user did not answer the questions.';
    ctx.result(toolId, content, { questions: ASK.questions, answers: answers || {} });
  } else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: 'The user refused this call.', is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
  const last = toldLine(answer);
  ctx.answer([{ type: 'text', text: `\`${last}\`` }], 'end_turn');
  ctx.end(last);
}

module.exports = { play, ASK, TOLD, toldLine };
