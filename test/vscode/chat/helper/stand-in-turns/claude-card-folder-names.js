// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-card-folder-names]`, for the window
   test of the folder line a Write's request card shows for a file whose name is not plain
   (lib/claude-card-folder-names.js). The model asks, one after the other and each waiting for its answer, to Write the
   files of namesFor(): a name with a space, a name with spaces long enough that the card's title needs more than four
   lines at the step's width, a plain name longer than 24 characters, and, where a backslash is not a separator, a name
   with a backslash in it; each joined to the conversation's folder with the system's separator. An allow writes the
   file and answers as the program does for a new file; then the turn ends. */
const { DECLINED } = require('../claude-stand-in');
const fs = require('fs');
const path = require('path');

const LONG = 'a very long file name with spaces that keeps going and going so the title of the card needs more than four lines to show it all at this width.txt';
const NAMES = Object.freeze({
  spaced: Object.freeze(['created', 'my notes.txt']),
  long: Object.freeze(['created', LONG]),
  plain: Object.freeze(['created', 'quarterly-summary-for-the-north-east-region.txt']),
  backslash: Object.freeze(['dir', 'we\\ird.txt']),
  content: 'alpha\nbeta\n',
  done: 'The files with odd names asked for.',
});

/* The cases the turn asks for on a system whose separator is `sep`, in order: the backslash name only where a
   backslash is not a separator. */
const namesFor = (sep = path.sep) => ['spaced', 'long', 'plain', ...(sep === '\\' ? [] : ['backslash'])];
/* The path relative to the conversation's folder of case `key`, its names joined with `sep`. */
const relOf = (key, sep = path.sep) => NAMES[key].join(sep);
/* Whether the card's folder line names the file too for case `key`: every case but the plain name. */
const namesFile = (key) => key !== 'plain';
/* The folder line the card shows for case `key`: the file's whole relative path when it names the file, else the
   folder alone. */
const lineOf = (key, sep = path.sep) => (namesFile(key) ? relOf(key, sep) : NAMES[key][0]);

async function play(ctx) {
  const refused = (id) => ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: DECLINED, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base() });
  ctx.answer([{ type: 'text', text: 'I will create the files.' }], 'tool_use');
  for (const key of namesFor()) {
    const file = path.join(ctx.cwd, relOf(key));
    const toolId = ctx.id('toolu');
    const input = { file_path: file, content: NAMES.content };
    ctx.answer([{ type: 'tool_use', id: toolId, name: 'Write', input }], 'tool_use');
    const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Write', input, tool_use_id: toolId, display_name: 'Write', description: path.basename(file) });
    if (answer && answer.behavior === 'allow') {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, NAMES.content);
      ctx.result(toolId, `File created successfully at: ${file}`, { type: 'create', filePath: file, content: NAMES.content, structuredPatch: [], originalFile: null });
    } else refused(toolId);
  }
  ctx.answer([{ type: 'text', text: NAMES.done }], 'end_turn');
  ctx.end(NAMES.done);
}

module.exports = { play, NAMES, namesFor, relOf, namesFile, lineOf };
