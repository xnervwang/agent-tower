// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The keys of the pages' other boxes and three keys kept from VS Code: Alt+Enter puts a new line in each box of
   several lines, Ctrl+O opens the thinking rows and is kept from VS Code once a page takes it, and a Mac's Ctrl+F
   and Ctrl+P work in a field; on Claude Code, Codex and OpenCode pages, a plan's tab and the side bar's home page
   (lib/box-other-keys.js). */
module.exports = {
  order: 4540,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p, root, OUT }) => require('../lib/box-other-keys').run({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder, root, out: OUT }),
};
