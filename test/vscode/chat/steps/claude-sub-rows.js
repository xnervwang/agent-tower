// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A subagent's parts on a Claude Code page once it has ended: the filter's button "Show: All", with no fill, 26px
   tall and its focus ring 1px outside it; the Agent call's row, which opens to just its prompt after the word
   Prompt, with a caret after its description and no box for the call's result; and in the agent map, this
   conversation's 3px ring and the subagent's second line unwrapped. In a dark and a light theme, on the stand-in
   claude program (lib/claude-sub-rows.js). */
module.exports = {
  order: 6110,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-sub-rows').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
