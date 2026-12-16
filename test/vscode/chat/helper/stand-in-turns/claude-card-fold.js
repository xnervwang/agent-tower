// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-card-fold]`, for the window test of
   the row of Claude Code's request card that says how many unchanged lines of its change are left out
   (lib/claude-card-fold.js). The model asks to Edit PLAN.file, held as PLAN.before, replacing PLAN.old with PLAN.new:
   lines 4 to 18 given, of which lines 4 and 18 change, a blank line next to each and 13 lines between, and waits for
   the answer. An allow writes the file and the call's result is the program's account of it; a deny is the error the
   program gives a declined call. The model then replies DONE. */
const fs = require('fs');
const path = require('path');

const PLAN_OLD = 'RATE = 0.05\n\ndef monthly(total):\n    return total / 12\n\ndef yearly(total):\n    return total * 12\n\ndef weekly(total):\n    return total / 52\n\ndef daily(total):\n    return total / 365\n\nLIMIT = 100';
const PLAN = Object.freeze({
  file: 'fold/plan.py',
  before: `# Monthly budget helpers.\nimport math\n\n${PLAN_OLD}\nNAME = "budget"\n`,
  old: PLAN_OLD,
  new: PLAN_OLD.replace('RATE = 0.05', 'RATE = 0.07').replace('LIMIT = 100', 'LIMIT = 120'),
});
const DONE = 'The rate and the limit stay as they were.';
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

async function play(ctx) {
  const file = path.join(ctx.cwd, PLAN.file);
  const input = { file_path: file, old_string: PLAN.old, new_string: PLAN.new, replace_all: false };
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'text', text: 'I will raise the rate and the limit.' }], 'tool_use');
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Edit', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Edit', display_name: 'Edit', input, tool_use_id: toolId, description: path.basename(file),
    permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  if (answer && answer.behavior === 'allow') {
    const before = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(file, before.replace(PLAN.old, PLAN.new));
    ctx.result(toolId, `The file ${file} has been updated.`, { filePath: file, oldString: PLAN.old, newString: PLAN.new, originalFile: before,
      structuredPatch: [
        { oldStart: 1, oldLines: 7, newStart: 1, newLines: 7, lines: [' # Monthly budget helpers.', ' import math', ' ', '-RATE = 0.05', '+RATE = 0.07', ' ', ' def monthly(total):', '     return total / 12'] },
        { oldStart: 15, oldLines: 5, newStart: 15, newLines: 5, lines: [' def daily(total):', '     return total / 365', ' ', '-LIMIT = 100', '+LIMIT = 120', ' NAME = "budget"'] },
      ], userModified: false, replaceAll: false });
  } else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
  }
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, PLAN, DONE };
