// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What Codex's own page shows of a few of its switches, in a VS Code of its own with only that extension, for the
   comparison with Agent Tower's Codex pages (lib/cx-scope-official.js). */
module.exports = {
  order: 6700,
  needs: [],
  runs: ['fake'],
  run: ({ corpusT }) => require('../lib/cx-scope-official').run(corpusT),
};
