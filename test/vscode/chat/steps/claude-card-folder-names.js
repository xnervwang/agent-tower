// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The folder line of a Claude Code Write's card for a file whose name is not plain: the whole path with the name at
   its end, data-has-name on it and the card's title held to four lines; a plain name's folder alone, the title not
   held; in a dark and a light theme, on the stand-in claude program (lib/claude-card-folder-names.js). */
module.exports = {
  order: 3730,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-card-folder-names').run({ page, call, check, shot, until, folder: p.folder, root }),
};
