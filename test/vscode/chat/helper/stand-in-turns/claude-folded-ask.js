// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-folded-ask]`, for the window test of
   a Claude Code question's card folded to its headers (lib/claude-folded-ask.js). The model asks ASK.one with
   AskUserQuestion, one question under the header "Rates", and waits for its answer, then asks ASK.two, two questions
   on one card, and waits again. Answered questions come back as the call's result, a cancelled card as the error the
   program gives a declined call. Then the turn ends with ASK.done. */
const ASK = Object.freeze({
  one: Object.freeze([{ question: 'Which rate file comes next?', header: 'Rates', multiSelect: false,
    options: [{ label: 'new_rates.py', description: 'The file just written' }, { label: 'old_rates.py', description: 'The one kept from last year' }] }]),
  two: Object.freeze([
    { question: 'Which region goes first?', header: 'Region', multiSelect: false,
      options: [{ label: 'North', description: 'The northern offices' }, { label: 'South', description: 'The southern offices' }] },
    { question: 'Which currency is the base?', header: 'Currency', multiSelect: false,
      options: [{ label: 'Euro', description: 'Rates against the euro' }, { label: 'Dollar', description: 'Rates against the dollar' }] },
  ]),
  done: 'The rate questions are settled.',
});
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will ask about the rates first, then about the region and the currency.' }], 'tool_use');
  for (const questions of [ASK.one, ASK.two]) {
    const id = ctx.id('toolu');
    const input = { questions };
    ctx.answer([{ type: 'tool_use', id, name: 'AskUserQuestion', input }], 'tool_use');
    const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input, tool_use_id: id });
    const answers = answer && answer.behavior === 'allow' && answer.updatedInput && answer.updatedInput.answers && typeof answer.updatedInput.answers === 'object' ? answer.updatedInput.answers : null;
    if (answers) {
      const content = `User has answered your questions: ${Object.entries(answers).map(([q, a]) => `"${q}"="${a}"`).join(', ')}. You can now continue with the user's answers in mind.`;
      ctx.result(id, content, { questions, answers });
    } else {
      ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
    }
  }
  ctx.answer([{ type: 'text', text: ASK.done }], 'end_turn');
  ctx.end(ASK.done);
}

module.exports = { play, ASK };
