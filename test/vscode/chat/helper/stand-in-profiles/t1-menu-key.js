// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/t1-menu-account.js: that
   of t1-menu-picks.js, with an answer to initialize that says the program signs in with an Anthropic API key from
   ANTHROPIC_API_KEY. */
const { withAccount } = require('./t1-menu-picks');

module.exports = { control: withAccount({ apiKeySource: 'ANTHROPIC_API_KEY' }) };
