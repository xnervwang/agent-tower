// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 6690,
  needs: [],
  runs: ['fake'],
  run: ({ corpusT }) => require('../lib/corpus-history').run(corpusT),
};
