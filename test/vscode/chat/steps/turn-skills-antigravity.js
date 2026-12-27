// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* On an Antigravity page, the line after Copy and Bookmark under a turn's last reply that names the skills whose
   SKILL.md agy read (lib/turn-skills-antigravity.js). */
module.exports = {
  order: 6936,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, root }) => require('../lib/turn-skills-antigravity').run({ page, call, check, shot, until, root }),
};
