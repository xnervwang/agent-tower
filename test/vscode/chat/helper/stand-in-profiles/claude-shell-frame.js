// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A profile of the stand-in claude program (../claude-stand-in.js) for the window test of the box of what a command
 * running in the foreground has printed (lib/claude-shell-frame.js). It answers get_task_output, the request the engine
 * sends for that box, as Claude Code 2.1.347 does: { output, total_bytes, truncated } for a task that runs, here what the
 * turn of ../stand-in-turns/claude-shell-frame.js says the command has printed; a task it does not know is left to the
 * defaults, which answer it as one they do not know.
 */
const { printed } = require('../stand-in-turns/claude-shell-frame');

function control(request) {
  if (!request || request.subtype !== 'get_task_output') return undefined;
  const out = printed(request.task_id);
  if (typeof out !== 'string') return undefined;
  return { output: out, total_bytes: Buffer.byteLength(out), truncated: false };
}

module.exports = { control };
