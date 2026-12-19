// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-list-usage.js. It
   uses the claude.ai account of stand-in-profiles/claude-limit-words.js, on the plan in CLAUDE_LIMIT_WORDS_PLAN ('pro'
   if unset), and answers get_usage with the usage windows reported so far by the turns in
   stand-in-turns/claude-list-usage.js, plus the plan's usage credits (that file's usageAnswer()). */
const limitWords = require('./claude-limit-words');
const turns = require('../stand-in-turns/claude-list-usage');

function control(request, defaults) {
  if (request.subtype === 'get_usage') return turns.usageAnswer(process.env.CLAUDE_LIMIT_WORDS_PLAN || 'pro');
  return limitWords.control(request, defaults);
}

module.exports = { control };
