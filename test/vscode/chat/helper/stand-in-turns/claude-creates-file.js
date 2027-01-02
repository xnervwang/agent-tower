// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-creates-file]`, for the window test of
   where "Creates the file." sits on a Write's request card (lib/claude-creates-file.js). The model asks, one after the
   other and each waiting for its answer, to Write two files the folder does not hold: CREATES.short in a folder with a
   short name, then CREATES.long in a folder whose path is wider than 22em on one line. An allow writes the file and
   answers as the program does for a new file; then the turn ends. */
const { DECLINED } = require('../claude-stand-in');
const fs = require('fs');
const path = require('path');

const CREATES = Object.freeze({
  short: 'created/notes.txt',
  long: 'created/quarterly-reports/regional-offices/north-east-branch/notes.txt',
  content: 'alpha\nbeta\n',
  done: 'Both files asked for.',
});

/* The folder a write of `rel` (one of CREATES) is in, relative to the conversation's folder, as the card names it:
   the turn joins `rel` to the folder with the path module `p` of the system it runs on, so on Windows its names are
   between backslashes, and the card keeps a path's slashes as written. */
const folderAsked = (rel, p = path) => p.dirname(p.join(rel));

async function play(ctx) {
  const refused = (id) => ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: DECLINED, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base() });
  ctx.answer([{ type: 'text', text: 'I will create the two notes files.' }], 'tool_use');
  for (const rel of [CREATES.short, CREATES.long]) {
    const file = path.join(ctx.cwd, rel);
    const toolId = ctx.id('toolu');
    const input = { file_path: file, content: CREATES.content };
    ctx.answer([{ type: 'tool_use', id: toolId, name: 'Write', input }], 'tool_use');
    const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Write', input, tool_use_id: toolId, display_name: 'Write', description: path.basename(file) });
    if (answer && answer.behavior === 'allow') {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, CREATES.content);
      ctx.result(toolId, `File created successfully at: ${file}`, { type: 'create', filePath: file, content: CREATES.content, structuredPatch: [], originalFile: null });
    } else refused(toolId);
  }
  ctx.answer([{ type: 'text', text: CREATES.done }], 'end_turn');
  ctx.end(CREATES.done);
}

module.exports = { play, CREATES, folderAsked };
