// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-exit-help]`, for the window test of
   the box over the log once the claude program quits while a turn runs (lib/claude-exit-help.js): the model starts to
   answer, and then the program is killed with SIGKILL before the turn ends, as when it is killed from outside. */
const EXIT = Object.freeze({ words: 'Lighthouses have kept sailors off the rocks for' });

async function play(ctx) {
  ctx.answer([{ type: 'text', text: EXIT.words }], 'tool_use');
  await new Promise((resolve) => setTimeout(resolve, 400));
  process.kill(process.pid, 'SIGKILL');
  await new Promise(() => {});
}

module.exports = { play, EXIT };
