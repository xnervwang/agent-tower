// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-focus-ring]`, for the window test of
   the page's focus ring and hover fill (lib/claude-focus-ring.js). The model says a line with a link in it, asks to
   run RING.command with Bash and waits for the answer, then asks RING.question with AskUserQuestion and waits for that,
   and ends the turn. */
const { DECLINED } = require('../claude-stand-in');

const RING = Object.freeze({
  opening: 'See the [notes](https://example.com/notes) before the command runs.',
  link: 'notes',
  command: 'ls -la',
  description: 'List the files',
  question: { question: 'Which drink?', header: 'Drink', multiSelect: false, options: [{ label: 'Tea', description: 'Hot leaf tea' }, { label: 'Coffee', description: 'Brewed coffee' }] },
  done: 'Listed the files and asked.',
});

/* Asks to run `name` with `input`, `extra` added to the request, and resolves the answer. */
async function asks(ctx, name, input, extra) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: name, input, tool_use_id: toolId, ...extra });
  return { toolId, allowed: !!answer && answer.behavior === 'allow', answer };
}

async function play(ctx) {
  const refused = (id) => ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: DECLINED, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base() });
  ctx.answer([{ type: 'text', text: RING.opening }], 'tool_use');

  const b = await asks(ctx, 'Bash', { command: RING.command, description: RING.description }, { display_name: 'Bash', description: RING.description });
  if (b.allowed) ctx.result(b.toolId, 'total 0', { stdout: 'total 0', stderr: '', interrupted: false, isImage: false });
  else refused(b.toolId);

  const q = await asks(ctx, 'AskUserQuestion', { questions: [RING.question] }, {});
  const answers = q.allowed && q.answer.updatedInput && q.answer.updatedInput.answers ? q.answer.updatedInput.answers : null;
  if (answers) {
    const content = `User has answered your questions: ${Object.entries(answers).map(([k, v]) => `"${k}"="${v}"`).join(', ')}. You can now continue with the user's answers in mind.`;
    ctx.result(q.toolId, content, { questions: [RING.question], answers });
  } else refused(q.toolId);

  ctx.answer([{ type: 'text', text: RING.done }], 'end_turn');
  ctx.end(RING.done);
}

module.exports = { play, RING };
