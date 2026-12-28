// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code subagent stopped with stop_task, as the conversation's mapper (src/engines/claude/mapper.js) tells it:
 * one the turn waited for ends stopped with its summary, not failed for the error its call gets; the messages the
 * program still sends for a stopped subagent say it is stopped, not running; and the notice of a background subagent
 * stopped in a turn is shown once, as a line, when the program replays it. The messages are shaped like those of Claude Code
 * 2.1.346, with made-up ids.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const S = 'c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f';
  let clock = Date.parse('2026-12-14T09:00:00.000Z');
  let seq = 0;
  const mapper = () => M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '' });
  const feedAll = (m, msgs) => msgs.flatMap((x) => { clock += 100; return m.feed({ session_id: S, ...x }); });
  const sys = (subtype, fields) => ({ type: 'system', subtype, ...fields });
  const call = (id, name, input, parent = null) => ({ type: 'assistant', parent_tool_use_id: parent,
    message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });
  const result = (id, content, { parent = null, isError = false, meta } = {}) => ({ type: 'user', parent_tool_use_id: parent, ...(meta ? { tool_use_result: meta } : {}),
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: isError }] } });
  const REFUSED = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected.';
  const subs = (evs, id) => evs.filter((e) => e.type === 'subagent' && e.childId === id);

  /* A subagent the turn waits for, stopped */
  {
    const m = mapper();
    m.startTurn('t1');
    const evs = feedAll(m, [
      call('tu-fg', 'Agent', { description: 'fg sleeper', prompt: 'Sleep, then say done.', run_in_background: false }),
      sys('task_started', { task_id: 'a-fg', tool_use_id: 'tu-fg', description: 'fg sleeper', is_backgrounded: false, task_type: 'local_agent' }),
      call('tu-sleep', 'Bash', { command: 'sleep 60' }, 'tu-fg'),
      sys('task_updated', { task_id: 'a-fg', patch: { status: 'killed' } }),
      sys('task_notification', { task_id: 'a-fg', tool_use_id: 'tu-fg', status: 'stopped', summary: 'fg sleeper' }),
      result('tu-sleep', REFUSED, { parent: 'tu-fg', isError: true }),
      result('tu-fg', '[Request interrupted by user for tool use]', { isError: true }),
    ]);
    const mine = subs(evs, 'tu-fg');
    const end = mine.filter((e) => !e.event).pop();
    const after = mine.filter((e) => e.event && e.event.type === 'toolResult');
    eq([end && end.status, end && end.summary, after.map((e) => e.status), mine.some((e) => e.status === 'failed')], ['stopped', 'fg sleeper', ['stopped'], false],
      'a subagent the turn waited for ends stopped with its summary once stop_task stopped it, and what it sends after that says so, not running');
  }

  /* A background subagent stopped in a turn: its messages after its end, and its notice */
  for (const replayFirst of [true, false]) {
    const m = mapper();
    m.startTurn('t2');
    const replay = { type: 'user', isReplay: true, uuid: 'u-replay', parent_tool_use_id: null, origin: { kind: 'task-notification', producer: 'session-task', runId: 'run-bg' },
      message: { role: 'user', content: '<task-notification>\n<task-id>a-bg</task-id>\n<tool-use-id>tu-bg</tool-use-id>\n<status>killed</status>\n<summary>Agent "bg sleeper" was stopped by user</summary>\n</task-notification>' } };
    const nextCall = { type: 'stream_event', parent_tool_use_id: null, event: { type: 'message_start', message: { model: 'claude-x', id: 'm-next', role: 'assistant', content: [] } } };
    const evs = feedAll(m, [
      call('tu-bg', 'Agent', { description: 'bg sleeper', prompt: 'Sleep, then say done.', run_in_background: true }),
      sys('background_tasks_changed', { tasks: [{ task_id: 'a-bg', task_type: 'local_agent', description: 'bg sleeper' }] }),
      sys('task_started', { task_id: 'a-bg', run_id: 'run-bg', tool_use_id: 'tu-bg', description: 'bg sleeper', is_backgrounded: true, task_type: 'local_agent' }),
      result('tu-bg', 'Async agent launched successfully.', { meta: { isAsync: true, status: 'async_launched' } }),
      call('tu-sleep2', 'Bash', { command: 'sleep 90' }, 'tu-bg'),
      sys('task_updated', { task_id: 'a-bg', patch: { status: 'killed' } }),
      sys('task_notification', { task_id: 'a-bg', run_id: 'run-bg', tool_use_id: 'tu-bg', status: 'stopped', summary: 'bg sleeper' }),
      sys('background_tasks_changed', { tasks: [] }),
      result('tu-sleep2', REFUSED, { parent: 'tu-bg', isError: true }),
      ...(replayFirst ? [replay, nextCall] : [nextCall, replay]),
    ]);
    const mine = subs(evs, 'tu-bg');
    const end = mine.find((e) => !e.event && e.status !== 'running');
    const after = mine.filter((e) => e.event && e.event.type === 'toolResult');
    /* The notice the page draws a line for (one not marked noLine): the replay, which the program sends where the model
       reads the notice in the turn. */
    const told = evs.filter((e) => e.type === 'userMessage' && e.origin === 'task-notification' && e.noLine !== true);
    eq([end && end.status, after.map((e) => e.status), told.length, told[0] && told[0].messageId], ['stopped', ['stopped'], 1, 'u-replay'],
      `a background subagent stopped in a turn ends stopped, what it sends after its end says so, and its notice is shown once when the program replays it ${replayFirst ? 'before' : 'after'} the next model call`);
  }
};
