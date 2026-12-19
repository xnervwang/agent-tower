// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:tempclose-wake] <ms>`, for the window step of a
   temporary conversation closed while its program has a wake-up set (lib/temp-close.js): the model says it will look
   again and ends the turn; <ms> milliseconds later (4000 when not given) the program begins a turn of its own, the
   way a ScheduleWakeup prompt does when it fires (a command_lifecycle message with a wakeup_source). That turn runs 15
   seconds unless an interrupt request, handled by stand-in-profiles/tempclose.js, ends it first. CLAUDE_STAND_IN_LOG
   gets { tempcloseWake: 'started' } when that turn begins, then 'stopped' if an interrupt ends it or 'ran' once its 15
   seconds are up. */
const fs = require('fs');

const RUN_MS = 15000;
const INTERRUPT = '[Request interrupted by user]';
let wake = null;
function interrupted() {
  const w = wake;
  wake = null;
  if (w) w();
}
const note = (what) => {
  if (!process.env.CLAUDE_STAND_IN_LOG) return;
  try { fs.appendFileSync(process.env.CLAUDE_STAND_IN_LOG, `${JSON.stringify({ pid: process.pid, tempcloseWake: what, at: Date.now() })}\n`); } catch (_) { /* no log */ }
};

async function play(ctx, words) {
  const ms = Math.max(0, Number(String(words || '').trim()) || 4000);
  ctx.answer([{ type: 'text', text: 'I will look again in a moment.' }], 'end_turn');
  ctx.end('I will look again in a moment.');
  setTimeout(async () => {
    const own = ctx.base();
    ctx.out({ type: 'command_lifecycle', command_uuid: own.uuid, state: 'started', wakeup_source: 'loop_wakeup', session_id: own.session_id, written_at: new Date().toISOString() });
    note('started');
    ctx.answer([{ type: 'text', text: 'Looking again.' }], 'tool_use');
    let timer = null;
    const how = await new Promise((resolve) => { wake = () => resolve('stopped'); timer = setTimeout(() => resolve('ran'), RUN_MS); });
    clearTimeout(timer);
    wake = null;
    note(how);
    if (how === 'stopped') {
      ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: INTERRUPT }] }, parent_tool_use_id: null, ...ctx.base() });
      ctx.out({ type: 'result', subtype: 'error_during_execution', is_error: true, terminal_reason: 'aborted_streaming', num_turns: 1, result: '', ...ctx.base() });
      return;
    }
    ctx.answer([{ type: 'text', text: 'Looked again.' }], 'end_turn');
    ctx.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', num_turns: 1, result: 'Looked again.', ...ctx.base() });
  }, ms);
}

module.exports = { play, interrupted };
