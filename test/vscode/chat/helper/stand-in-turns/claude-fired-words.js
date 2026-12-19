// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js), `[turn:claude-fired-words]`, used by the window test of
 * a Claude Code page's scheduled prompts (lib/claude-fired-box.js). It answers LINES.done; then, while the conversation
 * runs, three schedules set before the program started fire one after another, each as a command_lifecycle message
 * with a wakeup_source and no prompt, as the program sends them, and each is answered with one line. The first's record
 * (a long prompt) goes into the transcript just after the program says it fired, under the command's id; the second's
 * (a short one, of a ScheduleWakeup) just before, under an id of its own; the third has none.
 */
const LINES = Object.freeze({
  done: 'Noted.',
  long: ['Check the nightly build of the upload client and look at which of its tests failed since yesterday, and whether '
    + 'the failures are the same as the ones the retry change was meant to fix.',
  'If they are, write down the test names and the first line of each failure in the retry notes. If they are not, say '
    + 'what changed in the build since the last green run.',
  'Do not change any code while doing this, and keep the report to a few lines.'].join('\n\n'),
  short: 'Look at the deploy again.',
  first: 'The nightly build had two failures.',
  second: 'The deploy is done.',
  third: 'Twelve tests pass.',
});

function play(ctx) {
  ctx.answer([{ type: 'text', text: LINES.done }], 'end_turn');
  ctx.end(LINES.done);
  const own = () => ctx.base();
  const record = (text, source, uuid) => ctx.keep({ type: 'user', message: { role: 'user', content: text }, isMeta: true, wakeupSource: source, wakeupText: 'as_scheduled',
    promptSource: 'system', turnOrigin: 'scheduled', rowSource: 'recorded', ...(uuid ? { uuid } : {}) });
  const started = (uuid, source) => ctx.out({ type: 'command_lifecycle', command_uuid: uuid, state: 'started', wakeup_source: source, session_id: own().session_id,
    written_at: new Date().toISOString() });
  const finish = (text) => {
    ctx.answer([{ type: 'text', text }], 'end_turn');
    ctx.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', num_turns: 1, result: text, ...ctx.base() });
  };
  const first = '00000000-0000-4000-a000-0000000000f1';
  setTimeout(() => {
    started(first, 'schedule_wakeup');
    setTimeout(() => {
      record(LINES.long, 'schedule_wakeup', first);
      finish(LINES.first);
      setTimeout(() => {
        record(LINES.short, 'loop_wakeup');
        started('00000000-0000-4000-a000-0000000000f2', 'loop_wakeup');
        finish(LINES.second);
        setTimeout(() => {
          started('00000000-0000-4000-a000-0000000000f3', 'schedule_wakeup');
          finish(LINES.third);
        }, 800);
      }, 800);
    }, 300);
  }, 1500);
}

module.exports = { play, LINES };
