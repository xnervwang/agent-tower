// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-monitor-started]`, for the window test
 * of a started Monitor's line on a Claude Code page (lib/claude-monitor-started.js): the model runs a Monitor, which the
 * program starts in the background as a shell task, and ends its turn; the watch runs on until the step opens the gate
 * WATCH.end (t7-bg-kit.js), when its task ends. Its output file holds what it printed so far. The ids and words are
 * made up.
 */
const fs = require('fs');
const kit = require('./t7-bg-kit');

const WATCH = Object.freeze({
  input: Object.freeze({ command: 'for i in 1 2 3; do echo beat $i; sleep 30; done', description: 'Beat three times', timeout_ms: 300000 }),
  task: 'u7m3x9kq2',
  printed: 'beat 1\n',
  done: 'The watch runs in the background.',
  end: 'monitor-started-end',
});
const STARTED = `Monitor started (task ${WATCH.task}, expires in 5m unless the source ends first; you get one notice at expiry - re-arm if you still need the watch). You will be notified on each event. Keep working - do not poll or sleep. Events may arrive while you are waiting for the user - an event is not their reply.`;

async function play(ctx) {
  const id = ctx.id('toolu');
  const file = kit.fileOf(`${WATCH.task}.output`);
  fs.writeFileSync(file, WATCH.printed);
  const task = { taskId: WATCH.task, toolId: id, description: WATCH.input.description };
  ctx.answer([{ type: 'tool_use', id, name: 'Monitor', input: WATCH.input }], 'tool_use');
  kit.started(ctx, task);
  ctx.result(id, STARTED, { taskId: WATCH.task, timeoutMs: WATCH.input.timeout_ms, persistent: false, backgroundOutputPath: file });
  ctx.answer([{ type: 'text', text: WATCH.done }], 'end_turn');
  ctx.end(WATCH.done);
  kit.endAt(ctx, WATCH.end, { ...task, file });
}

module.exports = { play, WATCH, STARTED };
