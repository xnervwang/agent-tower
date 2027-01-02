// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-ask-words]`, for the window test of
   the question card's parts (lib/claude-ask-card-parts.js): the model asks with AskUserQuestion three times in a row,
   waiting for each answer: first the four questions of WORDS, whose words are short, of middle length, in two
   paragraphs and long; then the one short question of ONE; then the one question of TALL, whose words are long enough
   for the card over the message box to scroll in a window of 1440 by 900, however narrow the system's font sets them
   (macOS's font sets 60 such lines short enough for the card to fit). It ends the turn with DONE, or with REFUSED
   once a card is cancelled. */
const { DECLINED } = require('../claude-stand-in');

const WORDS = Object.freeze([
  { question: 'Which size?', header: 'Short', multiSelect: false, options: [{ label: 'Small', description: 'The small one' }, { label: 'Large', description: 'The large one' }] },
  { question: 'When the export finishes we can either keep the staging folder for a day so you can look at it, or remove it straight away; which do you want?',
    header: 'Mid', multiSelect: false, options: [{ label: 'Keep', description: 'Keep it a day' }, { label: 'Remove', description: 'Remove it now' }] },
  { question: 'The build writes its logs next to the package, and the old ones are kept until the next clean.\n\nShould the logs go somewhere else?',
    header: 'Two', multiSelect: false, options: [{ label: 'Yes', description: 'Somewhere else' }, { label: 'No', description: 'Where they are' }] },
  { question: 'The report lists every table the export touched, the number of rows each one had at the start and at the end, how long each one took, which worker did it, and whether any of its pages had to be read again because the first read came back short, so it can get long when there are many tables in the database. Do you want it?',
    header: 'Long', multiSelect: false, options: [{ label: 'Yes', description: 'Write the report' }, { label: 'No', description: 'Skip the report' }] },
]);
const ONE = Object.freeze([
  { question: 'Which city should the test cluster run in?', header: 'City', multiSelect: false, options: [{ label: 'Seattle', description: 'The home region' }, { label: 'Dublin', description: 'Outside the United States' }] },
]);
/* 160 numbered lines of filler, then what it asks. */
const TALL = Object.freeze([
  { question: `${Array.from({ length: 160 }, (_, i) => `Line ${String(i + 1).padStart(2, '0')}: filler text for a layout check.`).join(' ')} Which one do you pick?`,
    header: 'Tall', multiSelect: false, options: [{ label: 'First', description: 'The first one' }, { label: 'Second', description: 'The second one' }] },
]);
const DONE = 'All three asked.';
const REFUSED = 'A question was cancelled.';

/* Asks `questions`; the answers, or null when the card was cancelled. */
async function ask(ctx, questions) {
  const toolId = ctx.id('toolu');
  const input = { questions };
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'AskUserQuestion', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input, tool_use_id: toolId });
  const answers = answer && answer.behavior === 'allow' && answer.updatedInput && answer.updatedInput.answers ? answer.updatedInput.answers : null;
  if (answers) {
    const content = `User has answered your questions: ${Object.entries(answers).map(([k, v]) => `"${k}"="${v}"`).join(', ')}. You can now continue with the user's answers in mind.`;
    ctx.result(toolId, content, { questions, answers });
  } else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
  return answers;
}

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'Some questions first.' }], 'tool_use');
  let last = DONE;
  for (const questions of [WORDS, ONE, TALL]) {
    if (!(await ask(ctx, questions))) { last = REFUSED; break; }
  }
  ctx.answer([{ type: 'text', text: last }], 'end_turn');
  ctx.end(last);
}

module.exports = { play, WORDS, ONE, TALL, DONE, REFUSED };
