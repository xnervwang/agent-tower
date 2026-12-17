// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-diff-copy]`, for the window test of
   what a selection of a change's lines takes and copies, how a Python parameter's self is coloured and how the lines
   read laid out for a screen reader (lib/claude-diff-copy.js). The model:
   - asks to Edit CARD.file, which the test puts there as CARD.before, replacing CARD.old with CARD.new, and waits for
     the answer; an allow makes the edit;
   - then, without asking, Edits ROWS.file, held as ROWS.before, replacing ROWS.old with ROWS.new; Writes REPORT.file, a
     file that is not there yet, with REPORT.text, longer than its row shows; and Writes TABLE.file, held as
     TABLE.before, over with TABLE.after, which changes a line near its top, so that its row shows that line and the
     lines beside it, not those further down.
   Each result is the program's account of the call as Claude Code gives it (an Edit's and a Write's over a file in
   hunks, a new file's Write of type 'create' with none). The model then replies DONE. */
const fs = require('fs');
const path = require('path');
const { hunksOf } = require('./claude-row-context');

const CARD = Object.freeze({
  file: 'copy/card.py',
  before: 'def area(width, height):\n    total = width * height\n    return total\n',
  old: '    total = width * height',
  new: '    total = width * height * 2',
});
const ROWS = Object.freeze({
  file: 'copy/rows.py',
  before: 'def scale(value):\n    factor = 3\n    return value * factor\n',
  old: '    factor = 3',
  new: '    factor = 4',
});
const REPORT = Object.freeze({
  file: 'copy/report.py',
  text: ['class Box:', '    def grow(self, size):', '        self.width = size', '        self.height = size * 2', '        return self', '',
    '    def area(self):', '        return self.width * self.height', '', '', 'BOX = Box()', 'BOX.grow(3)', ''].join('\n'),
});
const TABLE = Object.freeze({
  file: 'copy/table.py',
  before: 'ROWS = 3\nCOLS = 4\nNAME = "table"\nWIDTH = 80\nHEIGHT = 24\nTITLE = "Totals"\nBORDER = 1\n',
  after: 'ROWS = 3\nCOLS = 5\nNAME = "table"\nWIDTH = 80\nHEIGHT = 24\nTITLE = "Totals"\nBORDER = 1\n',
});
const DONE = 'The area doubles, the factor is 4, and the report and the table are written.';

/* The program's account of an Edit of `file` from `was` to `now`. */
const editAccount = (file, input, was, now) => ({ filePath: file, oldString: input.old_string, newString: input.new_string, originalFile: was,
  structuredPatch: hunksOf(was, now), userModified: false, replaceAll: false });

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  ctx.answer([{ type: 'text', text: 'I will make the edits and write the two files.' }], 'tool_use');
  const card = ctx.id('toolu');
  const cardInput = { file_path: at(CARD.file), old_string: CARD.old, new_string: CARD.new, replace_all: false };
  ctx.answer([{ type: 'tool_use', id: card, name: 'Edit', input: cardInput }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Edit', display_name: 'Edit', input: cardInput, tool_use_id: card, description: path.basename(cardInput.file_path),
    permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  if (answer && answer.behavior === 'allow') {
    const was = fs.readFileSync(cardInput.file_path, 'utf8');
    const now = was.replace(CARD.old, CARD.new);
    fs.writeFileSync(cardInput.file_path, now);
    ctx.result(card, `The file ${cardInput.file_path} has been updated successfully.`, editAccount(cardInput.file_path, cardInput, was, now));
  } else {
    ctx.result(card, 'The user does not want to proceed with this tool use.');
  }

  const edit = ctx.id('toolu');
  const editInput = { file_path: at(ROWS.file), old_string: ROWS.old, new_string: ROWS.new, replace_all: false };
  ctx.answer([{ type: 'tool_use', id: edit, name: 'Edit', input: editInput }], 'tool_use');
  const was = fs.readFileSync(editInput.file_path, 'utf8');
  const now = was.replace(ROWS.old, ROWS.new);
  fs.writeFileSync(editInput.file_path, now);
  ctx.result(edit, `The file ${editInput.file_path} has been updated successfully.`, editAccount(editInput.file_path, editInput, was, now));

  const made = ctx.id('toolu');
  const target = at(REPORT.file);
  ctx.answer([{ type: 'tool_use', id: made, name: 'Write', input: { file_path: target, content: REPORT.text } }], 'tool_use');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, REPORT.text);
  ctx.result(made, `File created successfully at: ${target}`, { type: 'create', filePath: target, content: REPORT.text, structuredPatch: [], originalFile: null });

  const over = ctx.id('toolu');
  const table = at(TABLE.file);
  ctx.answer([{ type: 'tool_use', id: over, name: 'Write', input: { file_path: table, content: TABLE.after } }], 'tool_use');
  const before = fs.readFileSync(table, 'utf8');
  fs.writeFileSync(table, TABLE.after);
  ctx.result(over, `The file ${table} has been updated successfully.`, { type: 'update', filePath: table, content: TABLE.after, structuredPatch: hunksOf(before, TABLE.after), originalFile: before });

  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, CARD, ROWS, REPORT, TABLE, DONE };
