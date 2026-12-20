// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-reply-slow-call] notes`, for the
   window step of a reply drawn as agentTower.chat.replyStreaming says (lib/reply-streaming.js): one answer of the model
   whose text block of two paragraphs (TEXT) streams and ends, then a Write call whose long input streams in PIECES
   pieces CALL_MS apart, as a model writing a large file does; only then is the call sent whole, as the program sends
   it. After the call's result a second answer, "Done.", ends the turn. */
const path = require('path');

const TEXT = 'The plan has two steps.\n\nFirst, I write the notes.';
const PIECES = 12;
const CALL_MS = 500;
const WINDOW = 200000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function play(ctx) {
  const usage = { input_tokens: 3, output_tokens: 20, cache_read_input_tokens: 24000, cache_creation_input_tokens: 0 };
  const msgId = ctx.id('msg');
  const stream = (id, event) => ctx.out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: id, ...ctx.base() });
  const message = (id, content, stop = null) => ({ model: ctx.model, id, type: 'message', role: 'assistant', content, stop_reason: stop, stop_sequence: null, usage });
  stream(msgId, { type: 'message_start', message: message(msgId, []) });
  stream(msgId, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  stream(msgId, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'The plan has two steps.\n\n' } });
  await sleep(300);
  stream(msgId, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'First, I write ' } });
  await sleep(300);
  stream(msgId, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'the notes.' } });
  ctx.out({ type: 'assistant', message: message(msgId, [{ type: 'text', text: TEXT }]), parent_tool_use_id: null, ...ctx.base() });
  ctx.keep({ type: 'assistant', message: message(msgId, [{ type: 'text', text: TEXT }]) });
  stream(msgId, { type: 'content_block_stop', index: 0 });

  const toolId = ctx.id('toolu');
  const file = path.join(ctx.cwd, 'notes-slow-call.txt');
  const input = { file_path: file, content: 'A line of the notes.\n'.repeat(120) };
  const json = JSON.stringify(input);
  const size = Math.ceil(json.length / PIECES);
  stream(msgId, { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: toolId, name: 'Write', input: {} } });
  for (let i = 0; i < PIECES; i++) {
    stream(msgId, { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: json.slice(i * size, (i + 1) * size) } });
    await sleep(CALL_MS);
  }
  const call = message(msgId, [{ type: 'tool_use', id: toolId, name: 'Write', input }], 'tool_use');
  ctx.out({ type: 'assistant', message: call, parent_tool_use_id: null, ...ctx.base() });
  ctx.keep({ type: 'assistant', message: call });
  stream(msgId, { type: 'content_block_stop', index: 1 });
  stream(msgId, { type: 'message_delta', delta: { stop_reason: 'tool_use', stop_sequence: null }, usage });
  stream(msgId, { type: 'message_stop' });
  ctx.result(toolId, `File created successfully at: ${file}`, { type: 'create', filePath: file, content: input.content, structuredPatch: [] });

  const doneId = ctx.id('msg');
  stream(doneId, { type: 'message_start', message: message(doneId, []) });
  stream(doneId, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  stream(doneId, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Done.' } });
  const done = message(doneId, [{ type: 'text', text: 'Done.' }], 'end_turn');
  ctx.out({ type: 'assistant', message: done, parent_tool_use_id: null, ...ctx.base() });
  stream(doneId, { type: 'content_block_stop', index: 0 });
  stream(doneId, { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage });
  stream(doneId, { type: 'message_stop' });
  ctx.keep({ type: 'assistant', message: done });
  ctx.end('Done.', { total_cost_usd: 0.0042, modelUsage: { [ctx.model]: { contextWindow: WINDOW, maxOutputTokens: 32000, costUSD: 0.0042 } } });
}

module.exports = { play, TEXT, PIECES, CALL_MS };
