// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-edit-search]`, for the window test of
   where a click on an Edit's file lands (lib/claude-edit-search.js). The window test writes FILES.notes, 160 lines of
   LF, and FILES.crlf, 120 lines of CRLF, into the folder first. The model then makes EDITS one after the other, none of
   them asking first, each done as the program does it and answered with its result: two lines in place of one in the
   notes; a line changed there, then changed again, so that the first change's new text is no longer in the file; and
   two lines of the CRLF file, whose new text the call writes with LF, as the program does, and the file keeps CRLF.
   The model then replies with DONE. */
const fs = require('fs');
const path = require('path');

const FILES = Object.freeze({ notes: 'edit-search/notes.txt', crlf: 'edit-search/crlf.txt' });
const EDITS = Object.freeze([
  Object.freeze({ file: FILES.notes, old: 'line 080', new: 'line 080 changed\nline 080 added' }),
  Object.freeze({ file: FILES.notes, old: 'line 120', new: 'line 120 first' }),
  Object.freeze({ file: FILES.notes, old: 'line 120 first', new: 'line 120 second' }),
  Object.freeze({ file: FILES.crlf, old: 'row 060\nrow 061', new: 'row 060 x\nrow 061 x' }),
]);
const DONE = 'Made the four changes.';

/* The two files' text before the turn, which the window test writes. */
const BEFORE = Object.freeze({
  notes: Array.from({ length: 160 }, (_, i) => `line ${String(i + 1).padStart(3, '0')}\n`).join(''),
  crlf: Array.from({ length: 120 }, (_, i) => `row ${String(i + 1).padStart(3, '0')}\r\n`).join(''),
});

/* Makes edit `e` of a file under `cwd` as the program does: its text matched with LF, the file's CRLF kept. */
function apply(cwd, e) {
  const file = path.join(cwd, e.file);
  const was = fs.readFileSync(file, 'utf8');
  const crlf = was.includes('\r\n');
  const lf = was.replace(/\r\n/g, '\n');
  const at = lf.indexOf(e.old);
  if (at < 0) throw new Error(`${e.old} is not in ${e.file}`);
  const now = lf.slice(0, at) + e.new + lf.slice(at + e.old.length);
  fs.writeFileSync(file, crlf ? now.replace(/\n/g, '\r\n') : now);
  const start = lf.slice(0, at).split('\n').length;
  const oldLines = e.old.split('\n');
  const newLines = e.new.split('\n');
  return { file, was, patch: [{ oldStart: start, oldLines: oldLines.length, newStart: start, newLines: newLines.length,
    lines: [...oldLines.map((l) => `-${l}`), ...newLines.map((l) => `+${l}`)] }] };
}

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will make the four changes.' }], 'tool_use');
  for (const e of EDITS) {
    const id = ctx.id('toolu');
    const input = { file_path: path.join(ctx.cwd, e.file), old_string: e.old, new_string: e.new, replace_all: false };
    ctx.answer([{ type: 'tool_use', id, name: 'Edit', input }], 'tool_use');
    const done = apply(ctx.cwd, e);
    ctx.result(id, `The file ${done.file} has been updated successfully.`, { filePath: done.file, oldString: e.old, newString: e.new, originalFile: done.was,
      structuredPatch: done.patch, userModified: false, replaceAll: false });
  }
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, FILES, EDITS, BEFORE, DONE };
