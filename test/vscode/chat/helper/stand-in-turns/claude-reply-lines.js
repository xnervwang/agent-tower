// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-reply-lines] lines`, for the window
   step of a reply drawn as agentTower.chat.replyStreaming says (lib/reply-streaming.js): one answer of the model whose
   text block streams as SCRIPT says, its pieces `text` and its pauses `wait` milliseconds, then is sent whole; the turn
   ends with it. The step plays the same script on a Codex and an OpenCode page. */
const SCRIPT = Object.freeze([
  { text: 'The plan has two ' }, { wait: 400 },
  { text: 'steps.\n\nFirst, read ' }, { wait: 1800 },
  { text: 'the parser.\nThen fix ' }, { wait: 300 },
  { text: 'the totals.' }, { wait: 200 },
]);
const TEXT = SCRIPT.map((s) => s.text || '').join('');
const WINDOW = 200000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function play(ctx) {
  const msgId = ctx.id('msg');
  const usage = { input_tokens: 3, output_tokens: 20, cache_read_input_tokens: 24000, cache_creation_input_tokens: 0 };
  const stream = (event) => ctx.out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: msgId, ...ctx.base() });
  stream({ type: 'message_start', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [], usage } });
  stream({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  for (const s of SCRIPT) {
    if (s.text) stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: s.text } });
    else await sleep(s.wait);
  }
  const whole = { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [{ type: 'text', text: TEXT }], usage };
  ctx.out({ type: 'assistant', message: whole, parent_tool_use_id: null, ...ctx.base() });
  stream({ type: 'content_block_stop', index: 0 });
  stream({ type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage });
  stream({ type: 'message_stop' });
  ctx.keep({ type: 'assistant', message: { ...whole, stop_reason: 'end_turn', stop_sequence: null } });
  ctx.end(TEXT, { total_cost_usd: 0.0042, modelUsage: { [ctx.model]: { contextWindow: WINDOW, maxOutputTokens: 32000, costUSD: 0.0042 } } });
}

module.exports = { play, SCRIPT, TEXT };
