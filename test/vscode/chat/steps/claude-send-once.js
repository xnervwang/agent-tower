// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A message a claude-* step sends with send() of lib/t1-menu.js goes once while the extension host takes longer than
   three seconds to have the page draw it, the stand-in claude program slow to start, and words the box lost just
   before Enter are typed again and go once; the same words sent twice show twice (lib/claude-send-once.js). */
module.exports = {
  order: 3520,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-send-once').run({ page, call, check, shot, until, folder: p.folder, root }),
};
