// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for lib/claude-mcp-row-turn-time.js,
   `[turn:claude-mcp-row-turn-time]`, that takes seconds: a first reply FIRST_WAIT_MS after the program read the message,
   and the last one WAIT_MS after that, which ends the turn. */
const FIRST_WAIT_MS = 2000;
const WAIT_MS = 1500;
const FIRST = 'Looking at the folder.';
const CLOSING = 'The folder holds a README.';

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function play(ctx) {
  await pause(FIRST_WAIT_MS);
  ctx.answer([{ type: 'text', text: FIRST }], 'end_turn');
  await pause(WAIT_MS);
  ctx.answer([{ type: 'text', text: CLOSING }], 'end_turn');
  ctx.end(CLOSING, { num_turns: 2 });
}

module.exports = { play, FIRST, CLOSING, FIRST_WAIT_MS, WAIT_MS };
