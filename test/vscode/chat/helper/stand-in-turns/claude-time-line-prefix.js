// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-time-line-prefix]`, used by the
   window test of what comes first on a reply's first line (lib/claude-time-line-prefix.js): the model answers
   with PREFIX.heading, a reply that starts with a heading, or with PREFIX.para, one that starts with a paragraph, when
   the message has `para` after the tag. */
const PREFIX = Object.freeze({
  heading: '# Spending report for the quarter\n\nThe totals are in the table below.',
  headingLast: 'The totals are in the table below.',
  para: 'The paragraph starts the reply, its time line under its words.',
});

async function play(ctx, words) {
  const text = /\bpara\b/.test(String(words || '')) ? PREFIX.para : PREFIX.heading;
  ctx.answer([{ type: 'text', text }], 'end_turn');
  ctx.end(text);
}

module.exports = { play, PREFIX };
