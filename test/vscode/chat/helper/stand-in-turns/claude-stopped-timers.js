// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-stopped-timers]`, for the window test
 * of the prompts a conversation scheduled once the conversation host stops (lib/claude-stopped-timers.js): the model
 * schedules two one-shot prompts with CronCreate, one kept only by its session and one durable, and ends its turn. The
 * calls' results are what Claude Code 2.1.346 gives CronCreate, as src/engines/claude/background.js reads them. The
 * ids and words are made up.
 */
const TIMERS = Object.freeze({
  opening: 'I will schedule two reminders.',
  closing: 'Both reminders are scheduled.',
  session: Object.freeze({ id: 'st-session', prompt: 'Check the build again', durable: false }),
  durable: Object.freeze({ id: 'st-durable', prompt: 'Look at the nightly report', durable: true }),
});

async function play(ctx) {
  const at = Date.now() + 3600000;
  const when = new Date(at);
  const cron = `${when.getMinutes()} ${when.getHours()} ${when.getDate()} ${when.getMonth() + 1} *`;
  const calls = [TIMERS.session, TIMERS.durable].map((t) => ({ t, id: ctx.id('toolu') }));
  ctx.answer([{ type: 'text', text: TIMERS.opening },
    ...calls.map(({ t, id }) => ({ type: 'tool_use', id, name: 'CronCreate', input: { cron, prompt: t.prompt, recurring: false, durable: t.durable } }))], 'tool_use');
  for (const { t, id } of calls) {
    ctx.result(id, `Scheduled one-shot task ${t.id} (${cron}).${t.durable ? '' : ' Session-only (not written to disk, dies when Claude exits).'}`,
      { id: t.id, humanSchedule: cron, recurring: false, durable: t.durable, nextFireAt: at });
  }
  ctx.answer([{ type: 'text', text: TIMERS.closing }], 'end_turn');
  ctx.end(TIMERS.closing);
}

module.exports = { play, TIMERS };
