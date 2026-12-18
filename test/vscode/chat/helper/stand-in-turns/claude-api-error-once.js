// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-api-error-once] <kind> <shape>`,
 * used by the window test of a Claude Code turn that ends in an API error (lib/claude-api-error-once.js). The model call
 * fails in the way `kind` names (a key of FAILURES: a call that timed out, a rate limit, a prompt too long, a key that
 * was refused, an overloaded provider), given in one of two shapes:
 *   marked   as the program gives it: a reply of its own making, not streamed, of the <synthetic> model, with
 *            is_api_error_message, `error` and the HTTP status, then a result that is an error with the same words;
 *            its transcript keeps the reply with isApiErrorMessage
 *   plain    the words as an ordinary reply of the model, streamed and then sent whole, then the same result
 * Each kind has words of its own for each shape (FAILURES), so that the window test can tell them apart.
 */
const FAILURES = Object.freeze({
  timeout: Object.freeze({ error: 'server_error', status: null,
    marked: 'Request timed out. If the API is slow to answer, or a proxy or gateway holds responses, set API_TIMEOUT_MS above 60000.',
    plain: 'API Error: Request timed out.' }),
  ratelimit: Object.freeze({ error: 'rate_limit', status: 429,
    marked: 'API Error: Request rejected (429) \u00b7 Number of request tokens has exceeded your per-minute rate limit',
    plain: 'API Error: 429 {"type":"error","error":{"type":"rate_limit_error","message":"Number of request tokens has exceeded your per-minute rate limit"}}' }),
  toolong: Object.freeze({ error: 'invalid_request', status: 400,
    marked: 'Prompt is too long \u00b7 the request is ~250123 tokens (limit 200000). Run /compact, or start a new conversation.',
    plain: 'API Error: 400 {"type":"error","error":{"type":"invalid_request_error","message":"prompt is too long: 201544 tokens > 200000 maximum"}}' }),
  auth: Object.freeze({ error: 'authentication_failed', status: 401,
    marked: 'Invalid API key \u00b7 Fix external API key',
    plain: 'API Error: 401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}' }),
  overloaded: Object.freeze({ error: 'server_error', status: 529,
    marked: 'API Error: 529 Overloaded. This is a server-side issue, usually temporary \u2014 try again in a moment.',
    plain: 'API Error: 529 {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}' }),
});
const SHAPES = Object.freeze(['marked', 'plain']);

async function play(ctx, words) {
  const [kind, shape] = String(words || '').trim().split(/\s+/);
  const f = FAILURES[kind];
  if (!f || !SHAPES.includes(shape)) { ctx.end(''); return; }
  const said = f[shape];
  ctx.out({ type: 'system', subtype: 'status', status: 'requesting', ...ctx.base() });
  if (shape === 'marked') {
    const message = { id: ctx.id('fa'), container: null, model: '<synthetic>', role: 'assistant', stop_reason: 'stop_sequence', stop_sequence: '', type: 'message',
      usage: { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }, content: [{ type: 'text', text: said }] };
    const status = f.status ? { api_error_status: f.status } : {};
    ctx.out({ type: 'assistant', message, parent_tool_use_id: null, ...ctx.base(), timestamp: new Date().toISOString(), error: f.error, is_api_error_message: true, ...status });
    ctx.keep({ type: 'assistant', message, isApiErrorMessage: true, error: f.error, ...(f.status ? { apiErrorStatus: f.status } : {}) });
  } else ctx.answer([{ type: 'text', text: said }], 'end_turn');
  ctx.end(said, { is_error: true, stop_reason: 'stop_sequence', terminal_reason: kind === 'toolong' ? 'prompt_too_long' : 'api_error', api_error_status: f.status, total_cost_usd: 0 });
}

module.exports = { play, FAILURES, SHAPES };
