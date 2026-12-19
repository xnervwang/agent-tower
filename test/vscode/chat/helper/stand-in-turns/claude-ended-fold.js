// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-ended-fold]`, for the window test of
   how an edit's or a write's call ended and the arrow after it on a Claude Code page (lib/claude-ended-fold.js). The
   model, without asking, edits DECLINED.file, a call whose result is the error the program gives a call the user
   declined, with the user's reject decision in its entry; writes CUT.file, whose result is only the program's line for
   a stop, giving no reason; edits DONE.file, which goes through; runs a command the user declined; and starts an edit
   of LEFT.file whose result has not come when the turn ends. The step writes DECLINED.file, DONE.file and LEFT.file
   first. */
const fs = require('fs');
const path = require('path');

const DECLINED = Object.freeze({ file: 'ended/rates.py', before: 'RATE = 1\nLIMIT = 5\n', old: 'RATE = 1', new: 'RATE = 2' });
const CUT = Object.freeze({ file: 'ended/notes.md', content: '# Notes\n\nKeep the rates small.\n' });
const DONE = Object.freeze({ file: 'ended/limits.py', before: 'LOW = 1\nHIGH = 9\n', old: 'HIGH = 9', new: 'HIGH = 10' });
const BASH = Object.freeze({ command: 'rm -f ended/cache.db', description: 'Remove the cache file' });
const LEFT = Object.freeze({ file: 'ended/totals.py', before: 'TOTAL = 0\n', old: 'TOTAL = 0', new: 'TOTAL = 100' });
const END = 'The rates and the notes were not changed; the limit was raised.';
/* What Claude Code answers a call the user declined, and one the user interrupted. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";
const INTERRUPTED = '[Request interrupted by user for tool use]';

/* The error result of call `id` with `content`, as the program sends it for a call the user declined, with the user's
   reject decision, from which the page knows the call never ran. With `rejected` false, it is the result of a call the
   user interrupted, which says only that. */
function refused(ctx, id, content, rejected = true) {
  ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: true }] }, parent_tool_use_id: null, ...ctx.base(),
    ...(rejected ? { tool_use_result: 'User rejected tool use',
      tool_result_meta: [{ id, non_execution_kind: 'user-rejected', permission_decision: { decision: 'reject', source: 'user_reject' } }] } : {}) });
}

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  const use = (name, input, words) => {
    const id = ctx.id('toolu');
    ctx.answer([...(words ? [{ type: 'text', text: words }] : []), { type: 'tool_use', id, name, input }], 'tool_use');
    return id;
  };
  refused(ctx, use('Edit', { file_path: at(DECLINED.file), old_string: DECLINED.old, new_string: DECLINED.new, replace_all: false }, 'I will change the rate, write notes, raise the limit, clear the cache and set the total.'), DECLINE);
  refused(ctx, use('Write', { file_path: at(CUT.file), content: CUT.content }), INTERRUPTED, false);

  const done = at(DONE.file);
  const id = use('Edit', { file_path: done, old_string: DONE.old, new_string: DONE.new, replace_all: false });
  const was = fs.readFileSync(done, 'utf8');
  fs.writeFileSync(done, was.replace(DONE.old, DONE.new));
  ctx.result(id, `The file ${done} has been updated successfully.`, { filePath: done, oldString: DONE.old, newString: DONE.new, originalFile: was,
    structuredPatch: [{ oldStart: 2, oldLines: 1, newStart: 2, newLines: 1, lines: [`-${DONE.old}`, `+${DONE.new}`] }], userModified: false, replaceAll: false });

  refused(ctx, use('Bash', BASH), DECLINE);
  use('Edit', { file_path: at(LEFT.file), old_string: LEFT.old, new_string: LEFT.new, replace_all: false });
  ctx.answer([{ type: 'text', text: END }], 'end_turn');
  ctx.end(END);
}

module.exports = { play, DECLINED, CUT, DONE, BASH, LEFT, END };
