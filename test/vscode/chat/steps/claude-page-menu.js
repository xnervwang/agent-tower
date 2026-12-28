// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code page's right-click menu, matching the Claude Code panel's: on the conversation, Cut, Copy and Paste,
   then Mark as Unread, Rename Conversation, Add to Group... and Fork Conversation; on a link to a web page or a
   file, only the link's two items; on words selected in a reply, Quote Reply Text between the two groups. The
   terminal that Open Claude Code in Terminal starts has Claude Code's logo on its tab. In a dark, a light and the
   high contrast themes, on the stand-in claude program (lib/claude-page-menu.js). */
module.exports = {
  order: 6140,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-page-menu').run({ page, call, check, shot, until, folder: p.folder, root }),
};
