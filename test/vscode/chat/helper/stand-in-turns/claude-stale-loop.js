// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-stale-loop]`, for the window test of
 * messages sent while another process added to the conversation's transcript (lib/claude-stale-send.js): the model
 * schedules a recurring prompt kept only by its session, as a supervisor's /loop does, and ends its turn, so that the
 * program's pending list is never empty. The result is what Claude Code 2.1.351 gives CronCreate.
 *
 * With `fire=<file> release=<file>` in the words, the program later starts a turn of its own once the first file
 * exists, as when that prompt fires (command_lifecycle started with wakeup_source schedule_wakeup), says one line, and
 * ends that turn only once the second file exists. The ids and words are made up.
 */
const fs = require('fs');

const LOOP = Object.freeze({
  id: 'sl-loop', prompt: 'Look at the build queue', cron: '*/30 * * * *',
  opening: 'I will check the build queue every half hour.', closing: 'The check is scheduled.',
  fired: 'Checking the build queue now.', done: 'The build queue is empty.',
});

const waitFor = (file) => new Promise((resolve) => {
  const timer = setInterval(() => { if (fs.existsSync(file)) { clearInterval(timer); resolve(); } }, 100);
});

async function play(ctx, words) {
  const call = ctx.id('toolu');
  const at = Date.now() + 30 * 60000;
  ctx.answer([{ type: 'text', text: LOOP.opening },
    { type: 'tool_use', id: call, name: 'CronCreate', input: { cron: LOOP.cron, prompt: LOOP.prompt, recurring: true, durable: false } }], 'tool_use');
  ctx.result(call, `Scheduled recurring job ${LOOP.id} (Every 30 minutes). Next run: soon. Session-only (not written to disk, dies when Claude exits). Auto-expires after 30 days. Use CronDelete to cancel sooner.`,
    { id: LOOP.id, humanSchedule: 'Every 30 minutes', recurring: true, durable: false, nextFireAt: at, maxAgeMs: 30 * 86400000 });
  ctx.answer([{ type: 'text', text: LOOP.closing }], 'end_turn');
  ctx.end(LOOP.closing);
  const fire = /\bfire=(\S+)/.exec(String(words || ''));
  const release = /\brelease=(\S+)/.exec(String(words || ''));
  if (!fire || !release) return;
  /* The prompt firing later, in a turn the program begins by itself. */
  (async () => {
    await waitFor(fire[1]);
    const command = `00000000-0000-4000-a000-${String(Date.now()).slice(-12).padStart(12, '0')}`;
    ctx.out({ type: 'command_lifecycle', command_uuid: command, state: 'started', wakeup_source: 'schedule_wakeup', ...ctx.base() });
    ctx.out({ type: 'system', subtype: 'init', model: ctx.model, permissionMode: 'default', tools: ['Bash', 'Read', 'Agent'], cwd: ctx.cwd, ...ctx.base() });
    ctx.answer([{ type: 'text', text: LOOP.fired }], 'end_turn');
    await waitFor(release[1]);
    ctx.answer([{ type: 'text', text: LOOP.done }], 'end_turn');
    ctx.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', total_cost_usd: 0.01,
      usage: ctx.usage, num_turns: 1, result: LOOP.done, ...ctx.base() });
    ctx.out({ type: 'command_lifecycle', command_uuid: command, state: 'completed', ...ctx.base() });
  })().catch(() => {});
}

module.exports = { play, LOOP };
