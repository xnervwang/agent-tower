// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/mode-menu-rows.js: the models
   and answers of claude-look-sizes.js, each model listed as one that runs auto mode (supportsAutoMode), as Claude Code
   lists its models for an account that can use auto mode, so that the Mode menu has Claude Code's four modes. */
const sizes = require('./claude-look-sizes');
const auto = require('./t2-cards-auto');

function control(request, defaults) {
  if (request && request.subtype === 'initialize') return auto.control(request, (r) => sizes.control(r, defaults));
  return sizes.control(request, defaults);
}

module.exports = { control };
