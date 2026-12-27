// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* On an OpenCode page, the line after Copy and Bookmark under a turn's last reply that names the skills its skill tool
   loaded (lib/turn-skills-opencode.js). */
module.exports = {
  order: 5241,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p }) => require('../lib/turn-skills-opencode').run({ page, call, check, shot, until, folder: p.folder }),
};
