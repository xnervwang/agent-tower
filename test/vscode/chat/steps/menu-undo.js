// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Undo and Redo from the Command Palette and the Edit menu in the message box, which VS Code would give the chat
   tab's own history, and VS Code's own Undo there when the focus is elsewhere, on Claude Code, Codex and OpenCode
   pages (lib/menu-undo.js). */
module.exports = {
  order: 4500,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root, OUT }) => require('../lib/menu-undo').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root, out: OUT }),
};
