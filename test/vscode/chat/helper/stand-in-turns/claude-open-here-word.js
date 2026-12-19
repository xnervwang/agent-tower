// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for lib/claude-other-process.js: `[turn:claude-open-here-word]`
   answers with WORD alone, in one answer of the model. The stand-in numbers its replies and calls from one again in
   each process it runs, so the answer's id is taken past the numbers an earlier process of the same conversation used
   for a whole turn: with the same id, the page would take this answer for that process's. */

const WORD = 'DRAFTED';
const SKIPPED = 1000;

function play(ctx) {
  for (let i = 0; i < SKIPPED; i++) ctx.id('skip');
  ctx.answer([{ type: 'text', text: WORD }], 'end_turn');
  ctx.end(WORD);
}

module.exports = { play, WORD };
