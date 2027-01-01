// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* Each conversation of test/vscode/chat/compare/ pictured in Codex's own page and in Agent Tower's, side by side in
   <out>/compare (lib/cx-compare.js): each of cx-compare, cx-compare-turns, cx-compare-work-items and
   cx-compare-work-live pictures its share of them (STEPS there), cx-compare the first. */
const compare = require('../lib/cx-compare');
module.exports = {
  order: 6520,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, OUT, compared }) => compare.run({ page, call, check, shot, until, sleep, out: OUT, prepared: compared }, 'cx-compare'),
};
