// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The turns of the stand-in claude program (../claude-stand-in.js) for lib/claude-reply-body.js, with the profile
   stand-in-profiles/claude-reply-body.js.
   - `[turn:claude-reply-body]`: the model answers once with REPLY, which has a one-word first line, a paragraph with a
     link and a web address in it, and a last line; then the turn ends.
   - `[turn:claude-reply-body] stop`: the model answers with STOPPED's words, then the turn waits until it is stopped
     (the profile hears the interrupt request). It ends the way the program ends a turn stopped while the model was
     writing: with the message INTERRUPT and a result whose terminal reason is aborted_streaming. */
const FIRST = 'BODY-FIRST';
const LAST_LINE = 'BODY-LAST closes the reply.';
const WORDS = 'Words to select, with [a link](https://example.com/docs) and the address https://example.org/page in them.';
const REPLY = [FIRST, '', WORDS, '', LAST_LINE].join('\n');
const STOPPED = 'STOPPED-WORDS the reply had got this far when the turn was stopped.';
const INTERRUPT = '[Request interrupted by user]';

/* The function that lets the waiting turn go on; it is set while the turn waits for the interrupt request. */
let wake = null;
function interrupted() {
  const w = wake;
  wake = null;
  if (w) w();
}

async function play(ctx, words) {
  if (/^\s*stop\b/.test(words || '')) {
    const stopped = new Promise((resolve) => { wake = resolve; });
    ctx.answer([{ type: 'text', text: STOPPED }], 'end_turn');
    await stopped;
    const note = { role: 'user', content: [{ type: 'text', text: INTERRUPT }] };
    ctx.out({ type: 'user', message: note, parent_tool_use_id: null, ...ctx.base() });
    ctx.end('', { subtype: 'error_during_execution', is_error: true, terminal_reason: 'aborted_streaming' });
    return;
  }
  ctx.answer([{ type: 'text', text: REPLY }], 'end_turn');
  ctx.end(REPLY);
}

module.exports = { play, interrupted, FIRST, LAST_LINE, STOPPED };
