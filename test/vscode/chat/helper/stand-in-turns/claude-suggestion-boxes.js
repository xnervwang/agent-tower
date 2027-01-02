// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-suggestion-boxes] <part>`, for the
   window test of where Claude Code's prompt suggestion shows (lib/claude-suggestion-boxes.js). Each turn ends with the
   program's prompt suggestion, BOXES.suggestion, sent after its result as the program sends one:
   - `reply`: the model answers BOXES.reply;
   - `write`: the suggestion of the turn before comes again as the turn starts, as one that comes late does, and the
     model asks to Write BOXES.file, writing it if allowed, then answers BOXES.written;
   - `ask`: the model asks BOXES.question with AskUserQuestion, then answers BOXES.answered. */
const { DECLINED } = require('../claude-stand-in');
const fs = require('fs');
const path = require('path');

const BOXES = Object.freeze({
  suggestion: 'Name one animal, one word only.',
  reply: 'Mango',
  file: 'boxes/drink.txt',
  content: 'tea\n',
  written: 'I wrote boxes/drink.txt.',
  question: Object.freeze({ question: 'Which drink?', header: 'Drink', multiSelect: false,
    options: [{ label: 'Tea', description: 'Hot leaf tea' }, { label: 'Coffee', description: 'Brewed coffee' }] }),
  answered: 'Noted your drink.',
});

/* Asks to run `name` with `input`, `extra` added to the request, and resolves the answer. */
async function asks(ctx, name, input, extra) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: name, input, tool_use_id: toolId, ...extra });
  return { toolId, allowed: !!answer && answer.behavior === 'allow', answer };
}

async function play(ctx, words) {
  const part = String(words || '').trim();
  const suggest = () => ctx.out({ type: 'prompt_suggestion', suggestion: BOXES.suggestion, ...ctx.base() });
  const refused = (id) => ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: DECLINED, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base() });
  let last = BOXES.reply;
  if (part === 'write') {
    suggest();
    const file = path.join(ctx.cwd, BOXES.file);
    const w = await asks(ctx, 'Write', { file_path: file, content: BOXES.content }, { display_name: 'Write', description: path.basename(file) });
    if (w.allowed) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, BOXES.content);
      ctx.result(w.toolId, `File created successfully at: ${file}`, { type: 'create', filePath: file, content: BOXES.content, structuredPatch: [], originalFile: null });
    } else refused(w.toolId);
    last = BOXES.written;
  } else if (part === 'ask') {
    const q = await asks(ctx, 'AskUserQuestion', { questions: [BOXES.question] }, {});
    const answers = q.allowed && q.answer.updatedInput && q.answer.updatedInput.answers ? q.answer.updatedInput.answers : null;
    if (answers) {
      const content = `User has answered your questions: ${Object.entries(answers).map(([k, v]) => `"${k}"="${v}"`).join(', ')}. You can now continue with the user's answers in mind.`;
      ctx.result(q.toolId, content, { questions: [BOXES.question], answers });
    } else refused(q.toolId);
    last = BOXES.answered;
  }
  ctx.answer([{ type: 'text', text: last }], 'end_turn');
  ctx.end(last);
  suggest();
}

module.exports = { play, BOXES };
