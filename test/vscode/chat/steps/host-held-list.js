// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Conversations the conversation host still has after the setting is turned off, opened from the session list
   (lib/host-held-list.js). */
module.exports = {
  order: 1850,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, w, p, chatUris, front, root }) => require('../lib/host-held-list').run({ page, call, ext, check, shot, until, sleep, frameWith, reload: w.reload, home: p.home, chatHome: p.agentHome, chatUris, front, root }),
};
