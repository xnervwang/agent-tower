// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:t7-bg-task]`: the model runs a build in the
 * background with Bash's run_in_background and ends its turn while the build still runs; the build's task ends once the
 * step opens the gate of this turn, with the status the gate's words name ('completed', 'failed' or 'stopped'). The
 * gate of the program's n-th such turn is TASK.gate(n), counted from 1.
 */
const fs = require('fs');
const kit = require('./t7-bg-kit');

const TASK = Object.freeze({
  opening: 'I will run the build in the background.',
  command: 'npm run build',
  description: 'Build in the background',
  closing: 'The build runs in the background.',
  gate: (n) => `task-end-${n}`,
});
/* The turns of this kind the program has played. */
let played = 0;

async function play(ctx) {
  const toolId = ctx.id('toolu'), taskId = ctx.id('task');
  const file = kit.fileOf(`${taskId}.output`);
  fs.writeFileSync(file, 'building\n');
  ctx.answer([{ type: 'text', text: TASK.opening },
    { type: 'tool_use', id: toolId, name: 'Bash', input: { command: TASK.command, description: TASK.description, run_in_background: true } }], 'tool_use');
  kit.started(ctx, { taskId, toolId, description: TASK.description });
  kit.backgroundResult(ctx, toolId, taskId, file);
  ctx.answer([{ type: 'text', text: TASK.closing }], 'end_turn');
  ctx.end(TASK.closing);
  kit.endAt(ctx, TASK.gate(++played), { taskId, toolId, description: TASK.description, file });
}

module.exports = { play, TASK };
