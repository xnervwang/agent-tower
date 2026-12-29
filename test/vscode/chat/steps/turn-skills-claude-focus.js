// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* On a Claude Code page with Focus view on, the line after Copy and Bookmark under a turn's last reply that names the
   skills the turn read: the skill you loaded by typing its slash command, the one the model read with Read and the one
   it loaded with the Skill tool, each a link to its SKILL.md; and the skill of a slash command you sent while another
   turn ran, named under its own turn's reply (lib/turn-skills-claude.js runFocus). */
module.exports = {
  order: 4587,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/turn-skills-claude').runFocus({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
