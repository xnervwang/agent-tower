// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-crash-resume]`, for the window test of
   a Claude Code conversation whose conversation host is killed while its turn runs (lib/claude-crash-resume.js). The
   model writes LINES.count numbered lines, one answer each, LINES.gapMs apart, so that the host can be killed between
   two of them and the checkpoint the conversation keeps as it runs is then behind what the page shows; then it ends
   the turn with LINES.done. */
const LINES = Object.freeze({ count: 30, gapMs: 150, done: 'Every line is written.' });
/* The words of line `n`, from 1. */
const lineOf = (n) => `Crash line ${String(n).padStart(2, '0')}.`;

async function play(ctx) {
  for (let n = 1; n <= LINES.count; n++) {
    ctx.answer([{ type: 'text', text: lineOf(n) }], 'tool_use');
    await new Promise((resolve) => setTimeout(resolve, LINES.gapMs));
  }
  ctx.answer([{ type: 'text', text: LINES.done }], 'end_turn');
  ctx.end(LINES.done);
}

module.exports = { play, LINES, lineOf };
