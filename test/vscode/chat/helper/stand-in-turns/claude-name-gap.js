// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-name-gap]`, for the window test of the
   room between a call's name and the file's name (lib/claude-name-gap.js). The model reads FILE.file, in a folder of
   the workspace, then edits it, replacing FILE.old with FILE.new, and ends the turn. The step writes the file first. */
const fs = require('fs');
const path = require('path');

const FILE = Object.freeze({ file: 'ledger/store.py', before: 'import json\n', old: 'import json', new: 'import json\nimport os' });
const OPENING = 'I will read the file and then edit it.';
const DONE = 'Read the file and changed it.';

async function play(ctx) {
  const file = path.join(ctx.cwd, FILE.file);
  ctx.answer([{ type: 'text', text: OPENING }], 'tool_use');
  const readId = ctx.id('toolu');
  const content = fs.readFileSync(file, 'utf8');
  ctx.answer([{ type: 'tool_use', id: readId, name: 'Read', input: { file_path: file } }], 'tool_use');
  const lines = content.split('\n').filter((l, i, all) => i < all.length - 1 || l);
  ctx.result(readId, lines.map((l, i) => `${String(i + 1).padStart(6)}\t${l}`).join('\n'),
    { type: 'text', file: { filePath: file, content, numLines: lines.length, startLine: 1, totalLines: lines.length } });
  const editId = ctx.id('toolu');
  const input = { file_path: file, old_string: FILE.old, new_string: FILE.new, replace_all: false };
  ctx.answer([{ type: 'tool_use', id: editId, name: 'Edit', input }], 'tool_use');
  const after = content.replace(FILE.old, FILE.new);
  fs.writeFileSync(file, after);
  const structuredPatch = [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 2, lines: [' import json', '+import os'] }];
  ctx.result(editId, `The file ${file} has been updated successfully.`,
    { filePath: file, oldString: FILE.old, newString: FILE.new, originalFile: content, structuredPatch, userModified: false, replaceAll: false });
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, FILE, OPENING, DONE };
