// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:tempclose-slow] <ms>`, for the window
   step of a temporary conversation closed while a turn runs (lib/temp-close.js): the model says the turn starts, the
   turn runs for <ms> milliseconds (12000 when not given), and it ends with DONE; an interrupt request, handled by
   stand-in-profiles/tempclose.js, ends it at once as a stopped turn, the way the real program ends an interrupted
   turn. */
const DONE = 'Slow turn done.';
const INTERRUPT = '[Request interrupted by user]';

/* Set while a turn runs: the function that ends it early. */
let wake = null;
function interrupted() {
  const w = wake;
  wake = null;
  if (w) w();
}

async function play(ctx, words) {
  const ms = Math.max(0, Number(String(words || '').trim()) || 12000);
  ctx.answer([{ type: 'text', text: 'Starting a slow turn.' }], 'tool_use');
  let timer = null;
  const how = await new Promise((resolve) => { wake = () => resolve('stopped'); timer = setTimeout(() => resolve('ran'), ms); });
  clearTimeout(timer);
  wake = null;
  if (how === 'stopped') {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: INTERRUPT }] }, parent_tool_use_id: null, ...ctx.base() });
    ctx.end('', { subtype: 'error_during_execution', is_error: true, terminal_reason: 'aborted_streaming' });
    return;
  }
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, interrupted, DONE };
