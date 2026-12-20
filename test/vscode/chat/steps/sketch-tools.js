// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Sketch's editor on one page: the pen and its pressure, Undo and Redo, the colours, the slider, the eraser, Esc while
   drawing, the message box's chords, closing over a drawing and the drawer of a narrow chat (lib/sketch-tools.js). */
module.exports = {
  order: 4170,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/sketch-tools').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
