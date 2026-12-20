// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js), `[turn:claude-fired-words]`, used by the window test of
 * a Claude Code page's scheduled prompts (lib/claude-fired-box.js). It answers LINES.done; then, while the conversation
 * runs, three schedules set before the program started fire one after another, each as a command_lifecycle message
 * with a wakeup_source and no prompt, as the program sends them. Each is answered with one line. The first's record
 * (a long prompt) goes into the transcript just after the program says it fired, under the command's id; the second's
 * (a short one, of a ScheduleWakeup) just before, under an id of its own; the third has none.
 *
 * Each fired prompt's answer is printed with the uuid that its transcript record will have, and the record is written
 * only after the turn's output, since the program writes its transcript in batches after printing. A record written
 * before the conversation has read that output, with a uuid it has never seen, would look like one added by another
 * process (conversation.js catchUp()), and the conversation would stop the program before the next prompt fires.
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
  let answers = 0;
  const finish = (text) => {
    const msgId = ctx.id('msg');
    const uuid = `00000000-0000-4000-a000-0000000000a${++answers}`;
    const message = { model: ctx.model, id: msgId, type: 'message', role: 'assistant' };
    const stream = (event) => ctx.out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: msgId, ...ctx.base() });
    stream({ type: 'message_start', message: { ...message, content: [], usage: ctx.usage } });
    stream({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
    stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } });
    ctx.out({ type: 'assistant', message: { ...message, content: [{ type: 'text', text }] }, parent_tool_use_id: null, ...ctx.base(), uuid });
    stream({ type: 'content_block_stop', index: 0 });
    stream({ type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: ctx.usage });
    stream({ type: 'message_stop' });
    ctx.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', num_turns: 1, result: text, ...ctx.base() });
    /* Once the output above has gone out. */
    process.stdout.write('', () => ctx.keep({ type: 'assistant', uuid,
      message: { ...message, content: [{ type: 'text', text }], stop_reason: 'end_turn', stop_sequence: null, usage: ctx.usage } }));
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
