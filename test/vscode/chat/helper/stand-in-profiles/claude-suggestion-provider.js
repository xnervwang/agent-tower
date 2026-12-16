// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-suggestion-provider.js:
   its answer to initialize says the program runs on Amazon Bedrock. CLAUDE_SUGGESTION_PROVIDER_LOG, when set, names a
   file it appends a JSON line to for initialize ({ subtype, promptSuggestions }) and for each
   set_prompt_suggestions_paused ({ subtype, paused }). */
const fs = require('fs');

function note(line) {
  if (!process.env.CLAUDE_SUGGESTION_PROVIDER_LOG) return;
  try { fs.appendFileSync(process.env.CLAUDE_SUGGESTION_PROVIDER_LOG, `${JSON.stringify(line)}\n`); } catch (_) { /* no log */ }
}

function control(request, defaults) {
  if (request.subtype === 'initialize') {
    note({ subtype: request.subtype, promptSuggestions: request.promptSuggestions });
    return { ...defaults(request), account: { apiProvider: 'bedrock' } };
  }
  if (request.subtype === 'set_prompt_suggestions_paused') {
    note({ subtype: request.subtype, paused: request.paused });
    return {};
  }
  return undefined;
}

module.exports = { control };
