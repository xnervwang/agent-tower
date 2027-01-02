// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-wait-dot]`, for the window test of
   the dot of a row that waits for your answer (lib/claude-wait-dot.js): the model asks to run WAIT.command and waits
   for the answer, then asks WAIT.question with AskUserQuestion and waits for that, and ends the turn with WAIT.done
   once both were answered, else with WAIT.refused. */
const { DECLINED } = require('../claude-stand-in');
const WAIT = Object.freeze({
  command: 'echo ready',
  description: 'Say ready',
  output: 'ready',
  question: { question: 'Which size?', header: 'Size', multiSelect: false,
    options: [{ label: 'Small', description: 'The small one' }, { label: 'Large', description: 'The large one' }] },
  done: 'Both answered.',
  refused: 'Not answered.',
});

async function play(ctx) {
  const runId = ctx.id('toolu');
  const run = { command: WAIT.command, description: WAIT.description };
  ctx.answer([{ type: 'tool_use', id: runId, name: 'Bash', input: run }], 'tool_use');
  const allow = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', display_name: 'Bash', input: run, tool_use_id: runId, description: WAIT.description });
  const ran = !!allow && allow.behavior === 'allow';
  ctx.result(runId, ran ? WAIT.output : DECLINED, ran ? { stdout: WAIT.output, stderr: '', interrupted: false, isImage: false } : undefined);

  const askId = ctx.id('toolu');
  const input = { questions: [WAIT.question] };
  ctx.answer([{ type: 'tool_use', id: askId, name: 'AskUserQuestion', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input, tool_use_id: askId });
  const answers = answer && answer.behavior === 'allow' && answer.updatedInput && answer.updatedInput.answers ? answer.updatedInput.answers : null;
  if (answers) {
    const content = `User has answered your questions: ${Object.entries(answers).map(([k, v]) => `"${k}"="${v}"`).join(', ')}. You can now continue with the user's answers in mind.`;
    ctx.result(askId, content, { questions: input.questions, answers });
  } else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: askId, content: DECLINED, is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
  const last = ran && answers ? WAIT.done : WAIT.refused;
  ctx.answer([{ type: 'text', text: last }], 'end_turn');
  ctx.end(last);
}

module.exports = { play, WAIT };
