// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-call-cost.js: its
   answer to initialize says the program runs on Amazon Bedrock, and it answers get_usage with the session's count that
   the turn stand-in-turns/claude-call-cost.js keeps, as Claude Code answers it with the cost of the calls so far. */
const { COUNT } = require('../stand-in-turns/claude-call-cost');

function control(request, defaults) {
  if (request.subtype === 'initialize') return { ...defaults(request), account: { apiProvider: 'bedrock' } };
  if (request.subtype === 'get_usage') {
    return { session: { total_cost_usd: COUNT.usd, total_api_duration_ms: 0, total_duration_ms: 0, total_lines_added: 0, total_lines_removed: 0, model_usage: {} } };
  }
  return undefined;
}

module.exports = { control };
