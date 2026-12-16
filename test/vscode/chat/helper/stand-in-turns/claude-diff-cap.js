// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-diff-cap]`, for the window test of how
   much of a change Claude Code's request card and the call's row show (lib/claude-diff-cap.js). The model asks, one
   after the other and each waiting for its answer:
   - to Write CAP.list, a file that is not there yet, with CAP.listText, 24 lines;
   - to Edit CAP.plan, which the test puts there as CAP.planBefore, replacing its third line, CAP.planOld, with the 20
     lines of CAP.planNew;
   - to WebFetch CAP.url, an address 1,990 characters long, under the 2,000 the program takes.
   An allow runs the call and its result is the program's account of it as Claude Code 2.1.347 gives it (a new file's
   Write of type 'create' with no hunks, an Edit's structuredPatch in hunks); a deny is the error the program gives a
   declined call. The model then replies CAP.done. */
const fs = require('fs');
const path = require('path');
const { hunksOf } = require('./claude-row-context');

const lines = (n, word) => Array.from({ length: n }, (_, i) => `${word} ${i + 1}`);
const CAP = Object.freeze({
  list: 'diffcap/list.txt',
  listText: `${lines(24, 'item').join('\n')}\n`,
  plan: 'diffcap/plan.txt',
  planBefore: 'step one\nstep two\nstep three\nstep four\nstep five\nstep six\n',
  planOld: 'step three',
  planNew: lines(20, 'part').join('\n'),
  url: `https://example.com/${'abcdefghij'.repeat(197)}`,
  done: 'The list and the plan are written; the page was not fetched.',
});
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

/* Asks to run `name` with `input` and waits for the answer: { toolId, used } for an allow, with the input it gives, or
   null after the error a deny gives. */
async function asks(ctx, name, input, extra) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: name, display_name: name, input, tool_use_id: toolId, ...extra });
  if (!answer || answer.behavior !== 'allow') {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
    return null;
  }
  return { toolId, used: { ...input, ...(answer.updatedInput || {}) } };
}

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  const edits = { permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] };
  ctx.answer([{ type: 'text', text: 'I will write the list, grow the plan and fetch the page.' }], 'tool_use');
  const w = await asks(ctx, 'Write', { file_path: at(CAP.list), content: CAP.listText }, { description: path.basename(CAP.list), ...edits });
  if (w) {
    fs.mkdirSync(path.dirname(w.used.file_path), { recursive: true });
    fs.writeFileSync(w.used.file_path, w.used.content);
    ctx.result(w.toolId, `File created successfully at: ${w.used.file_path}`, { type: 'create', filePath: w.used.file_path, content: w.used.content, structuredPatch: [], originalFile: null });
  }
  const e = await asks(ctx, 'Edit', { file_path: at(CAP.plan), old_string: CAP.planOld, new_string: CAP.planNew, replace_all: false }, { description: path.basename(CAP.plan), ...edits });
  if (e) {
    const before = fs.readFileSync(e.used.file_path, 'utf8');
    const now = before.replace(e.used.old_string, e.used.new_string);
    fs.writeFileSync(e.used.file_path, now);
    ctx.result(e.toolId, `The file ${e.used.file_path} has been updated.`, { filePath: e.used.file_path, oldString: e.used.old_string, newString: e.used.new_string,
      originalFile: before, structuredPatch: hunksOf(before, now), userModified: false, replaceAll: false });
  }
  const f = await asks(ctx, 'WebFetch', { url: CAP.url, prompt: 'What does the page say?' }, {});
  if (f) ctx.result(f.toolId, 'The page says nothing.', { bytes: 0, code: 200, codeText: 'OK', result: 'The page says nothing.', durationMs: 1, url: CAP.url });
  ctx.answer([{ type: 'text', text: CAP.done }], 'end_turn');
  ctx.end(CAP.done);
}

module.exports = { play, CAP, DONE: CAP.done };
