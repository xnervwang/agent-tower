// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-card-diffbox]`, for the window test of
   the box a request card draws its change in (lib/claude-card-diffbox.js). The model asks, one after the other and each
   waiting for its answer:
   - to Write BOX.file, a file the folder does not hold, so that every line of the change is added;
   - to Edit it, replacing BOX.old with BOX.new, whose first line is unchanged and whose last is added;
   and then ends the turn. An allow runs the Write or the Edit on the folder. */
const { DECLINED } = require('../claude-stand-in');
const fs = require('fs');
const path = require('path');

const BOX = Object.freeze({
  file: 'box/notes.txt',
  content: 'first line\nsecond line\nthird line\n',
  old: 'first line\nsecond line',
  new: 'first line\nsecond line, revised',
  done: 'Both asked.',
});

/* Asks to run `name` with `input`, `extra` added to the request, and resolves the answer. */
async function asks(ctx, name, input, extra) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: name, input, tool_use_id: toolId, ...extra });
  return { toolId, allowed: !!answer && answer.behavior === 'allow', answer };
}

async function play(ctx) {
  const file = path.join(ctx.cwd, BOX.file);
  const refused = (id) => ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: DECLINED, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base() });
  ctx.answer([{ type: 'text', text: 'I will write the notes and then revise them.' }], 'tool_use');

  const w = await asks(ctx, 'Write', { file_path: file, content: BOX.content }, { display_name: 'Write', description: path.basename(file) });
  if (w.allowed) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, BOX.content);
    ctx.result(w.toolId, `File created successfully at: ${file}`, { type: 'create', filePath: file, content: BOX.content, structuredPatch: [], originalFile: null });
  } else refused(w.toolId);

  const e = await asks(ctx, 'Edit', { file_path: file, old_string: BOX.old, new_string: BOX.new, replace_all: false }, { display_name: 'Edit', description: path.basename(file) });
  if (e.allowed && fs.existsSync(file)) {
    const before = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(file, before.replace(BOX.old, BOX.new));
    ctx.result(e.toolId, `The file ${file} has been updated.`, { filePath: file, oldString: BOX.old, newString: BOX.new, originalFile: before,
      structuredPatch: [{ oldStart: 1, oldLines: 2, newStart: 1, newLines: 2, lines: [' first line', '-second line', '+second line, revised'] }], userModified: false, replaceAll: false });
  } else refused(e.toolId);

  ctx.answer([{ type: 'text', text: BOX.done }], 'end_turn');
  ctx.end(BOX.done);
}

module.exports = { play, BOX };
