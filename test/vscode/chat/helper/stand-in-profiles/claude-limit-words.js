// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for the turns of stand-in-turns/claude-limit-words.js
   (test/vscode/chat/lib/claude-limit-words.js and test/parts/96og-claude-limit-words.js): it signs in with a claude.ai
   account, ACCOUNT, on the plan CLAUDE_LIMIT_WORDS_PLAN names ('pro' unless set), as the program's answer to initialize
   says it; its list has Opus 5.5 and Fable 5.2, and set_model moves to the model it names, which get_settings then says
   it applies; and each mcp_message it is sent is appended as a JSON line ({ server, method }) to CLAUDE_LIMIT_WORDS_LOG,
   when set, and answered as the program answers a server's notification. */
const fs = require('fs');

const ACCOUNT = Object.freeze({ email: 'limits@example.invalid', organization: 'Example Org' });
const MODELS = Object.freeze([
  Object.freeze({ value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default', description: 'Opus 5.5', supportsEffort: false }),
  Object.freeze({ value: 'claude-opus-5-5', resolvedModel: 'claude-opus-5-5', displayName: 'Opus 5.5', description: 'For complex work', supportsEffort: false }),
  Object.freeze({ value: 'claude-fable-5-2', resolvedModel: 'claude-fable-5-2', displayName: 'Fable 5.2', description: 'For the hardest work', supportsEffort: false }),
]);

/* The model set_model last moved to, '' until then. */
let picked = '';

function control(request, defaults) {
  if (request.subtype === 'initialize') {
    return { ...defaults(request), models: MODELS.map((m) => ({ ...m })),
      account: { ...ACCOUNT, subscriptionType: process.env.CLAUDE_LIMIT_WORDS_PLAN || 'pro', tokenSource: 'claude.ai', apiProvider: 'firstParty' } };
  }
  if (request.subtype === 'set_model') { picked = typeof request.model === 'string' ? request.model : ''; return {}; }
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    const m = MODELS.find((x) => x.value === picked);
    return { ...d, applied: { ...d.applied, model: m ? m.resolvedModel : 'claude-opus-5-5' } };
  }
  if (request.subtype === 'mcp_message') {
    const message = request.message && typeof request.message === 'object' ? request.message : {};
    if (process.env.CLAUDE_LIMIT_WORDS_LOG) {
      try { fs.appendFileSync(process.env.CLAUDE_LIMIT_WORDS_LOG, `${JSON.stringify({ server: request.server_name || '', method: message.method || '' })}\n`); } catch (_) { /* not logged */ }
    }
    return { mcp_response: { jsonrpc: '2.0', result: {}, id: 0 } };
  }
  return undefined;
}

module.exports = { control, MODELS, ACCOUNT };
