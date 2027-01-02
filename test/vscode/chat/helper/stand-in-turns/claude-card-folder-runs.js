// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-card-folder-runs]`, for the window
   test of the folder a Write's request card names when the path has a run of separators in it
   (lib/claude-card-folder-runs.js). The model asks, one after the other and each waiting for its answer, to Write
   RUNS.doubled, a path with two separators between two of its names, then RUNS.dotted, one with a "." name between
   them, each joined to the conversation's folder with the system's separator and not normalized. An allow writes the
   file and answers as the program does for a new file; then the turn ends. */
const { DECLINED } = require('../claude-stand-in');
const fs = require('fs');
const path = require('path');

const RUNS = Object.freeze({
  doubled: Object.freeze(['created', '', 'a', 'notes.txt']),
  dotted: Object.freeze(['created', '.', 'b', 'notes.txt']),
  content: 'alpha\nbeta\n',
  done: 'Both files with runs asked for.',
});

/* The path the turn asks to write for `parts` (one of RUNS) in folder `cwd`: the names joined with separator `sep` as
   they are, so an empty name makes two separators and "." stays. */
const pathAsked = (cwd, parts, sep = path.sep) => [String(cwd).replace(/[\\/]+$/, ''), ...parts].join(sep);
/* The folder the card names for it, relative to `cwd`: the names before the file's, the empty and "." ones left out,
   between separators `sep`. */
const folderShown = (parts, sep = path.sep) => parts.slice(0, -1).filter((x) => x !== '' && x !== '.').join(sep);

async function play(ctx) {
  const refused = (id) => ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: DECLINED, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base() });
  ctx.answer([{ type: 'text', text: 'I will create the two notes files.' }], 'tool_use');
  for (const parts of [RUNS.doubled, RUNS.dotted]) {
    const file = pathAsked(ctx.cwd, parts);
    const toolId = ctx.id('toolu');
    const input = { file_path: file, content: RUNS.content };
    ctx.answer([{ type: 'tool_use', id: toolId, name: 'Write', input }], 'tool_use');
    const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Write', input, tool_use_id: toolId, display_name: 'Write', description: path.basename(file) });
    if (answer && answer.behavior === 'allow') {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, RUNS.content);
      ctx.result(toolId, `File created successfully at: ${file}`, { type: 'create', filePath: file, content: RUNS.content, structuredPatch: [], originalFile: null });
    } else refused(toolId);
  }
  ctx.answer([{ type: 'text', text: RUNS.done }], 'end_turn');
  ctx.end(RUNS.done);
}

module.exports = { play, RUNS, pathAsked, folderShown };
