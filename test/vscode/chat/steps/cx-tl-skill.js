// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* On a Codex page, a command that reads a skill's SKILL.md is named by the skill, on its row and on Focus view's line
   (lib/cx-timeline-rows.js skill). */
module.exports = {
  order: 1665,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p }) => require('../lib/cx-timeline-rows').skill({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder }),
};
