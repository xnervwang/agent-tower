// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* On an Antigravity page, agy's read of a skill's SKILL.md is the skill's row, "Skill" and its name, on the stand-in
   agy (lib/antigravity-skill-row.js). */
module.exports = {
  order: 6935,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, root }) => require('../lib/antigravity-skill-row').run({ page, call, check, shot, until, root }),
};
