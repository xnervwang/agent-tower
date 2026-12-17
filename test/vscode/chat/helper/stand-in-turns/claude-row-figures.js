// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-row-figures] one` and
   `[turn:claude-row-figures] two`, for the window test of the figures over a Claude Code page's rows of words and
   thinking (lib/claude-row-figures.js). Turn one is three replies of the model: words and two Reads side by side; a
   thought, words and a Bash command; words. Turn two is two: words and a Read; words. Each reply has a context of its
   own (CONTEXT, of the result's WINDOW), so that each row's figures say which reply they came from. Each block of a
   reply is streamed and then sent whole, as the program sends them. The step writes the files first. */
const path = require('path');

const FILES = Object.freeze([{ file: 'rows/a.txt', content: 'alpha\n' }, { file: 'rows/b.txt', content: 'beta\n' }]);
const WORDS = Object.freeze({ one: 'Step one.', two: 'Step two.', done: 'Done.', again: 'Again.', doneAgain: 'Done again.' });
const THOUGHT = 'Listing the folder next.';
const WINDOW = 200000;
/* Each reply's context, all of it read from the cache but the few tokens of the reply: 10%, 15%, 16%, 17% and 18%
   of WINDOW. */
const CONTEXT = Object.freeze({ a: 20000, b: 30000, c: 32000, d: 34000, e: 36000 });
/* The session's count at the end of each turn, as the result gives it. */
const COST = Object.freeze({ one: 0.0123, two: 0.0201 });

/* One reply of the model, `blocks` its thinking, text and tool_use blocks in order, its context `used` tokens. */
function reply(ctx, blocks, stop, used) {
  const msgId = ctx.id('msg');
  const usage = { input_tokens: 3, output_tokens: 12, cache_read_input_tokens: used - 15, cache_creation_input_tokens: 0 };
  const stream = (event) => ctx.out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: msgId, ...ctx.base() });
  const whole = (block) => ctx.out({ type: 'assistant', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [block], usage }, parent_tool_use_id: null, ...ctx.base() });
  stream({ type: 'message_start', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [], usage } });
  blocks.forEach((b, index) => {
    if (b.type === 'thinking') {
      stream({ type: 'content_block_start', index, content_block: { type: 'thinking', thinking: '', signature: '' } });
      stream({ type: 'content_block_delta', index, delta: { type: 'thinking_delta', thinking: b.thinking } });
      stream({ type: 'content_block_delta', index, delta: { type: 'signature_delta', signature: 'c2lnbmF0dXJl' } });
    } else if (b.type === 'text') {
      stream({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } });
      stream({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: b.text } });
    } else {
      stream({ type: 'content_block_start', index, content_block: { type: 'tool_use', id: b.id, name: b.name, input: {} } });
      stream({ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } });
    }
    whole(b.type === 'thinking' ? { ...b, signature: 'c2lnbmF0dXJl' } : b);
    stream({ type: 'content_block_stop', index });
  });
  stream({ type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage });
  stream({ type: 'message_stop' });
  ctx.keep({ type: 'assistant', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: blocks, stop_reason: stop, stop_sequence: null, usage } });
}

const read = (ctx, id, f) => {
  const file = path.join(ctx.cwd, f.file);
  ctx.result(id, `     1\t${f.content}`, { type: 'text', file: { filePath: file, content: f.content, numLines: 1, startLine: 1, totalLines: 1 } });
};
const readCall = (ctx, id, f) => ({ type: 'tool_use', id, name: 'Read', input: { file_path: path.join(ctx.cwd, f.file) } });

async function play(ctx, words) {
  const end = (text, usd) => ctx.end(text, { total_cost_usd: usd, modelUsage: { [ctx.model]: { contextWindow: WINDOW, maxOutputTokens: 32000, costUSD: usd } } });
  if (/\btwo\b/.test(words)) {
    const r = ctx.id('toolu');
    reply(ctx, [{ type: 'text', text: WORDS.again }, readCall(ctx, r, FILES[0])], 'tool_use', CONTEXT.d);
    read(ctx, r, FILES[0]);
    reply(ctx, [{ type: 'text', text: WORDS.doneAgain }], 'end_turn', CONTEXT.e);
    end(WORDS.doneAgain, COST.two);
    return;
  }
  const a = ctx.id('toolu'), b = ctx.id('toolu');
  reply(ctx, [{ type: 'text', text: WORDS.one }, readCall(ctx, a, FILES[0]), readCall(ctx, b, FILES[1])], 'tool_use', CONTEXT.a);
  read(ctx, a, FILES[0]);
  read(ctx, b, FILES[1]);
  const ls = ctx.id('toolu');
  reply(ctx, [{ type: 'thinking', thinking: THOUGHT }, { type: 'text', text: WORDS.two },
    { type: 'tool_use', id: ls, name: 'Bash', input: { command: 'ls rows', description: 'List the rows folder' } }], 'tool_use', CONTEXT.b);
  ctx.result(ls, 'a.txt\nb.txt', { stdout: 'a.txt\nb.txt', stderr: '', interrupted: false, isImage: false });
  reply(ctx, [{ type: 'text', text: WORDS.done }], 'end_turn', CONTEXT.c);
  end(WORDS.done, COST.one);
}

module.exports = { play, FILES, WORDS, THOUGHT, WINDOW, CONTEXT, COST };
