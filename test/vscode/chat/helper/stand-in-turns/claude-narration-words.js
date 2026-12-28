// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js), `[turn:claude-narration-words] mark=<gate>`, for the
 * window test of a thought the model wrote as narration (lib/claude-narration-words.js): a thought with words and a
 * command, then a narration whose words stream into a thinking row and that the block's signature marks once the block
 * is whole, as Claude Code on Amazon Bedrock sends one, then a second command and the reply. It waits at gate `mark`
 * (t7-bg-kit.js gate) after the narration's words and before its signature, so that the step can read the page while
 * the words have come and the mark has not.
 */
const kit = require('./t7-bg-kit');

/* A signature as Claude Code's panel reads one (src/engines/claude/mapper.js thoughtMarkOf): base64 of a protobuf
   message whose field 2 holds a message whose field 1 holds one whose field 8 is the mark, with made-up fields around. */
const bytes = (field, b) => Buffer.concat([Buffer.from([(field << 3) | 2, b.length]), b]);
const signed = (mark) => Buffer.concat([bytes(1, Buffer.from('stand-in-key')),
  bytes(2, Buffer.concat([bytes(3, Buffer.from('x')), bytes(1, Buffer.concat([Buffer.from([0x08, 0x96, 0x01]), bytes(8, Buffer.from(mark))]))])),
  bytes(4, Buffer.from('stand-in-digest'))]).toString('base64');
const SIGNS = Object.freeze({ narration: signed('narration'), thinking: signed('thinking') });

const STEPS = Object.freeze({
  thought: 'Where does the retry count live?',
  narration: 'The count comes from retry.js, so I will run the retry tests next.',
  commands: Object.freeze([
    Object.freeze({ command: 'rg -n retryCount src', description: 'Find the retry count', output: 'src/retry.js:3:export const retryCount = 1;' }),
    Object.freeze({ command: 'npm test -- retry', description: 'Run the retry tests', output: 'Tests: 4 passed' }),
  ]),
  done: 'The client retries once, and its four retry tests pass.',
});

/* One answer of the model: `block` streamed and sent whole, as the program sends each block of a model call. */
function answer(ctx, block) {
  const msgId = ctx.id('msg');
  const stream = (event) => ctx.out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: msgId, ...ctx.base() });
  stream({ type: 'message_start', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [], usage: ctx.usage } });
  if (block.type === 'thinking') {
    stream({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } });
    stream({ type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: block.thinking } });
    stream({ type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: block.signature } });
  } else {
    stream({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: block.id, name: block.name, input: {} } });
    stream({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } });
  }
  ctx.out({ type: 'assistant', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [block], usage: ctx.usage }, parent_tool_use_id: null, ...ctx.base() });
  stream({ type: 'content_block_stop', index: 0 });
  stream({ type: 'message_delta', delta: { stop_reason: block.type === 'tool_use' ? 'tool_use' : null, stop_sequence: null }, usage: ctx.usage });
  stream({ type: 'message_stop' });
  ctx.keep({ type: 'assistant', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [block], stop_reason: null, stop_sequence: null, usage: ctx.usage } });
}

async function play(ctx, words) {
  const mark = (/\bmark=([a-z0-9-]+)/.exec(String(words || '')) || [])[1] || '';
  const bash = (c) => ({ type: 'tool_use', id: ctx.id('toolu'), name: 'Bash', input: { command: c.command, description: c.description } });
  const ran = (call, c) => ctx.result(call.id, c.output, { stdout: c.output, stderr: '', interrupted: false, isImage: false });
  const [find, tests] = STEPS.commands;
  answer(ctx, { type: 'thinking', thinking: STEPS.thought, signature: SIGNS.thinking });
  let c = bash(find);
  answer(ctx, c);
  ran(c, find);
  /* The narration's words stream until the step opens gate `mark`; then its signature and the whole block come. */
  const msgId = ctx.id('msg');
  const stream = (event) => ctx.out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: msgId, ...ctx.base() });
  stream({ type: 'message_start', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [], usage: ctx.usage } });
  stream({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } });
  stream({ type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: STEPS.narration } });
  if (mark) await kit.gate(mark);
  const said = { type: 'thinking', thinking: STEPS.narration, signature: SIGNS.narration };
  stream({ type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: said.signature } });
  ctx.out({ type: 'assistant', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [said], usage: ctx.usage }, parent_tool_use_id: null, ...ctx.base() });
  stream({ type: 'content_block_stop', index: 0 });
  stream({ type: 'message_delta', delta: { stop_reason: null, stop_sequence: null }, usage: ctx.usage });
  stream({ type: 'message_stop' });
  ctx.keep({ type: 'assistant', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [said], stop_reason: null, stop_sequence: null, usage: ctx.usage } });
  c = bash(tests);
  answer(ctx, c);
  ran(c, tests);
  ctx.answer([{ type: 'text', text: STEPS.done }], 'end_turn');
  ctx.end(STEPS.done, { num_turns: 3 });
}

module.exports = { play, STEPS, SIGNS };
