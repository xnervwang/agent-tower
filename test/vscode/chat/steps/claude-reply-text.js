// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Parts of a Claude Code reply drawn as in the Claude Code panel's new look: the link mark, inline code, a code
   block's text, a wide table, the first paragraph, images it cannot show, and Copy under the pointer. In a dark, a
   light and both high contrast themes, on the stand-in claude program (lib/claude-reply-text.js). */
module.exports = {
  order: 6070,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-reply-text').run({ page, call, check, shot, until, folder: p.folder, root }),
};
