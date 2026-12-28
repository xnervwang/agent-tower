// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code subagent's `subagent` events take from the program's task_progress messages
 * (src/engines/claude/subagent-data.js `progress`), as Claude Code's panel keeps them for the subagent: the step, from
 * the latest message without a summary (its description, or its tool when the description only repeats the task's own);
 * the summary, kept once one arrives; the count of calls; and bidirectional control characters written as \uXXXX. The
 * messages are shaped as the program 2.1.352 sends them, with made-up ids.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  /* The fields of a subagent's progress this file checks; how long it has run (durationMs) is checked by
     96zzz-engine-claude-subagent-real-ends. */
  const pick = (p) => (p ? Object.fromEntries(Object.entries(p).filter(([k]) => k !== 'durationMs')) : p);
  const D0 = require(path.join(root, 'src', 'engines', 'claude', 'subagent-data.js'));
  const D = { ...D0, createSubagentData: (...a) => {
    const d = D0.createSubagentData(...a);
    return { ...d, fields: (id) => { const f = d.fields(id); return f.progress ? { ...f, progress: pick(f.progress) } : f; } };
  } };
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
  const progressOf = (evs) => evs.filter((e) => e.type === 'subagent' && e.childId === 'tu-sub' && !e.event).map((e) => pick(e.progress) || null);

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
    { step: 'Reading src/a.js', tool: 'Read', toolUses: 1 },
    { step: 'Running List files in src directory', tool: 'Bash', toolUses: 2 },
  ], 'each progress message gives the subagent\'s next event its step, tool and count of calls');

  const same = feedAll(m, [progress({ description: 'Survey the sources', last_tool_name: 'LS' }, 3)]);
  eq(progressOf(same), [{ step: 'LS', tool: 'LS', toolUses: 3 }], 'a message that only repeats the task\'s own description shows its tool as the step');

  const summed = feedAll(m, [
    progress({ description: 'Listing files in src directory', summary: 'Listing files in src directory' }, 3),
    progress({ description: 'Searching for TODO', last_tool_name: 'Grep' }, 4),
  ]);
  eq(progressOf(summed), [
    { step: 'LS', tool: 'LS', summary: 'Listing files in src directory', toolUses: 3 },
    { step: 'Searching for TODO', tool: 'Grep', summary: 'Listing files in src directory', toolUses: 4 },
  ], 'a summary does not change the step, and is kept once it arrives');

  const bidi = feedAll(m, [progress({ description: 'Reading src/\u202Eb.js', last_tool_name: 'Read' }, 5)]);
  eq(progressOf(bidi).map((p) => p && p.step), ['Reading src/\\u202Eb.js'], 'a bidirectional control character is written as \\uXXXX, as the panel writes it');

  const quiet = feedAll(m, [progress({ description: 'Reading src/\u202Eb.js', last_tool_name: 'Read' }, 5)]);
  eq(progressOf(quiet), [], 'a message that changes nothing gives no event');

  /* The subagent data on its own: the end notice also gives the call count. */
  const data = D.createSubagentData();
  data.see(call('tu-x', 'Agent', { description: 'Check', prompt: 'Check.' }));
  data.see(sys('task_progress', { task_id: 'b1', tool_use_id: 'tu-x', description: 'Finding **/*.md', last_tool_name: 'Glob', usage: { total_tokens: 900, tool_uses: 1, duration_ms: 500 } }));
  eq(data.see(sys('task_notification', { task_id: 'b1', tool_use_id: 'tu-x', status: 'completed', summary: 'Done.', usage: { total_tokens: 1000, tool_uses: 2, duration_ms: 900 } })), ['tu-x'], 'the end notice changes the subagent');
  eq(data.fields('tu-x').progress, { step: 'Finding **/*.md', tool: 'Glob', toolUses: 2 }, 'the end notice gives the count of its calls, and its summary is not taken as a progress summary');

  /* With no task_started (the program sends one first), the task's description is its Agent call's. */
  const bare = D.createSubagentData();
  bare.see(call('tu-y', 'Agent', { description: 'Look around', prompt: 'Look.' }));
  bare.see(sys('task_progress', { task_id: 'c2', tool_use_id: 'tu-y', description: 'Look around', last_tool_name: 'LS', usage: { total_tokens: 0, tool_uses: 1, duration_ms: 0 } }));
  eq(bare.fields('tu-y').progress, { step: 'LS', tool: 'LS', toolUses: 1 }, 'a message that repeats the Agent call\'s description shows its tool as the step');

  eq([D.fieldsOf(null), D.fieldsOf({ progress: { step: '', tool: '', summary: '', toolUses: 0 } })], [{}, {}], 'a subagent with no progress messages gets no progress fields');
};
