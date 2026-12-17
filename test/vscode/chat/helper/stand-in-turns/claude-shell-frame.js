// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-shell-frame]`, for the window test of a
   shell call's box and of the box of what a command running in the foreground has printed (lib/claude-shell-frame.js):
   the model runs FRAME.long, whose output is long enough to fold behind its count of more lines, and FRAME.parted, a
   command of 41 characters, whose output is parted from it by a line; then each command of FRAME.live in the
   foreground, each a task of the program's (task_started) whose output so far the profile
   ../stand-in-profiles/claude-shell-frame.js answers get_task_output with, until the step lets it end by writing a file
   of its key in the folder CLAUDE_STAND_IN_GO; the turn ends with FRAME.done. */
const fs = require('fs');
const path = require('path');

const listed = Array.from({ length: 12 }, (_, i) => `file${String(i + 1).padStart(2, '0')}.js`).join('\n');
/* More lines than the box of a running command shows, so that it scrolls. */
const ticks = Array.from({ length: 16 }, (_, i) => `tick ${i + 1}`).join('\n');
const FRAME = Object.freeze({
  opening: 'I will run the commands.',
  long: Object.freeze({ command: 'ls src', description: 'List the source folder', output: listed, more: 7 }),
  parted: Object.freeze({ command: 'ls -la src && echo "all of src is listed"', description: 'List the source folder and say so', output: 'sum.js\nall of src is listed' }),
  live: Object.freeze([
    Object.freeze({ key: 'one', task: 'bframeone1', command: 'sleep 30', description: 'Wait half a minute', printed: 'tick 1\ntick 2\ntick 3\n', oneRow: true }),
    Object.freeze({ key: 'long', task: 'bframelong2', command: 'for i in $(seq 16); do echo "tick $i"; sleep 2; done', description: 'Tick sixteen times', printed: `${ticks}\n`, oneRow: false }),
  ]),
  done: 'SHELL-FRAME-DONE',
});

/* What each command running now has printed, by its task's id, for the profile. */
const running = new Map();
const printed = (task) => running.get(String(task));

/* Resolves once the step lets command `key` end: at once without a folder to wait on. */
function letGo(key) {
  const dir = process.env.CLAUDE_STAND_IN_GO || '';
  if (!dir) return Promise.resolve();
  const file = path.join(dir, key);
  return new Promise((resolve) => {
    const timer = setInterval(() => { if (fs.existsSync(file)) { clearInterval(timer); resolve(); } }, 50);
  });
}

async function play(ctx) {
  ctx.answer([{ type: 'text', text: FRAME.opening }], 'tool_use');
  for (const c of [FRAME.long, FRAME.parted]) {
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name: 'Bash', input: { command: c.command, description: c.description } }], 'tool_use');
    ctx.result(id, c.output, { stdout: c.output, stderr: '', interrupted: false, isImage: false });
  }
  for (const c of FRAME.live) {
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name: 'Bash', input: { command: c.command, description: c.description } }], 'tool_use');
    running.set(c.task, c.printed);
    ctx.out({ type: 'system', subtype: 'task_started', task_id: c.task, tool_use_id: id, description: c.description, is_backgrounded: false, task_type: 'local_bash', ...ctx.base() });
    await letGo(c.key);
    running.delete(c.task);
    ctx.result(id, c.printed.trimEnd(), { stdout: c.printed.trimEnd(), stderr: '', interrupted: false, isImage: false });
  }
  ctx.answer([{ type: 'text', text: FRAME.done }], 'end_turn');
  ctx.end(FRAME.done);
}

module.exports = { play, FRAME, printed };
