// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-count-fold]`, for the window test of a
   change's count and the caret after it on a Claude Code page (lib/claude-count-fold.js). The model, without asking,
   edits EDIT.file, a change of one line, and writes NEW.file, a new file of two lines; both go through. The step writes
   EDIT.file first. */
const fs = require('fs');
const path = require('path');

const EDIT = Object.freeze({ file: 'counted/rates.py', before: 'RATE = 1\nLIMIT = 5\n', old: 'RATE = 1', new: 'RATE = 2' });
const NEW = Object.freeze({ file: 'counted/notes.txt', content: 'alpha\nbeta\n' });
const END = 'The rate was raised and the notes were written.';

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  const use = (name, input, words) => {
    const id = ctx.id('toolu');
    ctx.answer([...(words ? [{ type: 'text', text: words }] : []), { type: 'tool_use', id, name, input }], 'tool_use');
    return id;
  };
  const file = at(EDIT.file);
  const edit = use('Edit', { file_path: file, old_string: EDIT.old, new_string: EDIT.new, replace_all: false }, 'I will raise the rate and write the notes.');
  const was = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, was.replace(EDIT.old, EDIT.new));
  ctx.result(edit, `The file ${file} has been updated successfully.`, { filePath: file, oldString: EDIT.old, newString: EDIT.new, originalFile: was,
    structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: [`-${EDIT.old}`, `+${EDIT.new}`] }], userModified: false, replaceAll: false });

  const notes = at(NEW.file);
  const write = use('Write', { file_path: notes, content: NEW.content });
  fs.mkdirSync(path.dirname(notes), { recursive: true });
  fs.writeFileSync(notes, NEW.content);
  ctx.result(write, `File created successfully at: ${notes}`, { type: 'create', filePath: notes, content: NEW.content, structuredPatch: [] });

  ctx.answer([{ type: 'text', text: END }], 'end_turn');
  ctx.end(END);
}

module.exports = { play, EDIT, NEW, END };
