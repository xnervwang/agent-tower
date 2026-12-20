// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Pasted text's Attachment editor beside a Claude Code conversation, closed by its document while the
   conversation's group is the active one: it goes, and the conversation's tab stays open and in front with its
   draft; Enter on the card right after opens it again, on the stand-in claude program (lib/claude-paste-close.js). */
module.exports = {
  order: 3930,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-paste-close').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
