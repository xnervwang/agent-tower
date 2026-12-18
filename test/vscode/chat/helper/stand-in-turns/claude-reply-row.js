// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-reply-row] blocks`, for the window
   step of the row under each block of a reply (lib/reply-row-marks.js): three answers of the model, one text block
   each (BLOCKS), each streamed slowly in PIECES parts STEP_MS apart, as a slow model writes, and then sent whole, as
   the program sends them; the turn ends with the last. */
const BLOCKS = Object.freeze(['The first block of the reply says what was read.', 'The second block says what was found in it.',
  'The third block ends the turn.']);
const PIECES = 4;
const STEP_MS = 180;
const WINDOW = 200000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* One answer of the model with the text block `text`, streamed slowly. */
async function answer(ctx, text) {
  const msgId = ctx.id('msg');
  const usage = { input_tokens: 3, output_tokens: 20, cache_read_input_tokens: 24000, cache_creation_input_tokens: 0 };
  const stream = (event) => ctx.out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: msgId, ...ctx.base() });
  stream({ type: 'message_start', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [], usage } });
  stream({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  const size = Math.ceil(text.length / PIECES);
  for (let at = 0; at < text.length; at += size) {
    stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(at, at + size) } });
    await sleep(STEP_MS);
  }
  ctx.out({ type: 'assistant', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [{ type: 'text', text }], usage }, parent_tool_use_id: null, ...ctx.base() });
  stream({ type: 'content_block_stop', index: 0 });
  stream({ type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage });
  stream({ type: 'message_stop' });
  ctx.keep({ type: 'assistant', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [{ type: 'text', text }], stop_reason: 'end_turn', stop_sequence: null, usage } });
  await sleep(STEP_MS);
}

async function play(ctx) {
  for (const text of BLOCKS) await answer(ctx, text);
  ctx.end(BLOCKS[BLOCKS.length - 1], { total_cost_usd: 0.0123, modelUsage: { [ctx.model]: { contextWindow: WINDOW, maxOutputTokens: 32000, costUSD: 0.0123 } } });
}

module.exports = { play, BLOCKS };
