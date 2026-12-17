// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-diff-code-fill]`, for the window test
   of the colour a change's code is drawn in (lib/claude-diff-code-fill.js). The model asks, one after the other and each
   waiting for its answer:
   - to Edit EDIT.file, held as EDIT.before, replacing EDIT.old with EDIT.new: two lines changed around one kept, so
     that the change has an unchanged line between its added and removed ones;
   - to Write WRITE.file, a file that is not there yet, with WRITE.after.
   An allow writes the file with the input the answer gives, as the program would run the call, and the call's result
   is the program's account of it, which for a file it made has no hunks. Then, without asking, it Edits PALETTE.file,
   which the test puts there as PALETTE.before, replacing every PALETTE.old with PALETTE.new: a line near its top and
   five lines in a row further down, so that the row shows a row of unchanged lines left out, a row in place of removed
   lines and the buttons under its lines; and LONG.file, held as LONG.before, one line too long for a narrow row but
   short enough that the program does not cut it itself, in which it replaces LONG.old, near its start, with LONG.new,
   so that the row cuts the end of that line. Their results are the program's accounts, in hunks.
   The model then replies with DONE. */
const fs = require('fs');
const path = require('path');
const { patchOf } = require('./claude-card-diff');
const { hunksOf } = require('./claude-row-context');

const EDIT = Object.freeze({
  file: 'fill/sample.js',
  before: '// Totals for the weekly report.\nconst LIMIT = 10;\n\nfunction total(items) {\n  return items.filter((x) => x.ok).length;\n}\n\nmodule.exports = { total, LIMIT };\n',
  old: 'function total(items) {\n  return items.filter((x) => x.ok).length;\n}',
  new: 'function count(items) {\n  return items.filter((x) => x.ok).length;\n} // count',
  kept: 'return items.filter((x) => x.ok).length;',
});
const WRITE = Object.freeze({ file: 'fill/fresh.js', after: '// Second file.\nconst WORD = "two";\n' });
const PALETTE = Object.freeze({
  file: 'fill/palette.py',
  before: ['import math', 'class Palette:', '    def grow(self, size):', '        self.width = 4',
    ...Array.from({ length: 15 }, (_, i) => `        self.c${i + 5} = ${i + 5}`),
    ...Array.from({ length: 5 }, (_, i) => `        self.size_${i + 1} = size * ${i + 1}`), '        return math.floor(self.width)', ''].join('\n'),
  old: 'size',
  new: 'extent',
});
const LONG = Object.freeze({
  file: 'fill/long.py',
  before: `ROW = [${Array.from({ length: 64 }, (_, i) => `"item_${String(i).padStart(3, '0')}"`).join(', ')}]\n`,
  old: '"item_002"',
  new: '"entry_002"',
});
const DONE = 'The function is now count, and fresh.js is written.';

/* Asks to run `name` with `input` and waits for the answer; an allow runs `apply` with the input it gives, and the
   call's result gives the program's account of it as Claude Code does. */
async function call(ctx, name, input, apply) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: name, display_name: name, input, tool_use_id: toolId, description: path.basename(input.file_path),
    permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  if (!answer || answer.behavior !== 'allow') return false;
  const used = { ...input, ...(answer.updatedInput || {}) };
  const before = fs.existsSync(used.file_path) ? fs.readFileSync(used.file_path, 'utf8') : null;
  apply(used);
  const now = fs.readFileSync(used.file_path, 'utf8');
  const structuredPatch = patchOf(before || '', now);
  const account = name === 'Write'
    ? { type: before === null ? 'create' : 'update', filePath: used.file_path, content: used.content, structuredPatch: before === null ? [] : structuredPatch, originalFile: before }
    : { filePath: used.file_path, oldString: used.old_string, newString: used.new_string, originalFile: before, structuredPatch, userModified: false, replaceAll: false };
  ctx.result(toolId, `The file ${used.file_path} has been updated.`, account);
  return true;
}

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  ctx.answer([{ type: 'text', text: 'I will rename the function and write the second file.' }], 'tool_use');
  await call(ctx, 'Edit', { file_path: at(EDIT.file), old_string: EDIT.old, new_string: EDIT.new, replace_all: false },
    (i) => fs.writeFileSync(i.file_path, fs.readFileSync(i.file_path, 'utf8').replace(i.old_string, i.new_string)));
  await call(ctx, 'Write', { file_path: at(WRITE.file), content: WRITE.after }, (i) => { fs.mkdirSync(path.dirname(i.file_path), { recursive: true }); fs.writeFileSync(i.file_path, i.content); });
  for (const [e, all] of [[PALETTE, true], [LONG, false]]) {
    const id = ctx.id('toolu');
    const file = at(e.file);
    ctx.answer([{ type: 'tool_use', id, name: 'Edit', input: { file_path: file, old_string: e.old, new_string: e.new, replace_all: all } }], 'tool_use');
    const was = fs.readFileSync(file, 'utf8');
    const now = all ? was.split(e.old).join(e.new) : was.replace(e.old, e.new);
    fs.writeFileSync(file, now);
    ctx.result(id, `The file ${file} has been updated${all ? '. All occurrences were successfully replaced' : ' successfully'}.`,
      { filePath: file, oldString: e.old, newString: e.new, originalFile: was, structuredPatch: hunksOf(was, now), userModified: false, replaceAll: all });
  }
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, EDIT, WRITE, PALETTE, LONG, DONE };
