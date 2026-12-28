// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The message box's editing keys, pressed with each system's own shortcuts: Select All, the keys that move the
   caret and delete, with and without Shift, a Mac's Emacs keys, Undo and Redo, cut, copy and paste, a pick from the
   list of files and a long paste each taken back by Undo, on a Claude Code, a Codex and an OpenCode page
   (lib/box-edit-keys.js). */
module.exports = {
  order: 4520,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root, OUT }) => require('../lib/box-edit-keys').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root, out: OUT }),
};
