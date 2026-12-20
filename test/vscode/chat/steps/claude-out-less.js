// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The foot of a Claude Code command's whole output where no other fold draws one, a short listing's and a failed
   command's: Show less with the focus where its count of more lines or Show more was, its arrow up and read out as
   its words, Open in editor at its right, in the quiet ink, its words underlined in a high contrast theme; Show less
   folds the box again, the button kept where it was in the view, and Show more is back at once under the short
   listing; from the keyboard too, a held key's repeat doing nothing, in a dark, a light and a high contrast theme,
   on the stand-in claude program (lib/claude-out-less.js). */
module.exports = {
  order: 4970,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-out-less').run({ page, call, check, shot, until, folder: p.folder, root }),
};
