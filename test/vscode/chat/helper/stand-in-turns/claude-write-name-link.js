// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-write-name-link]`, for the window
   test of the file a Write's or an Edit's row names while its request waits (lib/claude-write-name-link.js). The model
   asks, one after the other and each waiting for its answer: to Write NAMED.made, a file the folder does not hold; to
   Edit it, replacing NAMED.old with NAMED.new; and to Write NAMED.declined, also not there. An allow does what the
   program does and answers as it does; anything else is refused. Then the turn ends. */
const { DECLINED } = require('../claude-stand-in');
const fs = require('fs');
const path = require('path');

const NAMED = Object.freeze({
  made: 'named/waiting.txt',
  declined: 'named/declined.txt',
  content: 'one\n',
  old: 'one',
  new: 'two',
  done: 'Asked for all three.',
});

async function play(ctx) {
  const refused = (id) => ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: DECLINED, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base() });
  /* Asks for call `name` with `input` and waits for the answer: whether it was allowed. */
  const asked = async (name, input) => {
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name, input }], 'tool_use');
    const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: name, display_name: name, input, tool_use_id: id, description: path.basename(input.file_path) });
    return { id, allowed: !!answer && answer.behavior === 'allow' };
  };
  const write = async (rel) => {
    const file = path.join(ctx.cwd, rel);
    const a = await asked('Write', { file_path: file, content: NAMED.content });
    if (!a.allowed) { refused(a.id); return; }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, NAMED.content);
    ctx.result(a.id, `File created successfully at: ${file}`, { type: 'create', filePath: file, content: NAMED.content, structuredPatch: [], originalFile: null });
  };
  ctx.answer([{ type: 'text', text: 'I will write the notes file, then change it.' }], 'tool_use');
  await write(NAMED.made);
  const made = path.join(ctx.cwd, NAMED.made);
  const e = await asked('Edit', { file_path: made, old_string: NAMED.old, new_string: NAMED.new, replace_all: false });
  if (e.allowed) {
    const was = fs.readFileSync(made, 'utf8');
    fs.writeFileSync(made, was.replace(NAMED.old, NAMED.new));
    ctx.result(e.id, `The file ${made} has been updated successfully.`, { filePath: made, oldString: NAMED.old, newString: NAMED.new, originalFile: was,
      structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: [`-${NAMED.old}`, `+${NAMED.new}`] }], userModified: false, replaceAll: false });
  } else refused(e.id);
  await write(NAMED.declined);
  ctx.answer([{ type: 'text', text: NAMED.done }], 'end_turn');
  ctx.end(NAMED.done);
}

module.exports = { play, NAMED };
