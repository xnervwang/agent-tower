// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:host-big] <how> <tag>`, for the window test
   of an update installed over a release whose host still has busy conversations with long records
   (lib/host-handover-big.js). `big <n> <tag>` answers n replies of BIG.chunk characters each, the first beginning
   BIG.head(tag) and the last ending BIG.tail(tag), and ends the turn with BIG.done(tag); `bg <tag>` runs a command in the
   background, which goes on until the program stops, and ends the turn with BIG.started(tag). */
const kit = require('./t7-bg-kit');

const BIG = Object.freeze({
  chunk: 4 * 1024 * 1024,
  head: (tag) => `bighead-${tag} `,
  tail: (tag) => ` bigtail-${tag}`,
  done: (tag) => `bigdone-${tag}`,
  started: (tag) => `bgstarted-${tag}`,
  command: 'sleep 3600 # left in the background by the host-handover-big step',
});

async function play(ctx, words) {
  const [how, a, b] = String(words || '').trim().split(/\s+/);
  if (how === 'big') {
    const n = Math.max(1, Math.min(64, Number(a) || 1));
    const tag = String(b || 'x');
    for (let i = 0; i < n; i++) {
      const head = i === 0 ? BIG.head(tag) : '';
      const tail = i === n - 1 ? BIG.tail(tag) : '';
      ctx.answer([{ type: 'text', text: `${head}${'x'.repeat(BIG.chunk - head.length - tail.length)}${tail}` }], i === n - 1 ? 'end_turn' : 'tool_use');
    }
    ctx.answer([{ type: 'text', text: BIG.done(tag) }], 'end_turn');
    ctx.end(BIG.done(tag));
    return;
  }
  const tag = String(a || 'x');
  const toolId = ctx.id('toolu');
  const taskId = ctx.id('task');
  const file = kit.fileOf(`${taskId}.output`);
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input: { command: BIG.command, description: 'Wait in the background', run_in_background: true } }], 'tool_use');
  kit.sys(ctx, 'background_tasks_changed', { tasks: [{ task_id: taskId, task_type: 'local_bash', description: 'Wait in the background', start_time: Date.now() }] });
  kit.sys(ctx, 'task_started', { task_id: taskId, tool_use_id: toolId, description: 'Wait in the background', is_backgrounded: true, task_type: 'local_bash' });
  kit.backgroundResult(ctx, toolId, taskId, file);
  ctx.answer([{ type: 'text', text: BIG.started(tag) }], 'end_turn');
  ctx.end(BIG.started(tag));
}

module.exports = { play, BIG };
