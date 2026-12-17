// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-row-answered]`, for the window test of
   a change's row once its own permission request is answered and before the call's result comes
   (lib/claude-row-answered.js). The model asks to Edit LEVELS.file, held as LEVELS.before, replacing LEVELS.old with
   LEVELS.new; then to Write the new file NEW.file with NEW.content; then to Edit LEVELS.file again, replacing
   LEVELS.new with LEVELS.next. Each waits for the answer. An allow makes the change at once, as the program runs the
   call, and the call's result, the program's account of the change, comes only once the file RELEASE[i] (in order:
   the Edit, the Write, the second Edit) is in the working folder, as a call slow to give its result, for at most
   LONGEST_MS; a deny is the error the program gives a declined call, at once. The model then replies DONE. */
const fs = require('fs');
const path = require('path');

const BEFORE = '# Levels of the plan.\nimport math\n\nNAME = "plan"\nLEVEL = 3\nLIMIT = 100\nDAYS = 30\n\ndef cost(total):\n    return total * LEVEL\n';
const LEVELS = Object.freeze({ file: 'answered/levels.py', before: BEFORE, old: 'LEVEL = 3', new: 'LEVEL = 4', next: 'LEVEL = 5' });
const NEW = Object.freeze({ file: 'answered/levels2.py', content: 'LEVEL_A = 1\nLEVEL_B = 2\n' });
const RELEASE = Object.freeze(['answered/go-edit', 'answered/go-write', 'answered/go-again']);
const DONE = 'The files are as asked.';
const LONGEST_MS = 120000;
const EVERY_MS = 100;
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

/* Until file `file` is there, or LONGEST_MS has passed. */
async function released(file) {
  for (const end = Date.now() + LONGEST_MS; Date.now() < end && !fs.existsSync(file);) await new Promise((r) => setTimeout(r, EVERY_MS));
}

/* Asks for tool `name` with `input` on `file` and waits for the answer; on an allow, `make()` makes the change and gives
   the result's account of it, which is sent once `release` is there. */
async function asks(ctx, name, input, file, make, release) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: name, display_name: name, input, tool_use_id: toolId, description: path.basename(file),
    permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  if (answer && answer.behavior === 'allow') {
    const { words, account } = make();
    await released(path.join(ctx.cwd, release));
    ctx.result(toolId, words, account);
  } else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
  }
}

/* The account of an Edit of `levels` from `from` to `to`, its text `before` it. */
const editAccount = (levels, before, from, to) => ({ filePath: levels, oldString: from, newString: to, originalFile: before,
  structuredPatch: [{ oldStart: 2, oldLines: 7, newStart: 2, newLines: 7,
    lines: [' import math', ' ', ' NAME = "plan"', `-${from}`, `+${to}`, ' LIMIT = 100', ' DAYS = 30', ' '] }],
  userModified: false, replaceAll: false });

async function play(ctx) {
  const levels = path.join(ctx.cwd, LEVELS.file);
  const made = path.join(ctx.cwd, NEW.file);
  const edit = (from, to) => () => {
    const before = fs.readFileSync(levels, 'utf8');
    fs.writeFileSync(levels, before.replace(from, to));
    return { words: `The file ${levels} has been updated.`, account: editAccount(levels, before, from, to) };
  };
  ctx.answer([{ type: 'text', text: 'I will raise the level, add the second file, then raise the level again.' }], 'tool_use');
  await asks(ctx, 'Edit', { file_path: levels, old_string: LEVELS.old, new_string: LEVELS.new, replace_all: false }, levels, edit(LEVELS.old, LEVELS.new), RELEASE[0]);
  await asks(ctx, 'Write', { file_path: made, content: NEW.content }, made, () => {
    fs.writeFileSync(made, NEW.content);
    return { words: `File created successfully at: ${made}`, account: { type: 'create', filePath: made, content: NEW.content,
      structuredPatch: [{ oldStart: 0, oldLines: 0, newStart: 1, newLines: 2, lines: ['+LEVEL_A = 1', '+LEVEL_B = 2'] }], originalFile: null } };
  }, RELEASE[1]);
  await asks(ctx, 'Edit', { file_path: levels, old_string: LEVELS.new, new_string: LEVELS.next, replace_all: false }, levels, edit(LEVELS.new, LEVELS.next), RELEASE[2]);
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, LEVELS, NEW, RELEASE, DONE };
