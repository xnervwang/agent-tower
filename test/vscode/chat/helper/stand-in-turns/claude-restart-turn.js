// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-restart-turn]`, for the window step
 * lib/claude-restart-turn.js, with the profile stand-in-profiles/claude-restart-turn.js, which passes an interrupt on
 * (interrupted()): the model says WORK.opening and runs a long Bash call, which goes on until the turn is interrupted
 * or the step opens the gate WORK.end (t7-bg-kit.js). Interrupted, the call's result says so and the turn ends as the
 * program ends one the user stopped: the message "[Request interrupted by user]" and a result that ended in error
 * during execution. With the gate open, the call ends and the model says WORK.done. The ids are made up.
 */
const kit = require('./t7-bg-kit');

const WORK = Object.freeze({
  opening: 'Working through the long task, one step at a time.',
  step: Object.freeze({ command: 'sleep 600', description: 'Wait for the long task' }),
  done: 'The long task is done.',
  end: 'restart-turn-end',
});
const INTERRUPT = '[Request interrupted by user]';

let stop = null;
/* An interrupt request heard, passed on by the profile's control(). */
function interrupted() { if (stop) stop(); }

async function play(ctx) {
  const bashId = ctx.id('toolu');
  ctx.answer([{ type: 'text', text: WORK.opening }, { type: 'tool_use', id: bashId, name: 'Bash', input: WORK.step }], 'tool_use');
  const how = await Promise.race([new Promise((resolve) => { stop = () => resolve('interrupted'); }), kit.gate(WORK.end).then(() => 'gate')]);
  stop = null;
  if (how === 'interrupted') {
    ctx.result(bashId, 'Interrupted by user', { stdout: '', stderr: '', interrupted: true, isImage: false });
    const mark = { role: 'user', content: [{ type: 'text', text: INTERRUPT }] };
    ctx.out({ type: 'user', message: mark, parent_tool_use_id: null, ...ctx.base() });
    ctx.keep({ type: 'user', message: mark });
    ctx.end('', { subtype: 'error_during_execution', is_error: true, stop_reason: null, terminal_reason: 'aborted_streaming' });
    return;
  }
  ctx.result(bashId, '', { stdout: '', stderr: '', interrupted: false, isImage: false });
  ctx.answer([{ type: 'text', text: WORK.done }], 'end_turn');
  ctx.end(WORK.done);
}

module.exports = { play, interrupted, WORK, INTERRUPT };
