// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-row-look]`, for the window test of a
   Claude Code page's column and call rows (lib/claude-row-look.js). The model thinks, reads ROW.file, runs ROW.command
   with its description, edits ROW.file, replacing ROW.old with ROW.new, then asks to edit ASK.file the same way and
   waits for the answer, and ends the turn, each call's result after it. The step writes the files first. */
const { DECLINED } = require('../claude-stand-in');
const fs = require('fs');
const path = require('path');

const ROW = Object.freeze({
  thought: 'The report sums each month; reading it will show where the totals come from.',
  opening: 'I will read the report, list its folder and mark it reviewed.',
  file: 'src/report.py',
  before: 'def totals(rows):\n    return sum(rows)\n',
  command: 'ls src',
  description: 'List the source folder',
  output: 'report.py',
  old: 'def totals(rows):',
  new: 'def totals(rows):  # reviewed',
  done: 'Read the report, listed its folder and marked it reviewed.',
});
const ASK = Object.freeze({ file: 'expenses/sample_rate.py', before: 'RATES = {}\n', old: 'RATES = {}', new: 'RATES = {}  # reviewed' });

async function play(ctx) {
  const file = path.join(ctx.cwd, ROW.file);
  const read = ctx.id('toolu');
  ctx.answer([{ type: 'thinking', thinking: ROW.thought, signature: 'stand-in' }, { type: 'text', text: ROW.opening },
    { type: 'tool_use', id: read, name: 'Read', input: { file_path: file } }], 'tool_use');
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split('\n').filter((l, i, all) => i < all.length - 1 || l);
  ctx.result(read, lines.map((l, i) => `${String(i + 1).padStart(6)}\t${l}`).join('\n'),
    { type: 'text', file: { filePath: file, content, numLines: lines.length, startLine: 1, totalLines: lines.length } });

  const bash = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: bash, name: 'Bash', input: { command: ROW.command, description: ROW.description } }], 'tool_use');
  ctx.result(bash, ROW.output, { stdout: ROW.output, stderr: '', interrupted: false, isImage: false });

  const edit = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: edit, name: 'Edit', input: { file_path: file, old_string: ROW.old, new_string: ROW.new, replace_all: false } }], 'tool_use');
  const after = content.replace(ROW.old, ROW.new);
  fs.writeFileSync(file, after);
  const structuredPatch = [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: [`-${ROW.old}`, `+${ROW.new}`] }];
  ctx.result(edit, `The file ${file} has been updated successfully.`,
    { filePath: file, oldString: ROW.old, newString: ROW.new, originalFile: content, structuredPatch, userModified: false, replaceAll: false });

  const asked = ctx.id('toolu');
  const other = path.join(ctx.cwd, ASK.file);
  const input = { file_path: other, old_string: ASK.old, new_string: ASK.new, replace_all: false };
  ctx.answer([{ type: 'tool_use', id: asked, name: 'Edit', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Edit', display_name: 'Edit', input, tool_use_id: asked, description: path.basename(other) });
  if (answer && answer.behavior === 'allow') {
    const was = fs.readFileSync(other, 'utf8');
    fs.writeFileSync(other, was.replace(ASK.old, ASK.new));
    ctx.result(asked, `The file ${other} has been updated successfully.`, { filePath: other, oldString: ASK.old, newString: ASK.new, originalFile: was,
      structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: [`-${ASK.old}`, `+${ASK.new}`] }], userModified: false, replaceAll: false });
  } else ctx.result(asked, DECLINED);
  ctx.answer([{ type: 'text', text: ROW.done }], 'end_turn');
  ctx.end(ROW.done);
}

module.exports = { play, ROW, ASK };
