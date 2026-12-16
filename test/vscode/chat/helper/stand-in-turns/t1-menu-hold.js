// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:t1-menu-hold] <file>`: the model says
   HOLDING, then the turn goes on until the file named exists, and ends with RELEASED; it ends so after LONGEST too. */
const fs = require('fs');

const HOLDING = 'Holding until the test lets go.';
const RELEASED = 'Released.';
const LONGEST = 120000;
const EVERY = 100;

async function play(ctx, words) {
  const file = words.trim();
  ctx.answer([{ type: 'text', text: HOLDING }], 'end_turn');
  const end = Date.now() + LONGEST;
  while (file && !fs.existsSync(file) && Date.now() < end) await new Promise((r) => setTimeout(r, EVERY));
  ctx.answer([{ type: 'text', text: RELEASED }], 'end_turn');
  ctx.end(RELEASED);
}

module.exports = { play, HOLDING, RELEASED };
