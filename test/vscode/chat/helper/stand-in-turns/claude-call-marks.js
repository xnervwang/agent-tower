// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-call-marks]`, for the window test of
   the marks on a Claude Code call's row (lib/claude-call-marks.js): the model runs a Python command that fails with
   exit code 1 and a traceback, then a command of one line long enough to wrap in any box, and ends the turn with
   OUT.done. */
const OUT = Object.freeze({
  opening: 'I will run the two commands.',
  failed: Object.freeze({
    command: 'python3 -c "import nosuchmodule"',
    description: 'Import a missing module',
    output: 'Traceback (most recent call last):\n  File "<string>", line 1, in <module>\nModuleNotFoundError: No module named \'nosuchmodule\'',
  }),
  long: Object.freeze({
    command: `wc -l ${Array.from({ length: 24 }, (_, i) => `expenses/module_${i + 1}.py`).join(' ')}`,
    description: 'Count lines',
    output: '  480 total',
  }),
  done: 'CALL-MARKS-DONE',
});

async function play(ctx) {
  ctx.answer([{ type: 'text', text: OUT.opening }], 'tool_use');
  const failed = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: failed, name: 'Bash', input: { command: OUT.failed.command, description: OUT.failed.description } }], 'tool_use');
  const content = `Exit code 1\n${OUT.failed.output}`;
  ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: failed, content, is_error: true }] }, parent_tool_use_id: null, ...ctx.base(),
    tool_use_result: `Error: ${content}` });
  const long = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: long, name: 'Bash', input: { command: OUT.long.command, description: OUT.long.description } }], 'tool_use');
  ctx.result(long, OUT.long.output, { stdout: OUT.long.output, stderr: '', interrupted: false, isImage: false });
  ctx.answer([{ type: 'text', text: OUT.done }], 'end_turn');
  ctx.end(OUT.done);
}

module.exports = { play, OUT };
