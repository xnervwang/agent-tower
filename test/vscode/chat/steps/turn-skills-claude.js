// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* On a Claude Code page, the line after Copy and Bookmark under a turn's last reply that names the skills the turn
   loaded, each a link to its SKILL.md: with the Skill tool, and in a turn you begin with a skill's slash command, the
   skill you typed and the one the model read with Read too; also in a narrow log (lib/turn-skills-claude.js). */
module.exports = {
  order: 4586,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/turn-skills-claude').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
