// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A new Codex conversation's first message, in a tab, in the sidebar's empty view and from New Codex Conversation in
   the Sidebar: the conversation it starts takes over the page it was typed on, which is not loaded again, and no tab
   is opened or closed for it; before it the page offers no Branch chat (lib/cx-firstsend.js). */
module.exports = {
  order: 5220,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith }) => require('../lib/cx-firstsend').run({ page, call, ext, check, shot, until, sleep, frameWith }),
};
