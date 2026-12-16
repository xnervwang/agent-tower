// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-suggestion-provider]`, for the window
   test of Claude Code's prompt suggestions on a third-party provider (lib/claude-suggestion-provider.js): the program
   sends its prompt suggestion PROVIDER.suggestion whatever it was started with, as a program that does not keep to
   promptSuggestions would, then the model answers PROVIDER.reply and the turn ends; a page that shows the turn's end
   has had the suggestion. */
const PROVIDER = Object.freeze({ suggestion: 'Name one fruit, one word only.', reply: 'Plum' });

async function play(ctx) {
  ctx.out({ type: 'prompt_suggestion', suggestion: PROVIDER.suggestion, ...ctx.base() });
  ctx.answer([{ type: 'text', text: PROVIDER.reply }], 'end_turn');
  ctx.end(PROVIDER.reply);
}

module.exports = { play, PROVIDER };
