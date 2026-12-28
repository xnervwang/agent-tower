// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Select All in the message box kept from VS Code, so that no select all of its own comes back and takes in the next
   key typed, as an @ typed at once into the box just emptied, on a Claude Code, a Codex and an OpenCode page
   (lib/box-select-all.js). */
module.exports = {
  order: 4510,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root, OUT }) => require('../lib/box-select-all').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root, out: OUT }),
};
