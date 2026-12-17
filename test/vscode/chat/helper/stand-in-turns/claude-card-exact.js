// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-card-exact]`, used by the window test
   of a Claude Code request card standing exactly 6px above the message box, an MCP tool's grant named "this tool",
   and a folded question card's fold button at its row's end (lib/claude-card-exact.js). The model asks to call an MCP
   tool (EXACT.tool), suggesting a rule for the whole tool in the project's local settings as Claude Code does, and
   waits for the answer. Then it asks EXACT.one, a single question, with AskUserQuestion, and then EXACT.two, two
   questions on one card, waiting for the answer each time. An allowed call gives its entry's number, an answered
   question comes back as the call's result, and a refused call or a cancelled card gets the error the program gives a
   declined call. The turn then ends with EXACT.done. */
const EXACT = Object.freeze({
  tool: 'mcp__ledger__add_entry',
  input: Object.freeze({ account: 'Office rent', amount: 1200 }),
  one: Object.freeze([{ question: 'Which ledger takes the entry?', header: 'Ledger', multiSelect: false,
    options: [{ label: 'Main', description: 'The ledger of the whole office' }, { label: 'Branch', description: 'The ledger of the branch' }] }]),
  two: Object.freeze([
    { question: 'Which month is it booked in?', header: 'Month', multiSelect: false,
      options: [{ label: 'March', description: 'This month' }, { label: 'April', description: 'Next month' }] },
    { question: 'Which currency is it in?', header: 'Currency', multiSelect: false,
      options: [{ label: 'Euro', description: 'Booked in euros' }, { label: 'Dollar', description: 'Booked in dollars' }] },
  ]),
  done: 'The ledger entry is settled.',
});
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

const declined = (ctx, id) => ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: DECLINE, is_error: true }] },
  parent_tool_use_id: null, ...ctx.base() });

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will add the entry to the ledger, then ask where it goes.' }], 'tool_use');
  const callId = ctx.id('toolu');
  const input = { ...EXACT.input };
  ctx.answer([{ type: 'tool_use', id: callId, name: EXACT.tool, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: EXACT.tool, input, tool_use_id: callId,
    permission_suggestions: [{ type: 'addRules', rules: [{ toolName: EXACT.tool }], behavior: 'allow', destination: 'localSettings' }] });
  if (answer && answer.behavior === 'allow') ctx.result(callId, [{ type: 'text', text: 'Entry 17 added.' }], [{ type: 'text', text: 'Entry 17 added.' }]);
  else declined(ctx, callId);
  for (const questions of [EXACT.one, EXACT.two]) {
    const id = ctx.id('toolu');
    const asked = { questions };
    ctx.answer([{ type: 'tool_use', id, name: 'AskUserQuestion', input: asked }], 'tool_use');
    const reply = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input: asked, tool_use_id: id });
    const answers = reply && reply.behavior === 'allow' && reply.updatedInput && reply.updatedInput.answers && typeof reply.updatedInput.answers === 'object' ? reply.updatedInput.answers : null;
    if (answers) {
      const content = `User has answered your questions: ${Object.entries(answers).map(([q, a]) => `"${q}"="${a}"`).join(', ')}. You can now continue with the user's answers in mind.`;
      ctx.result(id, content, { questions, answers });
    } else declined(ctx, id);
  }
  ctx.answer([{ type: 'text', text: EXACT.done }], 'end_turn');
  ctx.end(EXACT.done);
}

module.exports = { play, EXACT };
