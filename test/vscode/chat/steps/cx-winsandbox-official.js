// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Windows only: Codex's Windows sandbox not set up, on Codex's own page and on Agent Tower's, both on the codex of
   Codex's extension (lib/cx-winsandbox-official.js). */
const codexNetGuard = require('../../lib/codex-net-guard');
module.exports = {
  order: 6750,
  needs: [],
  runs: ['fake'],
  run: ({ corpusT, page, call, netGuard, env, WIN }) => require('../lib/cx-winsandbox-official').run({ ...corpusT, page, call,
    codexGuard: { program: (prog, o) => codexNetGuard.guardProgram(prog, netGuard, { env, ...o }), env: () => (WIN ? netGuard.env() : {}) } }),
};
