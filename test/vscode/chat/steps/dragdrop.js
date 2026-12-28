// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Drags of files on each agent's page in an editor tab and on the side bar's pages: VS Code says to hold Shift when it
   takes a drag from a page, a drop names the paths it left out, a screen reader is told of the files dropped, and the
   side bar's home page takes files from the Explorer as @ references and files from the system, dropped or picked with
   Attach file, as cards, and sends them with the message that starts its conversation (lib/dragdrop-probe.js checks). */
module.exports = {
  order: 6991,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, root }) => require('../lib/dragdrop-probe').checks({ page, call, ext, check, shot, until, sleep, folder: p.folder, root }),
};
