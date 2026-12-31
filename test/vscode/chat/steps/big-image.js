// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An image larger than a message carries, pasted, dropped or picked with Attach file, goes in made smaller on each
   agent's page and on the side bar's home page, as far as that agent's own program makes a large image smaller, and
   the message sent with it gives the program an image it takes (lib/big-image.js). */
module.exports = {
  order: 4151,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, root }) => require('../lib/big-image').run({ page, call, ext, check, shot, until, sleep, folder: p.folder, root }),
};
