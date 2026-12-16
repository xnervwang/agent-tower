// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-row-waits]`, for the window test of a
   change's row while its own permission request waits (lib/claude-row-waits.js). The model asks to Edit RATES.file,
   held as RATES.before, replacing RATES.old with RATES.new, and waits for the answer. An allow writes the file and the
   call's result is the program's account of it, its structuredPatch with three unchanged lines on each side as Claude
   Code gives it; a deny is the error the program gives a declined call. The model then replies DONE. */
const fs = require('fs');
const path = require('path');

const BEFORE = '# Rates of the plan.\nimport math\n\nNAME = "plan"\nRATE = 0.05\nLIMIT = 100\nDAYS = 30\n\ndef cost(total):\n    return total * RATE\n';
const RATES = Object.freeze({ file: 'waits/rates.py', before: BEFORE, old: 'RATE = 0.05', new: 'RATE = 0.07' });
const DONE = 'The rate is now 0.07.';
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

async function play(ctx) {
  const file = path.join(ctx.cwd, RATES.file);
  const input = { file_path: file, old_string: RATES.old, new_string: RATES.new, replace_all: false };
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'text', text: 'I will raise the rate.' }], 'tool_use');
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Edit', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Edit', display_name: 'Edit', input, tool_use_id: toolId, description: path.basename(file),
    permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  if (answer && answer.behavior === 'allow') {
    const before = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(file, before.replace(RATES.old, RATES.new));
    ctx.result(toolId, `The file ${file} has been updated.`, { filePath: file, oldString: RATES.old, newString: RATES.new, originalFile: before,
      structuredPatch: [{ oldStart: 2, oldLines: 7, newStart: 2, newLines: 7,
        lines: [' import math', ' ', ' NAME = "plan"', '-RATE = 0.05', '+RATE = 0.07', ' LIMIT = 100', ' DAYS = 30', ' '] }],
      userModified: false, replaceAll: false });
  } else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
  }
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, RATES, DONE };
