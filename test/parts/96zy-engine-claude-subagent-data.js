// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code subagent's `subagent` events carry besides its steps (src/engines/claude/subagent-data.js): its
 * tokens so far, the file of its own transcript and its model, while the conversation runs (mapper.js) and in a replay
 * of its transcript (history.js). The messages and records are shaped like those of Claude Code 2.1.346, with made-up
 * ids.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root, tmp }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const D = require(path.join(root, 'src', 'engines', 'claude', 'subagent-data.js'));
  const S = 'd4e5f6a7-b8c9-4d0e-8f1a-2b3c4d5e6f70';
  let clock = Date.parse('2026-12-14T10:00:00.000Z');
  let seq = 0;
  const dir = tmp('subagent-data');
  const proj = path.join(dir, 'projects', '-work');
  const own = path.join(proj, `${S}.jsonl`);
  const mapper = (transcript = (sid) => (sid === S ? own : '')) => M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '', transcript });
  const feedAll = (m, msgs) => msgs.flatMap((x) => { clock += 100; return m.feed({ session_id: S, ...x }); });
  const sys = (subtype, fields) => ({ type: 'system', subtype, ...fields });
  const init = sys('init', { session_id: S, cwd: '/work', model: 'claude-x', tools: [] });
  const call = (id, name, input, parent = null, model = 'claude-x') => ({ type: 'assistant', parent_tool_use_id: parent,
    message: { model, id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });
  const result = (id, content, { parent = null, meta } = {}) => ({ type: 'user', parent_tool_use_id: parent, ...(meta ? { tool_use_result: meta } : {}),
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] } });
  const progress = (taskId, toolId, total) => sys('task_progress', { task_id: taskId, tool_use_id: toolId, description: 'Running a step', usage: { total_tokens: total, tool_uses: 1, duration_ms: 2000 }, last_tool_name: 'Bash' });
  /* A subagent's events other than its steps, as [status, tokens, transcript, model]. */
  const shown = (evs, id) => evs.filter((e) => e.type === 'subagent' && e.childId === id && !e.event).map((e) => [e.status, e.tokens || 0, e.transcript || '', e.model || '']);
  const fileOf = (agentId) => path.join(proj, S, 'subagents', `agent-${agentId}.jsonl`);

  eq([D.tokensOf({ input_tokens: 2, cache_creation_input_tokens: 96, cache_read_input_tokens: 11958, output_tokens: 54 }), D.tokensOf(null),
    D.subagentFile('/c/p/s.jsonl', 'a1b2'), D.subagentFile('/c/p/s.jsonl', '../x'), D.modelOf({ model: '<synthetic>' })],
  [12110, 0, path.join('/c/p/s', 'subagents', 'agent-a1b2.jsonl'), '', ''],
  'a model call\'s tokens are what it took in and gave out, and a subagent\'s transcript is named by its agent id beside the conversation\'s');

  /* While it runs: a subagent in the foreground of the turn */
  {
    const m = mapper();
    m.startTurn('t1');
    const t0 = clock;
    const evs = feedAll(m, [
      init,
      call('tu-fg', 'Agent', { description: 'fg worker', prompt: 'Sleep, then say done.', run_in_background: false, model: 'haiku' }),
      sys('task_started', { task_id: 'a0f1', tool_use_id: 'tu-fg', description: 'fg worker', is_backgrounded: false, task_type: 'local_agent' }),
      call('tu-b1', 'Bash', { command: 'sleep 1' }, 'tu-fg', 'claude-sub'),
      progress('a0f1', 'tu-fg', 11306),
      result('tu-b1', '', { parent: 'tu-fg' }),
      progress('a0f1', 'tu-fg', 11306),
      progress('a0f1', 'tu-fg', 11965),
      result('tu-fg', 'Done.', { meta: { status: 'completed', agentId: 'a0f1', totalTokens: 12110, resolvedModel: 'global.claude-sub' } }),
    ]);
    eq(shown(evs, 'tu-fg'), [
      ['running', 0, '', 'haiku'],
      ['running', 0, fileOf('a0f1'), 'haiku'],
      ['running', 11306, fileOf('a0f1'), 'claude-sub'],
      ['running', 11965, fileOf('a0f1'), 'claude-sub'],
      ['done', 12110, fileOf('a0f1'), 'claude-sub'],
    ], 'a running subagent in the foreground names its transcript once its task starts and its tokens each time they change, and its end has the count its call\'s result gives, with the model its own calls answered from');
    eq(evs.filter((e) => e.type === 'subagent' && e.childId === 'tu-fg' && !e.event).map((e) => [e.status, e.startedAt - t0, e.at - t0]),
      [['running', 200, 200], ['running', 200, 300], ['running', 200, 500], ['running', 200, 800], ['done', 200, 900]],
      'each of a running subagent\'s events says when its call was made and when the message it comes from was sent');
  }

  /* While it runs: a subagent in the background, which hands back after the turn */
  {
    const m = mapper();
    m.startTurn('t2');
    const evs = feedAll(m, [
      init,
      call('tu-bg', 'Agent', { description: 'bg worker', prompt: 'Sleep, then say done.', run_in_background: true }),
      sys('background_tasks_changed', { tasks: [{ task_id: 'a0b2', task_type: 'local_agent', description: 'bg worker' }] }),
      sys('task_started', { task_id: 'a0b2', tool_use_id: 'tu-bg', description: 'bg worker', is_backgrounded: true, task_type: 'local_agent' }),
      result('tu-bg', 'Async agent launched successfully.', { meta: { isAsync: true, status: 'async_launched', agentId: 'a0b2', resolvedModel: 'global.claude-small' } }),
      { type: 'result', subtype: 'success', is_error: false, num_turns: 1, stop_reason: 'end_turn', total_cost_usd: 0.01, usage: {} },
      progress('a0b2', 'tu-bg', 12086),
      sys('task_started', { task_id: 'b0c3', tool_use_id: 'tu-b2', description: 'Sleep', is_backgrounded: false, task_type: 'local_bash', owned_by_subagent: true, parent_task_id: 'a0b2' }),
      sys('task_notification', { task_id: 'b0c3', tool_use_id: 'tu-b2', status: 'completed', summary: 'Sleep', owned_by_subagent: true }),
      sys('task_updated', { task_id: 'a0b2', patch: { status: 'completed' } }),
      sys('task_notification', { task_id: 'a0b2', tool_use_id: 'tu-bg', status: 'completed', summary: 'Done.', summary_is_report: true,
        usage: { total_tokens: 12850, tool_uses: 2, duration_ms: 19000 } }),
      sys('background_tasks_changed', { tasks: [] }),
    ]);
    eq(shown(evs, 'tu-bg'), [
      ['running', 0, '', ''],
      ['running', 0, fileOf('a0b2'), ''],
      ['running', 12086, fileOf('a0b2'), 'global.claude-small'],
      ['done', 12850, fileOf('a0b2'), 'global.claude-small'],
    ], 'a subagent in the background names its transcript and its tokens while it runs, and its end has the count its task\'s notice gives, with the model its call resolved to; a command of its own adds nothing');
  }

  /* While it runs, before the conversation's transcript is found */
  {
    let found = '';
    const m = mapper(() => found);
    m.startTurn('t3');
    const before = feedAll(m, [
      init,
      call('tu-nf', 'Agent', { description: 'no file yet', prompt: 'Look.' }),
      sys('task_started', { task_id: 'a0d4', tool_use_id: 'tu-nf', description: 'no file yet', is_backgrounded: false, task_type: 'local_agent' }),
      progress('a0d4', 'tu-nf', 9000),
    ]);
    found = own;
    const after = feedAll(m, [progress('a0d4', 'tu-nf', 9500)]);
    eq([shown(before, 'tu-nf'), shown(after, 'tu-nf')], [[['running', 0, '', ''], ['running', 9000, '', '']], [['running', 9500, fileOf('a0d4'), '']]],
      'a subagent\'s tokens show while the conversation\'s transcript is not found, and its own transcript once it is');
  }

  /* In a replay */
  {
    const t = (n) => `2026-12-14T11:${String(n).padStart(2, '0')}:00.000Z`;
    const sub = path.join(proj, S, 'subagents');
    fs.mkdirSync(sub, { recursive: true });
    const rec = (r) => JSON.stringify(r);
    const use = (input, creation, read, output) => ({ input_tokens: input, cache_creation_input_tokens: creation, cache_read_input_tokens: read, output_tokens: output });
    const asst = (n, id, blocks, { model = 'claude-x', stop = 'end_turn', usage = use(10, 100, 1000, 20), extra = {} } = {}) => rec({ type: 'assistant', timestamp: t(n), cwd: '/work', uuid: `u-${id}`,
      message: { id, model, role: 'assistant', content: blocks, usage, stop_reason: stop }, ...extra });
    const res = (n, id, content, account) => rec({ type: 'user', timestamp: t(n), cwd: '/work', uuid: `u-r${n}`, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] },
      ...(account ? { toolUseResult: account } : {}) });
    const notice = '<task-notification>\n<task-id>a0b2</task-id>\n<tool-use-id>tu-bg</tool-use-id>\n<status>completed</status>\n<summary>Agent "bg worker" finished</summary>\n'
      + '<result>Done.</result>\n<usage><subagent_tokens>12850</subagent_tokens><tool_uses>2</tool_uses><duration_ms>19000</duration_ms></usage>\n</task-notification>';
    fs.writeFileSync(own, [
      rec({ type: 'user', timestamp: t(1), cwd: '/work', uuid: 'u-1', message: { role: 'user', content: [{ type: 'text', text: 'Start the workers' }] } }),
      asst(2, 'm-1', [{ type: 'tool_use', id: 'tu-fg', name: 'Agent', input: { description: 'fg worker', prompt: 'Sleep.', model: 'haiku' } },
        { type: 'tool_use', id: 'tu-bg', name: 'Agent', input: { description: 'bg worker', prompt: 'Sleep.', run_in_background: true } },
        { type: 'tool_use', id: 'tu-run', name: 'Agent', input: { description: 'still running', prompt: 'Sleep long.', run_in_background: true } }], { stop: 'tool_use' }),
      res(3, 'tu-bg', 'Async agent launched successfully.', { isAsync: true, status: 'async_launched', agentId: 'a0b2', resolvedModel: 'global.claude-small' }),
      res(4, 'tu-run', 'Async agent launched successfully.', { isAsync: true, status: 'async_launched', agentId: 'a0e5' }),
      res(5, 'tu-fg', 'Done.', { status: 'completed', agentId: 'a0f1', totalTokens: 12110, resolvedModel: 'global.claude-sub' }),
      asst(6, 'm-2', [{ type: 'text', text: 'Started.' }]),
      rec({ type: 'user', timestamp: t(7), cwd: '/work', uuid: 'u-7', origin: { kind: 'task-notification', producer: 'session-task' }, message: { role: 'user', content: notice } }),
      asst(8, 'm-3', [{ type: 'text', text: 'It finished.' }]),
    ].join('\n') + '\n');
    const side = { isSidechain: true };
    fs.writeFileSync(path.join(sub, 'agent-a0f1.jsonl'), [
      rec({ type: 'user', isSidechain: true, agentId: 'a0f1', timestamp: t(2), message: { role: 'user', content: 'Sleep.' } }),
      asst(3, 's-1', [{ type: 'text', text: 'Sleeping.' }], { model: 'claude-sub', usage: use(2, 96, 11000, 54), extra: { ...side, agentId: 'a0f1' } }),
    ].join('\n') + '\n');
    fs.writeFileSync(path.join(sub, 'agent-a0f1.meta.json'), JSON.stringify({ description: 'fg worker', toolUseId: 'tu-fg', model: 'global.claude-sub', finished: true }));
    /* The background worker's transcript is gone; its metadata is left. */
    fs.writeFileSync(path.join(sub, 'agent-a0b2.meta.json'), JSON.stringify({ description: 'bg worker', toolUseId: 'tu-bg', model: 'haiku', finished: true }));
    fs.writeFileSync(path.join(sub, 'agent-a0e5.jsonl'), [
      rec({ type: 'user', isSidechain: true, agentId: 'a0e5', timestamp: t(2), message: { role: 'user', content: 'Sleep long.' } }),
      asst(3, 's-2', [{ type: 'tool_use', id: 'tu-s1', name: 'Bash', input: { command: 'sleep 600' } }], { model: 'claude-small', stop: 'tool_use', usage: use(5, 1115, 11592, 86), extra: { ...side, agentId: 'a0e5' } }),
      rec({ type: 'user', isSidechain: true, agentId: 'a0e5', timestamp: t(4), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-s1', content: '' }] } }),
      asst(5, 's-3', [{ type: 'tool_use', id: 'tu-s2', name: 'Bash', input: { command: 'sleep 600' } }], { model: 'claude-small', stop: 'tool_use', usage: use(5, 131, 12000, 7), extra: { ...side, agentId: 'a0e5' } }),
    ].join('\n') + '\n');
    fs.writeFileSync(path.join(sub, 'agent-a0e5.meta.json'), JSON.stringify({ description: 'still running', toolUseId: 'tu-run', finished: false }));
    const h = await H.historyOf(own);
    eq([shown(h, 'tu-fg'), shown(h, 'tu-bg'), shown(h, 'tu-run')], [
      [['running', 12110, fileOf('a0f1'), 'claude-sub'], ['done', 12110, fileOf('a0f1'), 'claude-sub']],
      [['running', 12850, '', 'global.claude-small'], ['done', 12850, '', 'global.claude-small']],
      [['running', 12143, fileOf('a0e5'), 'claude-small'], ['stopped', 12143, fileOf('a0e5'), 'claude-small']],
    ], 'a replayed subagent has its transcript where the file is there, its model, and the tokens its end gave or, for one that did not end, what its own transcript\'s last model call used');
    eq(h.filter((e) => e.type === 'subagent' && e.event).some((e) => 'tokens' in e || 'transcript' in e || 'model' in e), false,
      'a replayed subagent\'s steps carry none of these');
    const times = (id) => h.filter((e) => e.type === 'subagent' && e.childId === id && !e.event).map((e) => `${e.status} ${new Date(e.startedAt).toISOString().slice(14, 16)}-${new Date(e.at).toISOString().slice(14, 16)}`);
    eq([times('tu-fg'), times('tu-bg'), times('tu-run')], [['running 02-02', 'done 02-05'], ['running 02-02', 'done 02-07'], ['running 02-02', 'stopped 02-08']],
      'a replayed subagent starts when its call was made and ends when its call\'s result or its task\'s notice came, or with the transcript when it did not end');
  }
};
