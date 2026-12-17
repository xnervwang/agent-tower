// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a Claude Code subagent's task runs in the background or the foreground, as its `subagent` events report it
 * (`backgrounded`, src/engines/claude/subagent-data.js) once the program says which. It is in the foreground from its
 * task's start (task_started is_backgrounded false), and in the background once the program moves it there
 * (task_updated) or when its call was launched in the background. The Claude Code panel writes this as "foreground"
 * or "background" in the subagent's details. The messages are shaped like those of Claude Code 2.1.347, with made-up ids.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const D = require(path.join(root, 'src', 'engines', 'claude', 'subagent-data.js'));
  const S = 'e5f6a7b8-c9d0-4e1f-8a2b-3c4d5e6f7a81';
  let clock = Date.parse('2026-12-17T10:00:00.000Z');
  let seq = 0;
  const mapper = () => M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '', transcript: () => '' });
  const feedAll = (m, msgs) => msgs.flatMap((x) => { clock += 100; return m.feed({ session_id: S, ...x }); });
  const sys = (subtype, fields) => ({ type: 'system', subtype, ...fields });
  const init = sys('init', { session_id: S, cwd: '/work', model: 'claude-x', tools: [] });
  const call = (id, name, input) => ({ type: 'assistant', parent_tool_use_id: null, message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });
  const result = (id, content, meta) => ({ type: 'user', parent_tool_use_id: null, ...(meta ? { tool_use_result: meta } : {}),
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] } });
  /* A subagent's events other than its steps, as [status, backgrounded]. */
  const placed = (evs, id) => evs.filter((e) => e.type === 'subagent' && e.childId === id && !e.event).map((e) => [e.status, e.backgrounded]);

  eq([D.fieldsOf({ backgrounded: false }), D.fieldsOf({ backgrounded: true }), D.fieldsOf({})], [{ backgrounded: false }, { backgrounded: true }, {}],
    'a subagent\'s events say whether it runs in the background once that is known, and nothing before that');

  /* A subagent in the foreground, which the program moves to the background. */
  {
    const m = mapper();
    m.startTurn('t1');
    const started = feedAll(m, [init, call('tu-fg', 'Agent', { description: 'fg worker', prompt: 'Sleep, then say done.' }),
      sys('task_started', { task_id: 'a1c2', tool_use_id: 'tu-fg', description: 'fg worker', is_backgrounded: false, task_type: 'local_agent' }),
      sys('task_progress', { task_id: 'a1c2', tool_use_id: 'tu-fg', description: 'Running a step', usage: { total_tokens: 900, tool_uses: 1, duration_ms: 1000 } })]);
    eq(placed(started, 'tu-fg'), [['running', undefined], ['running', false]], 'its task starts in the foreground: its next event says so, without a separate event for that');
    const moved = feedAll(m, [sys('task_updated', { task_id: 'a1c2', patch: { is_backgrounded: true } })]);
    eq(placed(moved, 'tu-fg'), [['running', true]], 'moved to the background, it has an event that says so');
    const again = feedAll(m, [sys('task_updated', { task_id: 'a1c2', patch: { is_backgrounded: true } })]);
    eq(placed(again, 'tu-fg'), [], 'said again, nothing changes');
    const done = feedAll(m, [result('tu-fg', 'Async agent launched successfully.', { isAsync: true, status: 'async_launched', agentId: 'a1c2' })]);
    eq(placed(done, 'tu-fg'), [], 'its call\'s result repeats what its events already said');
  }

  /* A subagent launched in the background, and one whose task the program never names. */
  {
    const m = mapper();
    m.startTurn('t2');
    const evs = feedAll(m, [init, call('tu-bg', 'Agent', { description: 'bg worker', prompt: 'Look around.', run_in_background: true }),
      result('tu-bg', 'Async agent launched successfully.', { isAsync: true, status: 'async_launched', agentId: 'a2d3' })]);
    eq(placed(evs, 'tu-bg'), [['running', undefined]], 'its call launched in the background: no separate event for that');
    const next = feedAll(m, [sys('task_progress', { task_id: 'a2d3', tool_use_id: 'tu-bg', description: 'Running a step', usage: { total_tokens: 700, tool_uses: 1, duration_ms: 1000 } })]);
    eq(placed(next, 'tu-bg'), [['running', true]], 'its next event says it runs in the background');
    const plain = feedAll(m, [call('tu-x', 'Agent', { description: 'x', prompt: 'y' })]);
    eq(placed(plain, 'tu-x'), [['running', undefined]], 'before the program says where it runs, its events say nothing of it');
    const late = feedAll(m, [sys('task_updated', { task_id: 'zz99', patch: { is_backgrounded: true } })]);
    eq(late.filter((e) => e.type === 'subagent'), [], 'a task with no subagent in the conversation changes no subagent');
  }
};
