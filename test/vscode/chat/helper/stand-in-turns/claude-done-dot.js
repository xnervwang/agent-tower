// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-done-dot]`, for the window test of
   the dot of a row that ended well (lib/claude-done-dot.js): the model runs DONE.plain without asking, asks to run
   DONE.asked and waits for the answer, asks DONE.question with AskUserQuestion and waits for that, and ends the turn
   with DONE.done once both were answered, else with DONE.refused. Every call goes through, so the turn's line in
   Focus view is one that ended well too. */
const { DECLINED } = require('../claude-stand-in');
const DONE = Object.freeze({
  plain: Object.freeze({ command: 'echo plain', description: 'Say plain', output: 'plain' }),
  asked: Object.freeze({ command: 'echo asked', description: 'Say asked', output: 'asked' }),
  question: Object.freeze({ question: 'Which shade?', header: 'Shade', multiSelect: false,
    options: Object.freeze([Object.freeze({ label: 'Light', description: 'The light one' }), Object.freeze({ label: 'Dark', description: 'The dark one' })]) }),
  done: 'Both went well.',
  refused: 'Not answered.',
});

async function play(ctx) {
  const ran = (id, out) => ctx.result(id, out, { stdout: out, stderr: '', interrupted: false, isImage: false });
  const call = (name, input) => {
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name, input }], 'tool_use');
    return id;
  };

  const plain = { command: DONE.plain.command, description: DONE.plain.description };
  ran(call('Bash', plain), DONE.plain.output);

  const asked = { command: DONE.asked.command, description: DONE.asked.description };
  const askedId = call('Bash', asked);
  const allow = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', display_name: 'Bash', input: asked, tool_use_id: askedId, description: DONE.asked.description });
  const allowed = !!allow && allow.behavior === 'allow';
  if (allowed) ran(askedId, DONE.asked.output);
  else ctx.result(askedId, DECLINED);

  const input = { questions: [DONE.question] };
  const askId = call('AskUserQuestion', input);
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input, tool_use_id: askId });
  const answers = answer && answer.behavior === 'allow' && answer.updatedInput && answer.updatedInput.answers ? answer.updatedInput.answers : null;
  if (answers) {
    const content = `User has answered your questions: ${Object.entries(answers).map(([k, v]) => `"${k}"="${v}"`).join(', ')}. You can now continue with the user's answers in mind.`;
    ctx.result(askId, content, { questions: input.questions, answers });
  } else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: askId, content: DECLINED, is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
  const last = allowed && answers ? DONE.done : DONE.refused;
  ctx.answer([{ type: 'text', text: last }], 'end_turn');
  ctx.end(last);
}

module.exports = { play, DONE };
