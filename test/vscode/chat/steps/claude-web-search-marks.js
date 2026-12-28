// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What a Claude Code WebSearch call's row takes from the program besides the words of its result, as the panel
   draws it: a result that ends on "Web search error: <code>" is a failed call's row, and no page is listed where a
   plugin rewrote or screened the result or a hook changed the query; live and from the transcript, on the stand-in
   claude program (lib/claude-web-search-marks.js). */
module.exports = {
  order: 5920,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-web-search-marks').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
