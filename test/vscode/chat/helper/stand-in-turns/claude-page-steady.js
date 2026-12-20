// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js), `[turn:claude-page-steady]`, used by the window test
 * of a Claude Code page that does not shift sideways while a turn runs (lib/claude-page-steady.js). The turn carries
 * out the lines the step appends to the file named by CLAUDE_PAGE_STEADY, one at a time:
 *   stream <id> <n>   an answer streamed as n text deltas DELTA_MS apart, followed by the whole answer
 *   media <id> <n>    the same with an image and a Mermaid diagram before the n words (../media-reply.js)
 *   retry <ms>        the program retries a model call in <ms> milliseconds because the provider is overloaded
 *                     (api_retry), which the page's working line shows with a note under it until the retry starts
 *   line              an answer of one short line (LINE), its message left open
 *   call              a Bash call added to that same message, which then ends, followed by the call's result
 *   end               the turn ends, with the last answer's words as its result
 * Lines already in the file when the turn starts belong to an earlier turn and are skipped. A turn left waiting for
 * LONGEST_MS ends. Each answer's blocks go into the transcript (ctx.keep, which writes one where the stand-in keeps a
 * transcript) a record each as their message ends, the stop reason on its last, as the program writes them, so that a
 * window's reload brings the conversation back with its replies and its call.
 */
const fs = require('fs');
const { mediaPieces } = require('../media-reply');

/* The gap between an answer's text deltas, how often the file is read, and the longest a turn waits for a line. */
const DELTA_MS = 40;
const LOOK_MS = 25;
const LONGEST_MS = 5 * 60000;

const LINE = 'Reading the notes file first.';
const COMMAND = 'cat notes.txt';

/* Word `i` of the `n`-word answer `id`: a paragraph ends after every ninth word, and the last word says the answer is
   done. */
const wordOf = (id, i, n) => (i === n - 1 ? `done-${id}.` : `word${i}${i % 9 === 8 ? '\n\n' : ' '}`);

function play(ctx) {
  const file = process.env.CLAUDE_PAGE_STEADY || '';
  const lines = () => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean); } catch (_) { return []; } };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let last = '';
  let open = null;
  /* Block `block` of answer `msgId` kept in the transcript, `stop` its stop reason (null for a block the message goes on
     after). */
  const kept = (msgId, block, stop) => ctx.keep({ type: 'assistant', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [block],
    stop_reason: stop, stop_sequence: null, usage: ctx.usage } });
  async function act(line) {
    const [what, a, b] = line.split(' ');
    if (what === 'stream' || what === 'media') {
      const n = Math.max(1, Number(b) || 20);
      const parts = what === 'media' ? mediaPieces(a, n) : Array.from({ length: n }, (_, i) => wordOf(a, i, n));
      const msgId = ctx.id('msg');
      const stream = (event) => ctx.out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: msgId, ...ctx.base() });
      const message = (content) => ({ model: ctx.model, id: msgId, type: 'message', role: 'assistant', content });
      stream({ type: 'message_start', message: { ...message([]), usage: ctx.usage } });
      stream({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
      let text = '';
      for (const w of parts) {
        text += w;
        stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: w } });
        await wait(DELTA_MS);
      }
      ctx.out({ type: 'assistant', message: message([{ type: 'text', text }]), parent_tool_use_id: null, ...ctx.base() });
      stream({ type: 'content_block_stop', index: 0 });
      stream({ type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: ctx.usage });
      stream({ type: 'message_stop' });
      kept(msgId, { type: 'text', text }, 'end_turn');
      last = text;
    } else if (what === 'line') {
      const msgId = ctx.id('msg');
      open = msgId;
      const stream = (event) => ctx.out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: msgId, ...ctx.base() });
      stream({ type: 'message_start', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [], usage: ctx.usage } });
      stream({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
      stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: LINE } });
      ctx.out({ type: 'assistant', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [{ type: 'text', text: LINE }] }, parent_tool_use_id: null, ...ctx.base() });
      stream({ type: 'content_block_stop', index: 0 });
      kept(msgId, { type: 'text', text: LINE }, null);
      last = LINE;
    } else if (what === 'call' && open) {
      const msgId = open;
      open = null;
      const toolId = ctx.id('toolu');
      const input = { command: COMMAND, description: 'Show the notes' };
      const stream = (event) => ctx.out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: msgId, ...ctx.base() });
      stream({ type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: toolId, name: 'Bash', input: {} } });
      stream({ type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: JSON.stringify(input) } });
      ctx.out({ type: 'assistant', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [{ type: 'tool_use', id: toolId, name: 'Bash', input }] }, parent_tool_use_id: null, ...ctx.base() });
      stream({ type: 'content_block_stop', index: 1 });
      stream({ type: 'message_delta', delta: { stop_reason: 'tool_use', stop_sequence: null }, usage: ctx.usage });
      stream({ type: 'message_stop' });
      kept(msgId, { type: 'tool_use', id: toolId, name: 'Bash', input }, 'tool_use');
      ctx.result(toolId, 'The notes.', { stdout: 'The notes.', stderr: '', interrupted: false, isImage: false });
    } else if (what === 'retry') {
      ctx.out({ type: 'system', subtype: 'api_retry', attempt: 1, max_retries: 10, retry_delay_ms: Math.max(0, Number(a) || 1000), error_status: 529, error: 'overloaded', ...ctx.base() });
    }
  }
  return new Promise((resolve) => {
    let done = lines().length;
    let busy = false;
    const until = Date.now() + LONGEST_MS;
    const timer = setInterval(() => {
      if (busy) return;
      const all = lines();
      if (all.length <= done) {
        if (Date.now() > until) { clearInterval(timer); ctx.end(last); resolve(); }
        return;
      }
      const line = all[done++];
      if (line === 'end') { clearInterval(timer); ctx.end(last); resolve(); return; }
      busy = true;
      act(line).catch(() => {}).then(() => { busy = false; });
    }, LOOK_MS);
  });
}

module.exports = { play, wordOf, DELTA_MS, LINE, COMMAND };
