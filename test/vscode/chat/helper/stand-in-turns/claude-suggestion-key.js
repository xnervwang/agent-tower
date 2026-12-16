// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-suggestion-key] <part>`, for the
   window test of how Claude Code's prompt suggestion is drawn in the empty message box (lib/claude-suggestion-key.js).
   The model answers, KEY.replies[part], and after the turn's result the program sends its prompt suggestion, as it
   sends one: KEY.short for `short`, KEY.long, longer than the box is wide, for `long`. */
const KEY = Object.freeze({
  replies: Object.freeze({ short: 'Parsed the three files.', long: 'Parsed the four files.' }),
  short: 'Write a test for the parser',
  long: 'Rewrite the parser so that every token it reads keeps the line and the column it started on, then add a test '
    + 'for each kind of token and for each error message it gives, and run the whole suite again before you tell me '
    + 'which of those tests fail and why each of them does',
});

async function play(ctx, words) {
  const part = String(words || '').trim() === 'long' ? 'long' : 'short';
  ctx.answer([{ type: 'text', text: KEY.replies[part] }], 'end_turn');
  ctx.end(KEY.replies[part]);
  ctx.out({ type: 'prompt_suggestion', suggestion: KEY[part], ...ctx.base() });
}

module.exports = { play, KEY };
