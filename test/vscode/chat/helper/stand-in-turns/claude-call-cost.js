// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-call-cost]`, for the window test of
   the cost on a Claude Code page's call rows (lib/claude-call-cost.js). The model reads READ.file, then asks to edit
   EDIT.file and, once that is answered, asks to write WRITE.file, and ends the turn with END. The session's count,
   COUNT.usd, grows with each answer of the model, as Claude Code counts a call's cost once its answer is in; the profile
   stand-in-profiles/claude-call-cost.js answers get_usage with it, and the turn's result gives the count it ends at.
   The step writes the files first. */
const { DECLINED } = require('../claude-stand-in');
const fs = require('fs');
const path = require('path');

const COUNT = { usd: 0 };
const READ = Object.freeze({ file: 'expenses/notes.toml', content: 'title = "notes"\nversion = "1"\n' });
const EDIT = Object.freeze({ file: 'expenses/notes.toml', old: 'title = "notes"', new: 'title = "notes2"' });
const WRITE = Object.freeze({ file: 'expenses/new_rates.py', content: 'RATE_P = 1\nRATE_Q = 2\n' });
/* What each answer of the model adds to the count: the count is 0.0432 while the Edit asks, 0.0473 while the Write
   asks and 0.049 at the end. */
const STEPS = Object.freeze({ read: 0.02, edit: 0.0232, write: 0.0041, end: 0.0017 });
const END = 'Changed the notes and wrote the rates.';

const add = (v) => { COUNT.usd = Math.round((COUNT.usd + v) * 1e6) / 1e6; };

async function play(ctx) {
  COUNT.usd = 0;
  const notes = path.join(ctx.cwd, READ.file);
  const read = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: read, name: 'Read', input: { file_path: notes } }], 'tool_use');
  add(STEPS.read);
  ctx.result(read, READ.content.split('\n').filter(Boolean).map((l, i) => `     ${i + 1}\t${l}`).join('\n'),
    { type: 'text', file: { filePath: notes, content: READ.content, numLines: 2, startLine: 1, totalLines: 2 } });

  const edit = ctx.id('toolu');
  const editInput = { file_path: path.join(ctx.cwd, EDIT.file), old_string: EDIT.old, new_string: EDIT.new, replace_all: false };
  ctx.answer([{ type: 'tool_use', id: edit, name: 'Edit', input: editInput }], 'tool_use');
  add(STEPS.edit);
  const a = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Edit', display_name: 'Edit', input: editInput, tool_use_id: edit, description: path.basename(EDIT.file) });
  if (a && a.behavior === 'allow') {
    const was = fs.readFileSync(editInput.file_path, 'utf8');
    fs.writeFileSync(editInput.file_path, was.replace(EDIT.old, EDIT.new));
    ctx.result(edit, `The file ${editInput.file_path} has been updated successfully.`, { filePath: editInput.file_path, oldString: EDIT.old, newString: EDIT.new, originalFile: was,
      structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: [`-${EDIT.old}`, `+${EDIT.new}`] }], userModified: false, replaceAll: false });
  } else ctx.result(edit, DECLINED);

  const write = ctx.id('toolu');
  const writeInput = { file_path: path.join(ctx.cwd, WRITE.file), content: WRITE.content };
  ctx.answer([{ type: 'tool_use', id: write, name: 'Write', input: writeInput }], 'tool_use');
  add(STEPS.write);
  const b = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Write', display_name: 'Write', input: writeInput, tool_use_id: write, description: path.basename(WRITE.file) });
  if (b && b.behavior === 'allow') {
    fs.mkdirSync(path.dirname(writeInput.file_path), { recursive: true });
    fs.writeFileSync(writeInput.file_path, WRITE.content);
    ctx.result(write, `File created successfully at: ${writeInput.file_path}`, { type: 'create', filePath: writeInput.file_path, content: WRITE.content, structuredPatch: [] });
  } else ctx.result(write, DECLINED);

  ctx.answer([{ type: 'text', text: END }], 'end_turn');
  add(STEPS.end);
  ctx.end(END, { total_cost_usd: COUNT.usd });
}

module.exports = { play, COUNT, READ, EDIT, WRITE, STEPS, END };
