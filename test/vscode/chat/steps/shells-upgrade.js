// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* From Agent Tower 1.1.0 with the replaced extensions kept to this build with their last releases, in a VS Code of
   its own (lib/shells-upgrade.js); it needs no corpus. */
module.exports = {
  order: 6790,
  needs: [],
  runs: ['fake'],
  run: ({ corpusT }) => require('../lib/shells-upgrade').run(corpusT),
};
