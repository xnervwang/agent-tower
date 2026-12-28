// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A durable prompt a Claude Code conversation scheduled, still on the Agent map after a window reload that starts its
   program again with no turn, in a dark and a light theme, on the stand-in claude program (lib/claude-durable-reload.js). */
module.exports = {
  order: 5780,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, w, p, root }) => require('../lib/claude-durable-reload').run({ page, call, ext, check, shot, until, reload: w.reload, folder: p.folder, root }),
};
