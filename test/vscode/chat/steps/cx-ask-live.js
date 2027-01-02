// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A question Codex's model asks with request_user_input, on codex itself with a model stand-in on 127.0.0.1 that
   config.toml names (lib/cx-ask-live.js): a card to answer, in a tab and in the side bar, and the turn going on. */
const codexNetGuard = require('../../lib/codex-net-guard');
module.exports = {
  order: 1680,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, frameWith, p, root, OUT, netGuard, env, WIN }) => require('../lib/cx-ask-live').run({ page, call, ext, check, shot, until, frameWith, folder: p.folder, root, out: OUT,
    codexGuard: { program: (prog, o) => codexNetGuard.guardProgram(prog, netGuard, { env, ...o }), env: () => (WIN ? netGuard.env() : {}) } }),
};
