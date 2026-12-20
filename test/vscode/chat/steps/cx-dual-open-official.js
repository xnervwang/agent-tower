// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* One Codex conversation open on Codex's own page and in a tab here at once, both running the codex program of
   Codex's extension with one Codex home: messages, Stop, goals and plans from either side, and the conversation as
   read back (lib/cx-dual-open-official.js). */
const codexNetGuard = require('../../lib/codex-net-guard');
module.exports = {
  order: 6740,
  needs: [],
  runs: ['fake'],
  run: ({ corpusT, page, call, ext, w, netGuard, env, WIN }) => require('../lib/cx-dual-open-official').run({ ...corpusT, page, call, ext, win: w,
    codexGuard: { program: (prog, o) => codexNetGuard.guardProgram(prog, netGuard, { env, ...o }), env: () => (WIN ? netGuard.env() : {}) } }),
};
