// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-row-above]`, for the window test of the
   colours of a stretch of an edit's row that begins inside a string running over several lines
   (lib/claude-row-above.js). The model asks, one after the other and each waiting for its answer:
   - to Edit TOTAL.file, held as TOTAL.before, replacing TOTAL.old with TOTAL.new: lines 1 and 7 of seven, the
     docstring between them closing on line 6;
   - to Edit PAGE.file, held as PAGE.before, replacing PAGE.old with PAGE.new: lines 1 and 6 of six, the template
     between them closing on line 5.
   An allow writes the file and the call's result is the program's account of it, its structuredPatch in hunks with
   three unchanged lines on each side of a change, as the turn of lib/claude-row-context.js gives them. The model then
   replies DONE. */
const fs = require('fs');
const path = require('path');
const { hunksOf } = require('./claude-row-context');

const TOTAL_OLD = 'RATE = 1\ndef total(items):\n    """Add up the items.\n\n    Each item is a number.\n    """\n    return sum(items) * RATE';
const TOTAL = Object.freeze({
  file: 'above/total.py',
  before: `${TOTAL_OLD}\n`,
  old: TOTAL_OLD,
  new: TOTAL_OLD.replace('RATE = 1', 'RATE = 2').replace('* RATE', '* RATE + 1'),
});
const PAGE_OLD = 'const LIMIT = 10;\nconst page = `\n  <h1>Totals</h1>\n  <p>All items</p>\n`;\nrender(page, 10);';
const PAGE = Object.freeze({
  file: 'above/page.js',
  before: `${PAGE_OLD}\n`,
  old: PAGE_OLD,
  new: PAGE_OLD.replace('LIMIT = 10', 'LIMIT = 12').replace('render(page, 10)', 'render(page, 12)'),
});
const DONE = 'The rate and the limit are raised.';

/* Asks to run Edit with `input` and waits for the answer; an allow makes the edit and gives the program's account. */
async function edit(ctx, input) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Edit', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Edit', display_name: 'Edit', input, tool_use_id: toolId, description: path.basename(input.file_path),
    permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  if (!answer || answer.behavior !== 'allow') return;
  const used = { ...input, ...(answer.updatedInput || {}) };
  const before = fs.readFileSync(used.file_path, 'utf8');
  fs.writeFileSync(used.file_path, before.replace(used.old_string, used.new_string));
  const structuredPatch = hunksOf(before, fs.readFileSync(used.file_path, 'utf8'));
  ctx.result(toolId, `The file ${used.file_path} has been updated.`,
    { filePath: used.file_path, oldString: used.old_string, newString: used.new_string, originalFile: before, structuredPatch, userModified: false, replaceAll: false });
}

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  ctx.answer([{ type: 'text', text: 'I will raise the rate and the limit.' }], 'tool_use');
  await edit(ctx, { file_path: at(TOTAL.file), old_string: TOTAL.old, new_string: TOTAL.new, replace_all: false });
  await edit(ctx, { file_path: at(PAGE.file), old_string: PAGE.old, new_string: PAGE.new, replace_all: false });
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, TOTAL, PAGE, DONE };
