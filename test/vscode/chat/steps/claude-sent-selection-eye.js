// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The card of a selection on a sent message on a Claude Code page, as the panel draws it: the editor's selection
   and one added to the message box each end with the eye, Show the text that was sent, which opens the text sent
   for the selection in an editor named Attachment; the card opens the selection's file by Enter and by a click;
   after a reload of the window the editor's selection's eye still opens its text, on the stand-in claude program
   (lib/claude-sent-selection-eye.js). */
module.exports = {
  order: 5930,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root, w }) => require('../lib/claude-sent-selection-eye').run({ page, call, check, shot, until, sleep, folder: p.folder, root, reload: w.reload }),
};
