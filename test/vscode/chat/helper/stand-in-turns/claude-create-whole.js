// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-create-whole]`, for the window test of
   the row of a Write that made its file when the program's account of the call also gives the new file's lines as a
   hunk (lib/claude-create-whole.js). The model Writes WRITE.file, a file that is not there yet, with WRITE.after,
   thirteen lines, without asking first, and the call's result is the program's account of a file it made: its type
   'create', the content, and the whole file as one hunk, as a unified diff gives a file that was not there before. The
   model then replies with DONE. */
const fs = require('fs');
const path = require('path');

const WRITE = Object.freeze({
  file: 'created/summary.js',
  after: [
    "'use strict';",
    '',
    'function total(items) {',
    '  let sum = 0;',
    '  for (const item of items) sum += item.price;',
    '  return sum;',
    '}',
    '',
    'function label(n) {',
    '  return `Total: ${n}`;',
    '}',
    '',
    'module.exports = { total, label };',
  ].join('\n') + '\n',
});
const DONE = 'summary.js is written.';

async function play(ctx) {
  const file = path.join(ctx.cwd, WRITE.file);
  const input = { file_path: file, content: WRITE.after };
  ctx.answer([{ type: 'text', text: 'I will write the summary.' }], 'tool_use');
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Write', input }], 'tool_use');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, WRITE.after);
  const lines = WRITE.after.split('\n').slice(0, -1);
  const hunk = { oldStart: 0, oldLines: 0, newStart: 1, newLines: lines.length, lines: lines.map((l) => `+${l}`) };
  ctx.result(toolId, `File created successfully at: ${file}`, { type: 'create', filePath: file, content: WRITE.after, structuredPatch: [hunk], originalFile: null });
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, WRITE, DONE };
