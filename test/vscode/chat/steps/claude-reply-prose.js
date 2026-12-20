// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code reply's markdown as the Claude Code panel's new look draws it: its inks, headings, bold, the room
   between its blocks, its lists, code in a line, links and code blocks with their copy button, in Dark Modern, Light
   Modern and Default High Contrast, on the stand-in claude program (lib/claude-reply-prose.js). */
module.exports = {
  order: 4560,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-reply-prose').run({ page, call, check, shot, until, folder: p.folder, root }),
};
