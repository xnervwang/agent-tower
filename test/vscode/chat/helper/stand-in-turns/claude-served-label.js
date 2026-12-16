// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-served-label] <model>`, for the window
   test of the model button's name after a reply (lib/claude-served-label.js): one answer, streamed and then sent whole
   as the program sends one, whose message names `<model>` as the model it came from, as a provider names the model
   that answered ("claude-opus-5-5" for Opus 5.5's Bedrock inference profile). The turn ends with replyOf(<model>). */

/* The words of the answer from model `model`. */
const replyOf = (model) => `Answered by ${model}.`;

function play(ctx, words) {
  const model = (/^\s*(\S+)/.exec(String(words || '')) || [])[1] || ctx.model;
  const text = replyOf(model);
  const msgId = ctx.id('msg');
  const stream = (event) => ctx.out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: msgId, ...ctx.base() });
  const message = (content) => ({ model, id: msgId, type: 'message', role: 'assistant', content });
  stream({ type: 'message_start', message: { ...message([]), usage: ctx.usage } });
  stream({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } });
  ctx.out({ type: 'assistant', message: message([{ type: 'text', text }]), parent_tool_use_id: null, ...ctx.base() });
  stream({ type: 'content_block_stop', index: 0 });
  stream({ type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: ctx.usage });
  stream({ type: 'message_stop' });
  ctx.end(text);
}

module.exports = { play, replyOf };
