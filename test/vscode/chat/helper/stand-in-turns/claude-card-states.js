// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-card-states]`, for the window test of
   the states of the request that waits first (lib/claude-card-states.js). The model asks, with Bash:
   - STATES.first, once the turn starts;
   - STATES.second, once the first is answered and the test has made STATES.go in the program's folder, so that the
     message box is as the test left it when the request comes in;
   - STATES.third and STATES.fourth at once, once the second is answered and the test has made STATES.again, the fourth
     waiting behind the third;
   - with AskUserQuestion, STATES.question, once both are answered and the test has made STATES.ask;
   - STATES.fifth, once the question is answered and the test has made STATES.last.
   An allowed call gives an empty result, a denied one the error the program gives a declined call; then the model
   replies STATES.done. */
const fs = require('fs');
const path = require('path');

const STATES = Object.freeze({
  first: 'python3 -c "print(1)"',
  second: 'python3 -c "print(2)"',
  third: 'python3 -c "print(3)"',
  fourth: 'python3 -c "print(4)"',
  fifth: 'python3 -c "print(5)"',
  go: 'notes/card-states-go',
  again: 'notes/card-states-again',
  last: 'notes/card-states-last',
  ask: 'notes/card-states-ask',
  question: Object.freeze([{ question: 'Which list goes first?', header: 'Lists', multiSelect: false,
    options: [{ label: 'Short list', description: 'The one with three rows' }, { label: 'Long list', description: 'The one with ten rows' }] }]),
  done: 'Asked to run five commands.',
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

/* Asks to run `command` and settles its call with the answer. */
async function asks(ctx, command) {
  const toolId = ctx.id('toolu');
  const input = { command, description: 'Print a number' };
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', display_name: 'Bash', input, tool_use_id: toolId, description: input.description });
  if (answer && answer.behavior === 'allow') ctx.result(toolId, '', { stdout: '', stderr: '', interrupted: false, isImage: false });
  else ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
}

/* Asks STATES.question with AskUserQuestion and settles its call with the answer. */
async function question(ctx) {
  const id = ctx.id('toolu');
  const input = { questions: STATES.question };
  ctx.answer([{ type: 'tool_use', id, name: 'AskUserQuestion', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input, tool_use_id: id });
  const answers = answer && answer.behavior === 'allow' && answer.updatedInput && answer.updatedInput.answers && typeof answer.updatedInput.answers === 'object' ? answer.updatedInput.answers : null;
  if (answers) ctx.result(id, `User has answered your questions: ${Object.entries(answers).map(([q, a]) => `"${q}"="${a}"`).join(', ')}.`, { questions: STATES.question, answers });
  else ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
}

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will run five commands.' }], 'tool_use');
  await asks(ctx, STATES.first);
  await made(path.join(ctx.cwd, STATES.go));
  await asks(ctx, STATES.second);
  await made(path.join(ctx.cwd, STATES.again));
  await Promise.all([asks(ctx, STATES.third), asks(ctx, STATES.fourth)]);
  await made(path.join(ctx.cwd, STATES.ask));
  await question(ctx);
  await made(path.join(ctx.cwd, STATES.last));
  await asks(ctx, STATES.fifth);
  ctx.answer([{ type: 'text', text: STATES.done }], 'end_turn');
  ctx.end(STATES.done);
}

module.exports = { play, STATES, DONE: STATES.done };
