// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-ask-long]`, for the window tests of
   the question card's room and of where it stands once it goes to another question (lib/claude-ask-room.js,
   lib/claude-ask-switch-scroll.js): the model asks the two questions of ASK.questions with AskUserQuestion, each long
   enough for the card over the message box to scroll, waits for the answers and ends the turn with ASK.done, or with
   ASK.refused when the card is cancelled. Words after the tag that start with `lines=N` make each question N lines of
   filler long instead of LINES, as askOf(N) gives them. */

/* How many lines of filler each question has unless the message asks for another number. */
const LINES = 60;

/* The words of question `name`: `n` numbered lines of filler, then what it asks. */
const words = (name, n = LINES) => `${Array.from({ length: n }, (_, i) => `${name} line ${String(i + 1).padStart(2, '0')}: filler text for a layout check.`).join(' ')} Which one do you pick?`;
/* Four answers of question `name`, each with a description that wraps. */
const answers = (name) => ['one', 'two', 'three', 'four'].map((n) => ({
  label: `${name} ${n}`,
  description: `The ${n} choice of ${name}, with a description long enough to wrap onto a second line in a narrow card and then some more words.`,
}));

/* The turn's two questions, each `n` lines of filler long, and the words it ends with. */
const askOf = (n = LINES) => Object.freeze({
  questions: [
    { question: words('Alpha', n), header: 'Alpha', multiSelect: false, options: answers('Alpha') },
    { question: words('Beta', n), header: 'Beta', multiSelect: false, options: answers('Beta') },
  ],
  done: 'Both long ones answered.',
  refused: 'No answers to the long ones.',
});
const ASK = askOf();

async function play(ctx, said) {
  const m = /^lines=(\d{1,3})\b/.exec(String(said || ''));
  const ask = m ? askOf(Number(m[1])) : ASK;
  ctx.answer([{ type: 'text', text: 'Two long questions first.' }], 'tool_use');
  const toolId = ctx.id('toolu');
  const input = { questions: ask.questions };
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'AskUserQuestion', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input, tool_use_id: toolId });
  const picked = answer && answer.behavior === 'allow' && answer.updatedInput && answer.updatedInput.answers ? answer.updatedInput.answers : null;
  if (picked) {
    const content = `User has answered your questions: ${Object.entries(picked).map(([k, v]) => `"${k}"="${v}"`).join(', ')}. You can now continue with the user's answers in mind.`;
    ctx.result(toolId, content, { questions: ask.questions, answers: picked });
  } else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: 'The user refused this call.', is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
  const last = picked ? ask.done : ask.refused;
  ctx.answer([{ type: 'text', text: last }], 'end_turn');
  ctx.end(last);
}

module.exports = { play, ASK, askOf, LINES };
