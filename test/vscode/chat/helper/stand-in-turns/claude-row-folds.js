// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-row-folds]`, for the window test of a
   change's row while its own permission request waits with its card folded to its title (lib/claude-row-folds.js).
   The model asks to Edit LEVELS.file, held as LEVELS.before, replacing LEVELS.old with LEVELS.new, and waits for the
   answer; then it asks to Write the new file NEW.file with NEW.content, and waits again. An allow makes the change and
   the call's result is the program's account of it, as Claude Code gives it; a deny is the error the program gives a
   declined call. The model then replies DONE. */
const fs = require('fs');
const path = require('path');

const BEFORE = '# Levels of the plan.\nimport math\n\nNAME = "plan"\nLEVEL = 3\nLIMIT = 100\nDAYS = 30\n\ndef cost(total):\n    return total * LEVEL\n';
const LEVELS = Object.freeze({ file: 'folds/levels.py', before: BEFORE, old: 'LEVEL = 3', new: 'LEVEL = 4' });
const NEW = Object.freeze({ file: 'folds/levels2.py', content: 'LEVEL_A = 1\nLEVEL_B = 2\n' });
const DONE = 'Both files are as asked.';
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

/* Asks for tool `name` with `input` on `file` and waits for the answer; on an allow, `make()` makes the change and gives
   the result's account of it. */
async function asks(ctx, name, input, file, make) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: name, display_name: name, input, tool_use_id: toolId, description: path.basename(file),
    permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  if (answer && answer.behavior === 'allow') {
    const { words, account } = make();
    ctx.result(toolId, words, account);
  } else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
  }
}

async function play(ctx) {
  const levels = path.join(ctx.cwd, LEVELS.file);
  const made = path.join(ctx.cwd, NEW.file);
  ctx.answer([{ type: 'text', text: 'I will raise the level, then add the second file.' }], 'tool_use');
  await asks(ctx, 'Edit', { file_path: levels, old_string: LEVELS.old, new_string: LEVELS.new, replace_all: false }, levels, () => {
    const before = fs.readFileSync(levels, 'utf8');
    fs.writeFileSync(levels, before.replace(LEVELS.old, LEVELS.new));
    return { words: `The file ${levels} has been updated.`, account: { filePath: levels, oldString: LEVELS.old, newString: LEVELS.new, originalFile: before,
      structuredPatch: [{ oldStart: 2, oldLines: 7, newStart: 2, newLines: 7,
        lines: [' import math', ' ', ' NAME = "plan"', '-LEVEL = 3', '+LEVEL = 4', ' LIMIT = 100', ' DAYS = 30', ' '] }],
      userModified: false, replaceAll: false } };
  });
  await asks(ctx, 'Write', { file_path: made, content: NEW.content }, made, () => {
    fs.writeFileSync(made, NEW.content);
    return { words: `File created successfully at: ${made}`, account: { type: 'create', filePath: made, content: NEW.content,
      structuredPatch: [{ oldStart: 0, oldLines: 0, newStart: 1, newLines: 2, lines: ['+LEVEL_A = 1', '+LEVEL_B = 2'] }], originalFile: null } };
  });
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, LEVELS, NEW, DONE };
