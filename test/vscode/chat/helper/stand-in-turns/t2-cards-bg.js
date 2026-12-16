// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:t2-cards-bg] <file>`, for the window test's
   Run in background on a call's card (lib/t2-cards-bg.js): the model runs SLEEP.command in the foreground, and the
   program says it has become a task it could move to the background (task_started, not backgrounded), as Claude Code
   says of a command that has run for a few seconds. The command runs until <file> appears in the folder, which the
   test writes once it has seen what it looks for, or for at most a minute; then its result comes and the turn ends.
   How the program answers background_tasks meanwhile is up to the channel's profile (stand-in-profiles/t2-cards-bg.js). */
const fs = require('fs');
const path = require('path');

const SLEEP = Object.freeze({ command: 'sleep 30', description: 'Wait for the server', output: 'done' });
const LONGEST_MS = 60000;

async function play(ctx, words) {
  const name = String(words || '').trim();
  const release = name && path.basename(name) === name ? path.join(ctx.cwd, name) : '';
  const toolId = ctx.id('toolu');
  const input = { command: SLEEP.command, description: SLEEP.description };
  ctx.answer([{ type: 'text', text: 'I will wait for the server.' }, { type: 'tool_use', id: toolId, name: 'Bash', input }], 'tool_use');
  ctx.out({ type: 'system', subtype: 'task_started', task_id: ctx.id('task'), tool_use_id: toolId, task_type: 'local_bash', description: SLEEP.description,
    is_backgrounded: false, ...ctx.base() });
  for (const end = Date.now() + LONGEST_MS; Date.now() < end && !(release && fs.existsSync(release));) await new Promise((r) => setTimeout(r, 100));
  ctx.result(toolId, SLEEP.output, { stdout: SLEEP.output, stderr: '', interrupted: false, isImage: false });
  ctx.answer([{ type: 'text', text: 'The server is up.' }], 'end_turn');
  ctx.end('The server is up.');
}

module.exports = { play, SLEEP };
