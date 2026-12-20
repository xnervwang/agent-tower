// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The message box's keys around Enter, pressed with each system's own shortcuts: Shift+Enter, Alt+Enter and Ctrl+J
   as new lines, Enter and Ctrl+Enter sending, with the @ list open and with useCtrlEnterToSend on; on a Claude Code,
   a Codex and an OpenCode page and the side bar's home page (lib/box-enter-keys.js). */
module.exports = {
  order: 4530,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p, root, OUT }) => require('../lib/box-enter-keys').run({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder, root, out: OUT }),
};
