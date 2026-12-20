// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The "+" and "/" of Codex's own side bar on a new chat's page, with Sketch in them, in a VS Code of its own with only
   that extension, for the comparison with the chat sidebar's Sketch (lib/side-plus-official.js runSketch). */
module.exports = {
  order: 6720,
  needs: [],
  runs: ['fake'],
  run: ({ corpusT }) => require('../lib/side-plus-official').runSketch(corpusT),
};
