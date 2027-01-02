// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-dot-line]`, for the window test of
   where the dot of a call and of an answered question sits (lib/claude-dot-line.js): the model reads each file of
   DOT.reads, one call after the other, then asks DOT.question with AskUserQuestion and waits for the answer, and ends
   the turn with DOT.done once it is answered, else with DOT.refused. */
const { DECLINED } = require('../claude-stand-in');
const path = require('path');

const DOT = Object.freeze({
  reads: Object.freeze([
    Object.freeze({ file: 'notes/first.txt', text: 'first line\nsecond line\n' }),
    Object.freeze({ file: 'notes/second.txt', text: 'one\ntwo\nthree\n' }),
  ]),
  question: { question: 'Which shade?', header: 'Shade', multiSelect: false,
    options: [{ label: 'Pale', description: 'The pale one' }, { label: 'Deep', description: 'The deep one' }] },
  done: 'Read both and answered.',
  refused: 'Not answered.',
});

async function play(ctx) {
  for (const r of DOT.reads) {
    const id = ctx.id('toolu');
    const filePath = path.join(ctx.cwd, r.file);
    ctx.answer([{ type: 'tool_use', id, name: 'Read', input: { file_path: filePath } }], 'tool_use');
    const lines = r.text.split('\n').filter(Boolean);
    ctx.result(id, lines.map((l, i) => `${i + 1}\t${l}`).join('\n'),
      { type: 'text', file: { filePath, content: r.text, numLines: lines.length, startLine: 1, totalLines: lines.length + 1 } });
  }
  const askId = ctx.id('toolu');
  const input = { questions: [DOT.question] };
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
  const last = answers ? DOT.done : DOT.refused;
  ctx.answer([{ type: 'text', text: last }], 'end_turn');
  ctx.end(last);
}

module.exports = { play, DOT };
