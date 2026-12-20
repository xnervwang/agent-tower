// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An image pasted into the message box opens larger from its thumbnail on each agent's page, Esc gives the focus back
   to the box with the image still in it, and its × opens nothing (lib/composer-image-view.js). */
module.exports = {
  order: 4150,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/composer-image-view').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
