// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:t5-signin-refused]`: the turn Claude Code
   plays when it has no sign-in. It calls no model: it makes up the reply of a call that failed (the <synthetic> model,
   with the failure's name in `error`) saying so, and ends the turn with a result that is an error with the same words. */
const WORDS = 'Not logged in · Please run /login';
const NO_USAGE = Object.freeze({ input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 });

async function play(ctx) {
  ctx.out({ type: 'assistant', message: { id: ctx.id('msg'), type: 'message', role: 'assistant', model: '<synthetic>', stop_reason: 'stop_sequence', stop_sequence: '',
    content: [{ type: 'text', text: WORDS }], usage: NO_USAGE }, parent_tool_use_id: null, error: 'authentication_failed', ...ctx.base() });
  ctx.end(WORDS, { is_error: true, total_cost_usd: 0, usage: NO_USAGE, modelUsage: {} });
}

module.exports = { play, WORDS };
