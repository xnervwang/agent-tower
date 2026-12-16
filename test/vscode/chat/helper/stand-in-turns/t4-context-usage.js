// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:t4-context-usage] <tokens>`: the model
 * answers once, and its call counts that many tokens of context (input, cache reads, cache writes and output together,
 * as Claude Code counts a call's context), at least 1,100. The result reports the call in the window of the model the
 * profile stand-in-profiles/t4-context-models.js runs, which this turn tells what the call counted, so that the
 * program's account of the context adds up to the same tokens.
 */
const profile = require('../stand-in-profiles/t4-context-models');

async function play(ctx, words) {
  const n = Math.max(1100, Math.round(Number(String(words).replace(/[^\d]/g, '')) || 0));
  const usage = { input_tokens: 200, cache_creation_input_tokens: 800, cache_read_input_tokens: n - 1100, output_tokens: 100 };
  profile.counted(n);
  const text = `The context now holds ${n} tokens.`;
  const msgId = ctx.id('msg');
  const stream = (event) => ctx.out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: msgId, ...ctx.base() });
  stream({ type: 'message_start', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [], usage } });
  stream({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } });
  ctx.out({ type: 'assistant', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [{ type: 'text', text }] }, parent_tool_use_id: null, ...ctx.base() });
  stream({ type: 'content_block_stop', index: 0 });
  stream({ type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage });
  stream({ type: 'message_stop' });
  ctx.end(text, { usage, modelUsage: { [ctx.model]: { contextWindow: profile.windowOf(profile.current()), costUSD: 0.01 } } });
}

module.exports = { play };
