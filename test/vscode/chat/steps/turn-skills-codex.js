// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* On a Codex page, the line after Copy, Bookmark and … under a turn's last reply that names the skills whose SKILL.md
   the turn read (lib/cx-timeline-rows.js turnSkills). */
module.exports = {
  order: 1666,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p }) => require('../lib/cx-timeline-rows').turnSkills({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder }),
};
