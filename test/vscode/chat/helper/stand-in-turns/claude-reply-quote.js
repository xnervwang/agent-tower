// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for lib/claude-reply-quote.js: `[turn:claude-reply-quote]`
   answers with REPLY, a line, a quote of one line and a last line, in one answer of the model. */

const QUOTED = 'A quoted line.';
const LAST = 'That ends the quote.';
const REPLY = ['Here is what it said:', '', `> ${QUOTED}`, '', LAST].join('\n');

function play(ctx) {
  ctx.answer([{ type: 'text', text: REPLY }], 'end_turn');
  ctx.end(REPLY);
}

module.exports = { play, REPLY, QUOTED, LAST };
