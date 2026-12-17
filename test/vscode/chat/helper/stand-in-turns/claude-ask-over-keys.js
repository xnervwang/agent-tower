// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-ask-over-keys]`, for the window test
   of the keys the message box hands to a Claude Code question's card over it (lib/claude-ask-over-keys.js). The model
   asks KEYS.first with AskUserQuestion once the test has made KEYS.go in the program's folder, so that the message box
   is as the test left it when the question comes in; once it is answered and the test has made KEYS.again, it asks
   KEYS.second. An answered question comes back as the call's result, a cancelled one as the error the program gives a
   declined call, which ends the turn; otherwise the model replies KEYS.done. */
const fs = require('fs');
const path = require('path');

const KEYS = Object.freeze({
  first: Object.freeze([{ question: 'Which list goes first?', header: 'Lists', multiSelect: false,
    options: [{ label: 'Short list', description: 'The one with three rows' }, { label: 'Long list', description: 'The one with ten rows' }] }]),
  second: Object.freeze([{ question: 'Which colour is the base?', header: 'Colours', multiSelect: false,
    options: [{ label: 'Red', description: 'The warm one' }, { label: 'Blue', description: 'The cool one' }] }]),
  go: 'notes/ask-keys-go',
  again: 'notes/ask-keys-again',
  done: 'Asked two questions.',
});
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

/* Resolves once file `file` exists, watching its folder. */
function made(file) {
  return new Promise((resolve) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const watch = fs.watch(path.dirname(file), () => { if (fs.existsSync(file)) { watch.close(); resolve(); } });
    if (fs.existsSync(file)) { watch.close(); resolve(); }
  });
}

/* Asks `questions` with AskUserQuestion and settles its call with the answer; whether it was answered. */
async function question(ctx, questions) {
  const id = ctx.id('toolu');
  const input = { questions };
  ctx.answer([{ type: 'tool_use', id, name: 'AskUserQuestion', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input, tool_use_id: id });
  const answers = answer && answer.behavior === 'allow' && answer.updatedInput && answer.updatedInput.answers && typeof answer.updatedInput.answers === 'object' ? answer.updatedInput.answers : null;
  if (answers) ctx.result(id, `User has answered your questions: ${Object.entries(answers).map(([q, a]) => `"${q}"="${a}"`).join(', ')}.`, { questions, answers });
  else ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
  return !!answers;
}

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will ask two questions.' }], 'tool_use');
  await made(path.join(ctx.cwd, KEYS.go));
  if (!await question(ctx, KEYS.first)) { ctx.end(''); return; }
  await made(path.join(ctx.cwd, KEYS.again));
  if (!await question(ctx, KEYS.second)) { ctx.end(''); return; }
  ctx.answer([{ type: 'text', text: KEYS.done }], 'end_turn');
  ctx.end(KEYS.done);
}

module.exports = { play, KEYS, DONE: KEYS.done };
