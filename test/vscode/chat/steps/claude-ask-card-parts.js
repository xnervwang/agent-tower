// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Parts of Claude Code's question card as the Claude Code panel's new look draws them: the main button's edge,
   fill and weight at rest, under the pointer and from the keys, the fold button's name, the keys' rings round the
   fold button and round a header, the question's words in paragraphs, and one question's header cut while its card
   fits, in a dark, a light and both high contrast themes, on the stand-in claude program (lib/claude-ask-card-parts.js). */
module.exports = {
  order: 3970,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-ask-card-parts').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
