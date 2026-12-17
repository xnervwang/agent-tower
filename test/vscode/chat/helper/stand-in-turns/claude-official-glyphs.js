// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-official-glyphs]`, used by the window
   test of the Claude Code panel's own icons on a Claude Code page (lib/claude-official-glyphs.js). The model writes
   GLYPHS.file, a file that is not there yet, so that its row shows the whole text with Open in editor, and the turn
   then fails with GLYPHS.error, so that the log ends in an error with Copy under it. */
const fs = require('fs');
const path = require('path');

const GLYPHS = Object.freeze({
  file: 'glyph-notes/notes.txt',
  content: 'First line.\nSecond line.\n',
  opening: 'I will write the notes.',
  error: 'API Error: 500 {"type":"error","error":{"type":"api_error","message":"Internal server error"}}',
});

async function play(ctx) {
  const file = path.join(ctx.cwd, GLYPHS.file);
  const input = { file_path: file, content: GLYPHS.content };
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'text', text: GLYPHS.opening }, { type: 'tool_use', id: toolId, name: 'Write', input }], 'tool_use');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, GLYPHS.content);
  ctx.result(toolId, `File created successfully at: ${file}`, { type: 'create', filePath: file, content: GLYPHS.content, structuredPatch: [], originalFile: null });
  ctx.answer([{ type: 'text', text: GLYPHS.error }], 'end_turn');
  ctx.end(GLYPHS.error, { is_error: true });
}

module.exports = { play, GLYPHS };
