// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-stale-loop]`, for the window test of
 * messages sent while another process added to the conversation's transcript (lib/claude-stale-send.js): the model
 * schedules a recurring prompt kept only by its session, as a supervisor's /loop does, and ends its turn, so that the
 * program's pending list is never empty. The result is what Claude Code 2.1.351 gives CronCreate. With `bg=yes` in the
 * words it also starts a command in the background (a Bash call with run_in_background, which the program lists among
 * its background tasks), which runs until the program exits.
 *
 * With `open=<file> turn=<file> release=<file>` in the words, a message another conversation sends the program straight
 * to its inbox later has it begin work of its own: once the first file exists it says it started on that message
 * (command_lifecycle started, with no wakeup_source); once the second exists the turn shows (init, the message and one
 * line); once the third exists the turn ends. The ids and words are made up.
 */
const fs = require('fs');

const LOOP = Object.freeze({
  id: 'sl-loop', prompt: 'Look at the build queue', cron: '*/30 * * * *',
  opening: 'I will check the build queue every half hour.', closing: 'The check is scheduled.',
  peer: 'From another conversation: is the build queue empty?', fired: 'Checking the build queue now.', done: 'The build queue is empty.',
  command: 'Watch the build log', commandLine: 'tail -f build.log',
});

const waitFor = (file) => new Promise((resolve) => {
  const timer = setInterval(() => { if (fs.existsSync(file)) { clearInterval(timer); resolve(); } }, 100);
});

async function play(ctx, words) {
  const call = ctx.id('toolu');
  const at = Date.now() + 30 * 60000;
  const bg = /\bbg=yes\b/.test(String(words || ''));
  const watch = bg ? ctx.id('toolu') : '';
  ctx.answer([{ type: 'text', text: LOOP.opening },
    { type: 'tool_use', id: call, name: 'CronCreate', input: { cron: LOOP.cron, prompt: LOOP.prompt, recurring: true, durable: false } },
    ...(bg ? [{ type: 'tool_use', id: watch, name: 'Bash', input: { command: LOOP.commandLine, description: LOOP.command, run_in_background: true } }] : [])], 'tool_use');
  ctx.result(call, `Scheduled recurring job ${LOOP.id} (Every 30 minutes). Next run: soon. Session-only (not written to disk, dies when Claude exits). Auto-expires after 30 days. Use CronDelete to cancel sooner.`,
    { id: LOOP.id, humanSchedule: 'Every 30 minutes', recurring: true, durable: false, nextFireAt: at, maxAgeMs: 30 * 86400000 });
  if (bg) {
    const task = `b${String(Date.now()).slice(-8)}`;
    ctx.out({ type: 'system', subtype: 'task_started', task_id: task, tool_use_id: watch, task_type: 'local_bash', description: LOOP.command, is_backgrounded: true, ...ctx.base() });
    ctx.out({ type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: task, task_type: 'local_bash', description: LOOP.command, start_time: Date.now() }], ...ctx.base() });
    ctx.result(watch, `Command running in background with ID: ${task}. Output is being written to: ${ctx.cwd}/${task}.output`, { backgroundTaskId: task });
  }
  ctx.answer([{ type: 'text', text: LOOP.closing }], 'end_turn');
  ctx.end(LOOP.closing);
  const opened = /\bopen=(\S+)/.exec(String(words || ''));
  const turn = /\bturn=(\S+)/.exec(String(words || ''));
  const release = /\brelease=(\S+)/.exec(String(words || ''));
  if (!opened || !turn || !release) return;
  /* The message from another conversation, in a turn the program begins by itself. */
  (async () => {
    await waitFor(opened[1]);
    const command = `00000000-0000-4000-a000-${String(Date.now()).slice(-12).padStart(12, '0')}`;
    ctx.out({ type: 'command_lifecycle', command_uuid: command, state: 'started', ...ctx.base() });
    await waitFor(turn[1]);
    ctx.out({ type: 'system', subtype: 'init', model: ctx.model, permissionMode: 'default', tools: ['Bash', 'Read', 'Agent'], cwd: ctx.cwd, ...ctx.base() });
    const message = { role: 'user', content: LOOP.peer };
    ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base(), uuid: command, isReplay: true });
    ctx.keep({ type: 'user', uuid: command, message });
    ctx.answer([{ type: 'text', text: LOOP.fired }], 'end_turn');
    await waitFor(release[1]);
    ctx.answer([{ type: 'text', text: LOOP.done }], 'end_turn');
    ctx.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', total_cost_usd: 0.01,
      usage: ctx.usage, num_turns: 1, result: LOOP.done, ...ctx.base() });
    ctx.out({ type: 'command_lifecycle', command_uuid: command, state: 'completed', ...ctx.base() });
  })().catch(() => {});
}

module.exports = { play, LOOP };
