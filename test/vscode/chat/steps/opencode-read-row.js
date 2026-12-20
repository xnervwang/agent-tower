// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An OpenCode page's rows as the Claude Code page's steps check them, each on a turn the fake backend plays as a
   step gives it (lib/opencode-turns.js): a read's row that opens nothing (lib/opencode-read-row.js); a folder written
   whole from the root on the file's name's line or the next (lib/opencode-whole-folder.js); the new text of an
   edit selected in the file a click on its row opens (lib/opencode-edit-search.js); the figures of a reply over its
   rows of words and thinking (lib/opencode-row-figures.js); Open diff on a waiting change's row once its card is
   folded, opening the request's whole file (lib/opencode-folded-open-diff.js). */
module.exports = {
  order: 5240,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p }) => require('../lib/opencode-read-row').run({ page, call, check, shot, until, folder: p.folder }),
};
