// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-folded-dot]`, for the window test of
   the dot before the title of a card folded to it (lib/claude-folded-dot.js). The model asks, one after the other and
   each waiting for its answer, to Write DOT.short, a file with a short name, and DOT.long, one whose name is wider than
   the card, then asks DOT.question with AskUserQuestion. An allowed write writes the file and answers as the program
   does for a new file, a refused one is the error the program gives a declined call; the question's answers come back
   as the call's result. Then the turn ends with DOT.done. */
const fs = require('fs');
const path = require('path');

const DOT = Object.freeze({
  short: 'dot/new_rates.py',
  long: 'dot/rates_for_the_second_quarter_of_the_year_with_every_region_and_every_currency_listed.py',
  content: 'RATE_P = 1\nRATE_Q = 2\n',
  question: Object.freeze({ question: 'Which rate file comes next?', header: 'Rates', multiSelect: false,
    options: [{ label: 'new_rates.py', description: 'The file just written' }, { label: 'old_rates.py', description: 'The one kept from last year' }] }),
  done: 'The rates are settled.',
});
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

async function play(ctx) {
  const refused = (id, content = DECLINE) => ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base() });
  ctx.answer([{ type: 'text', text: 'I will write the two rate files and then ask which comes next.' }], 'tool_use');
  for (const rel of [DOT.short, DOT.long]) {
    const file = path.join(ctx.cwd, rel);
    const toolId = ctx.id('toolu');
    const input = { file_path: file, content: DOT.content };
    ctx.answer([{ type: 'tool_use', id: toolId, name: 'Write', input }], 'tool_use');
    const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Write', input, tool_use_id: toolId, display_name: 'Write', description: path.basename(file) });
    if (answer && answer.behavior === 'allow') {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, DOT.content);
      ctx.result(toolId, `File created successfully at: ${file}`, { type: 'create', filePath: file, content: DOT.content, structuredPatch: [], originalFile: null });
    } else refused(toolId);
  }
  const askId = ctx.id('toolu');
  const input = { questions: [DOT.question] };
  ctx.answer([{ type: 'tool_use', id: askId, name: 'AskUserQuestion', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input, tool_use_id: askId });
  const answers = answer && answer.behavior === 'allow' && answer.updatedInput && answer.updatedInput.answers && typeof answer.updatedInput.answers === 'object' ? answer.updatedInput.answers : null;
  if (answers) {
    const content = `User has answered your questions: ${Object.entries(answers).map(([q, a]) => `"${q}"="${a}"`).join(', ')}. You can now continue with the user's answers in mind.`;
    ctx.result(askId, content, { questions: input.questions, answers });
  } else refused(askId, String((answer && answer.message) || 'The user declined to answer.'));
  ctx.answer([{ type: 'text', text: DOT.done }], 'end_turn');
  ctx.end(DOT.done);
}

module.exports = { play, DOT };
