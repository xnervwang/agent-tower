// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A file's call rows on a narrow Claude Code page, its name whole and its folder cut at its start (lib/tool-file-row.js). */
module.exports = {
  order: 1860,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/tool-file-row').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
