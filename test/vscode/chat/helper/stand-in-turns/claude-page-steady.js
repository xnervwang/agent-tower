// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-page-steady]`, for the window test of
 * a Claude Code page that holds still sideways while a turn runs (lib/claude-page-steady.js). The turn starts and does
 * nothing until the step tells it what to do next: it does what each line the step adds to the file
 * CLAUDE_PAGE_STEADY names says, one line at a time, in order:
 *   stream <id> <n>   an answer whose words come in as n text deltas, DELTA_MS apart, then the answer whole
 *   retry <ms>        the program retries a model call in <ms> milliseconds, the provider overloaded (api_retry), which
 *                     the page's working line names with a note under it until the retry is under way
 *   end               the turn ends, its result the last answer's words
 * The lines in the file when the turn starts are an earlier turn's. A turn the step leaves waiting for LONGEST_MS ends.
 */
const fs = require('fs');

/* How far apart an answer's words come, how often the file is read, and how long a turn waits for a line at most. */
const DELTA_MS = 40;
const LOOK_MS = 25;
const LONGEST_MS = 5 * 60000;

/* The word at place `i` of an answer `id` of `n` words: a paragraph ends after each ninth word, and the last says the
   answer is done. */
const wordOf = (id, i, n) => (i === n - 1 ? `done-${id}.` : `word${i}${i % 9 === 8 ? '\n\n' : ' '}`);

function play(ctx) {
  const file = process.env.CLAUDE_PAGE_STEADY || '';
  const lines = () => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean); } catch (_) { return []; } };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let last = '';
  async function act(line) {
    const [what, a, b] = line.split(' ');
    if (what === 'stream') {
      const n = Math.max(1, Number(b) || 20);
      const msgId = ctx.id('msg');
      const stream = (event) => ctx.out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: msgId, ...ctx.base() });
      const message = (content) => ({ model: ctx.model, id: msgId, type: 'message', role: 'assistant', content });
      stream({ type: 'message_start', message: { ...message([]), usage: ctx.usage } });
      stream({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
      let text = '';
      for (let i = 0; i < n; i++) {
        const w = wordOf(a, i, n);
        text += w;
        stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: w } });
        await wait(DELTA_MS);
      }
      ctx.out({ type: 'assistant', message: message([{ type: 'text', text }]), parent_tool_use_id: null, ...ctx.base() });
      stream({ type: 'content_block_stop', index: 0 });
      stream({ type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: ctx.usage });
      stream({ type: 'message_stop' });
      last = text;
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

module.exports = { play, wordOf, DELTA_MS };
