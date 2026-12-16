// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:t7-bg-lint]`, for the reason Focus view
 * gives beside Run in background: the model lints the sources in the foreground with Bash, whose command becomes a task
 * the program can move to the background at once; when the engine asks to move it, the stand-in's profile t7-bg-move
 * says it did not (it had just finished), and the call's result comes once the step opens gate LINT.gate.
 */
const kit = require('./t7-bg-kit');
const move = require('../stand-in-profiles/t7-bg-move');

const LINT = Object.freeze({
  command: 'npm run lint',
  description: 'Lint the sources',
  output: 'No lint errors.',
  closing: 'The sources are clean.',
  gate: 'lint-end',
});

async function play(ctx) {
  const toolId = ctx.id('toolu'), taskId = ctx.id('task');
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input: { command: LINT.command, description: LINT.description } }], 'tool_use');
  move.offer(toolId, false);
  kit.foreground(ctx, { taskId, toolId, description: LINT.description });
  await kit.gate(LINT.gate);
  ctx.result(toolId, LINT.output, { stdout: LINT.output, stderr: '', interrupted: false, isImage: false });
  ctx.answer([{ type: 'text', text: LINT.closing }], 'end_turn');
  ctx.end(LINT.closing);
}

module.exports = { play, LINT };
