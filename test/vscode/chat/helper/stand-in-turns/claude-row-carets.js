// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-row-carets]`, for the window test of
   the new look's caret at the end of a call's row on a Claude Code page (lib/claude-row-carets.js). The model, without
   asking:
   - edits DECLINED.file, a call whose result is the error the program gives a call the user declined;
   - edits FAILED.file with a text that is not in it, which the program turns down;
   - edits DONE.file, which goes through;
   - writes WRITING.file, a new file, and holds the call's result back until the step writes WRITING.release in the
     conversation's folder, so that the row is caught while the file is written;
   and then asks to run BASH.command, a shell command, and waits for the answer: a deny is the error the program gives a
   declined call, an allow runs nothing and says so. It ends the turn with END. The step writes DECLINED.file,
   FAILED.file and DONE.file first. */
const fs = require('fs');
const path = require('path');

const DECLINED = Object.freeze({ file: 'carets/rates.py', before: 'RATE = 1\nLIMIT = 5\n', old: 'RATE = 1', new: 'RATE = 2' });
const FAILED = Object.freeze({ file: 'carets/limit.js', before: 'const limit = 10;\nmodule.exports = limit;\n', old: 'const limit = 9;', new: 'const limit = 12;' });
const DONE = Object.freeze({ file: 'carets/levels.py', before: 'LOW = 1\nHIGH = 9\n', old: 'HIGH = 9', new: 'HIGH = 10' });
const WRITING = Object.freeze({ file: 'carets/notes.txt', content: 'alpha\nbeta\ngamma\n', release: 'carets/.release' });
const BASH = Object.freeze({ command: 'mkdir -p carets/cache', description: 'Make the cache folder' });
const END = 'The rate stayed, the limit could not be set, the levels were raised and the notes written.';
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

/* The error result of call `id` with `content`, as the program sends that of a call the user declined. */
function declined(ctx, id) {
  ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base(),
    tool_use_result: 'User rejected tool use', tool_result_meta: [{ id, non_execution_kind: 'user-rejected', permission_decision: { decision: 'reject', source: 'user_reject' } }] });
}

/* Resolves once file `file` is there: the step's word that it has read the row it waits on. */
function released(file) {
  return new Promise((resolve) => {
    const timer = setInterval(() => { if (fs.existsSync(file)) { clearInterval(timer); resolve(); } }, 50);
  });
}

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  const use = (name, input, words) => {
    const id = ctx.id('toolu');
    ctx.answer([...(words ? [{ type: 'text', text: words }] : []), { type: 'tool_use', id, name, input }], 'tool_use');
    return id;
  };
  declined(ctx, use('Edit', { file_path: at(DECLINED.file), old_string: DECLINED.old, new_string: DECLINED.new, replace_all: false }, 'I will change the rate, the limit and the levels and write the notes.'));

  const failed = use('Edit', { file_path: at(FAILED.file), old_string: FAILED.old, new_string: FAILED.new, replace_all: false });
  const words = `String to replace not found in file.\nString: ${FAILED.old}`;
  ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: failed, content: `<tool_use_error>${words}</tool_use_error>`, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base(), tool_use_result: `Error: ${words}`, tool_result_meta: [{ id: failed, file_refusal: { reason: 'text_not_found' } }] });

  const done = at(DONE.file);
  const id = use('Edit', { file_path: done, old_string: DONE.old, new_string: DONE.new, replace_all: false });
  const was = fs.readFileSync(done, 'utf8');
  fs.writeFileSync(done, was.replace(DONE.old, DONE.new));
  ctx.result(id, `The file ${done} has been updated successfully.`, { filePath: done, oldString: DONE.old, newString: DONE.new, originalFile: was,
    structuredPatch: [{ oldStart: 2, oldLines: 1, newStart: 2, newLines: 1, lines: [`-${DONE.old}`, `+${DONE.new}`] }], userModified: false, replaceAll: false });

  const notes = at(WRITING.file);
  const write = use('Write', { file_path: notes, content: WRITING.content });
  await released(at(WRITING.release));
  fs.mkdirSync(path.dirname(notes), { recursive: true });
  fs.writeFileSync(notes, WRITING.content);
  ctx.result(write, `File created successfully at: ${notes}`, { type: 'create', filePath: notes, content: WRITING.content, structuredPatch: [] });

  const bash = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: bash, name: 'Bash', input: BASH }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', display_name: 'Bash', input: BASH, tool_use_id: bash, description: BASH.description });
  if (answer && answer.behavior === 'allow') ctx.result(bash, '(Bash completed with no output)', { stdout: '', stderr: '', interrupted: false, isImage: false });
  else declined(ctx, bash);
  ctx.answer([{ type: 'text', text: END }], 'end_turn');
  ctx.end(END);
}

module.exports = { play, DECLINED, FAILED, DONE, WRITING, BASH, END };
