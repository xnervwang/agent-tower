// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code subagent's `subagent` events carry of the program's task_progress messages
 * (src/engines/claude/subagent-data.js `progress`), as Claude Code's panel keeps them for the subagent: the step from the
 * latest message without a summary (its description where it is not the task's own, else its tool), the summary kept
 * once one came, the count of calls, how long the program says it has run (the latest usage's duration_ms, the notice
 * of its end's last), and bidirectional control characters written as \uXXXX. The messages are shaped as the program
 * 2.1.352 sends them, with made-up ids.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const D = require(path.join(root, 'src', 'engines', 'claude', 'subagent-data.js'));
  const S = 'd4e5f6a7-b8c9-4d0e-8f1a-2b3c4d5e6f71';
  let clock = Date.parse('2026-12-18T10:00:00.000Z');
  let seq = 0;
  const mapper = () => M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '', transcript: () => '' });
  const feedAll = (m, msgs) => msgs.flatMap((x) => { clock += 100; return m.feed({ session_id: S, ...x }); });
  const sys = (subtype, fields) => ({ type: 'system', subtype, ...fields });
  const init = sys('init', { session_id: S, cwd: '/work', model: 'claude-x', tools: [] });
  const call = (id, name, input, parent = null) => ({ type: 'assistant', parent_tool_use_id: parent,
    message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });
  const progress = (fields, uses) => sys('task_progress', { task_id: 'a7f0', tool_use_id: 'tu-sub', subagent_type: 'general-purpose',
    usage: { total_tokens: 13000 + uses, tool_uses: uses, duration_ms: 1000 * uses }, ...fields });
  const progressOf = (evs) => evs.filter((e) => e.type === 'subagent' && e.childId === 'tu-sub' && !e.event).map((e) => e.progress || null);

  const m = mapper();
  m.startTurn('t1');
  const evs = feedAll(m, [
    init,
    call('tu-sub', 'Agent', { description: 'Survey the sources', prompt: 'Look around.', subagent_type: 'general-purpose' }),
    sys('task_started', { task_id: 'a7f0', tool_use_id: 'tu-sub', description: 'Survey the sources', task_type: 'local_agent', is_backgrounded: false }),
    progress({ description: 'Reading src/a.js', last_tool_name: 'Read' }, 1),
    call('tu-r', 'Read', { file_path: '/work/src/a.js' }, 'tu-sub'),
    progress({ description: 'Running List files in src directory', last_tool_name: 'Bash' }, 2),
  ]);
  eq(progressOf(evs).filter(Boolean), [
    { step: 'Reading src/a.js', tool: 'Read', toolUses: 1, durationMs: 1000 },
    { step: 'Running List files in src directory', tool: 'Bash', toolUses: 2, durationMs: 2000 },
  ], 'each progress message gives the subagent\'s next event its step, tool, count of calls and how long it has run');

  const same = feedAll(m, [progress({ description: 'Survey the sources', last_tool_name: 'LS' }, 3)]);
  eq(progressOf(same), [{ step: 'LS', tool: 'LS', toolUses: 3, durationMs: 3000 }], 'a message that only repeats the task\'s own description has its tool for a step');

  const summed = feedAll(m, [
    progress({ description: 'Listing files in src directory', summary: 'Listing files in src directory' }, 3),
    progress({ description: 'Searching for TODO', last_tool_name: 'Grep' }, 4),
  ]);
  eq(progressOf(summed), [
    { step: 'LS', tool: 'LS', summary: 'Listing files in src directory', toolUses: 3, durationMs: 3000 },
    { step: 'Searching for TODO', tool: 'Grep', summary: 'Listing files in src directory', toolUses: 4, durationMs: 4000 },
  ], 'a summary leaves the step as it was, and is kept once one came');

  const bidi = feedAll(m, [progress({ description: 'Reading src/\u202Eb.js', last_tool_name: 'Read' }, 5)]);
  eq(progressOf(bidi).map((p) => p && p.step), ['Reading src/\\u202Eb.js'], 'a bidirectional control character is written as \\uXXXX, as the panel writes it');

  const quiet = feedAll(m, [progress({ description: 'Reading src/\u202Eb.js', last_tool_name: 'Read' }, 5)]);
  eq(progressOf(quiet), [], 'a message that changes nothing gives no event');

  /* The data alone: the notice of its end counts its calls too. */
  const data = D.createSubagentData();
  data.see(call('tu-x', 'Agent', { description: 'Check', prompt: 'Check.' }));
  data.see(sys('task_progress', { task_id: 'b1', tool_use_id: 'tu-x', description: 'Finding **/*.md', last_tool_name: 'Glob', usage: { total_tokens: 900, tool_uses: 1, duration_ms: 500 } }));
  eq(data.see(sys('task_notification', { task_id: 'b1', tool_use_id: 'tu-x', status: 'completed', summary: 'Done.', usage: { total_tokens: 1000, tool_uses: 2, duration_ms: 900 } })), ['tu-x'], 'the notice of its end changes the subagent');
  eq(data.fields('tu-x').progress, { step: 'Finding **/*.md', tool: 'Glob', toolUses: 2, durationMs: 900 },
    'the notice of its end gives the count of its calls and how long it ran, and its summary is not a progress summary');
  data.see(sys('task_notification', { task_id: 'b1', tool_use_id: 'tu-x', status: 'completed', summary: 'Done again.' }));
  eq(data.fields('tu-x').progress.durationMs, 900, 'a notice with no usage leaves how long it ran as it was');
  data.see(sys('task_progress', { task_id: 'b1', tool_use_id: 'tu-x', description: 'Finding **/*.md', last_tool_name: 'Glob', usage: { total_tokens: 900, tool_uses: 3, duration_ms: 0 } }));
  eq(data.fields('tu-x').progress.durationMs, undefined, 'a usage of no time says none, as the latest one given');

  /* With no task_started (the program sends one first), the task's description is its Agent call's. */
  const bare = D.createSubagentData();
  bare.see(call('tu-y', 'Agent', { description: 'Look around', prompt: 'Look.' }));
  bare.see(sys('task_progress', { task_id: 'c2', tool_use_id: 'tu-y', description: 'Look around', last_tool_name: 'LS', usage: { total_tokens: 0, tool_uses: 1, duration_ms: 0 } }));
  eq(bare.fields('tu-y').progress, { step: 'LS', tool: 'LS', toolUses: 1 }, 'a message that repeats the Agent call\'s description has its tool for a step');

  eq([D.fieldsOf(null), D.fieldsOf({ progress: { step: '', tool: '', summary: '', toolUses: 0 } })], [{}, {}], 'a subagent no progress message spoke of carries none');
};
