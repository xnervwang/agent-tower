// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation written by an older Codex, replayed: each of the model's messages is a reply of its own, so that
 * two in a row are two rows on the page and not one paragraph run together, and the commands it ran between them, which
 * that Codex recorded only as the model's calls and thread/read leaves out, are read from the rollout
 * (src/engines/codex/older-calls.js) and drawn where they ran, like the commands thread/read gives. A turn a newer
 * Codex wrote has its commands from thread/read alone, each once. An older Codex's turn that a newer Codex rewrote in its
 * own format, with item_completed lines for the messages alone, keeps its commands and file changes from the rollout.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const mapper = require(path.join(root, 'src', 'engines', 'codex', 'mapper.js'));
  const older = require(path.join(root, 'src', 'engines', 'codex', 'older-calls.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const T0 = Date.UTC(2026, 11, 8, 21, 21, 0);
  const iso = (ms) => new Date(ms).toISOString();
  const write = (rows) => {
    const f = path.join(tmp('older-commands'), 'rollout-2026-12-08T21-21-00-th.jsonl');
    fs.writeFileSync(f, rows.map(([at, type, payload]) => JSON.stringify({ timestamp: iso(T0 + at), type, payload })).join('\n') + '\n');
    return f;
  };
  const say = (at, text) => [[at, 'response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] }], [at, 'event_msg', { type: 'agent_message', message: text }]];
  const think = (at, text) => [[at, 'response_item', { type: 'reasoning', summary: [{ type: 'summary_text', text }], content: null }], [at, 'event_msg', { type: 'agent_reasoning', text }]];
  const shell = (at, id, cmd, end, output) => [[at, 'response_item', { type: 'function_call', name: 'shell', arguments: JSON.stringify({ command: ['bash', '-lc', cmd], workdir: '/w', timeout_ms: 120000 }), call_id: id }],
    ...(end == null ? [] : [[end, 'response_item', { type: 'function_call_output', call_id: id, output }]])];
  const turnHead = (id, user) => [[0, 'turn_context', { turn_id: id, cwd: '/w', model: 'gpt-5.2-codex', effort: 'medium' }], [0, 'event_msg', { type: 'task_started', turn_id: id }],
    [0, 'response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: user }] }], [0, 'event_msg', { type: 'user_message', message: user }]];
  const seq = (evs) => evs.filter((e) => ['userMessage', 'text', 'reasoning', 'toolCall'].includes(e.type))
    .map((e) => (e.type === 'text' ? `T:${e.delta}` : e.type === 'toolCall' ? `C:${e.input.command}` : e.type === 'reasoning' ? `R:${e.delta}` : 'U'));

  /* A turn of four messages and three commands: two between messages, the last after the last message. Between the
     last two messages there is only an apply_patch call whose patch names no file, so it gives no file change. */
  await section('an older Codex\'s turn', async () => {
    const file = write([[0, 'session_meta', { id: 'th', cwd: '/w' }], ...turnHead('t1', 'Current card grid code store pause handle.'),
      ...think(1000, 'Looking first.'),
      ...say(2000, 'Green probe result build import part simple.'),
      ...shell(3000, 'call_a', "sed -n '1,200p' src/a.js", 3500, JSON.stringify({ output: 'line one\n', metadata: { exit_code: 0, duration_seconds: 0.4 } })),
      ...say(4000, 'Simple context minor detail.'),
      ...think(4500, 'Now the search.'),
      ...shell(5000, 'call_b', 'rg -n grid src', 5200, 'Exit code: 1\nWall time: 0.2 seconds\nOutput:\nnothing found\n'),
      ...say(6000, 'Flat add trigger inside safe query.'),
      [6500, 'response_item', { type: 'custom_tool_call', status: 'completed', call_id: 'call_p', name: 'apply_patch', input: '*** Begin Patch\n*** End Patch' }],
      ...say(7000, 'Alter store grid total watch.'),
      ...shell(8000, 'call_c', 'ls -la', null, null),
      [9000, 'event_msg', { type: 'task_complete', turn_id: 't1' }]]);
    const thread = { id: 'th', path: file, cwd: '/w', turns: [{ id: 't1', status: 'completed', startedAt: (T0 / 1000), completedAt: (T0 + 9000) / 1000, items: [
      { type: 'userMessage', id: 'item-1', content: [{ type: 'text', text: 'Current card grid code store pause handle.' }] },
      { type: 'reasoning', id: 'item-2', summary: ['Looking first.'], content: [] },
      { type: 'agentMessage', id: 'item-3', text: 'Green probe result build import part simple.' },
      { type: 'agentMessage', id: 'item-4', text: 'Simple context minor detail.' },
      { type: 'reasoning', id: 'item-5', summary: ['Now the search.'], content: [] },
      { type: 'agentMessage', id: 'item-6', text: 'Flat add trigger inside safe query.' },
      { type: 'agentMessage', id: 'item-7', text: 'Alter store grid total watch.' }] }] };
    const evs = mapper.historyEvents(thread);
    eq(seq(evs), ['U', 'R:Looking first.', 'T:Green probe result build import part simple.', "C:bash -lc 'sed -n '\\''1,200p'\\'' src/a.js'", 'T:Simple context minor detail.',
      'R:Now the search.', "C:bash -lc 'rg -n grid src'", 'T:Flat add trigger inside safe query.', 'T:Alter store grid total watch.', "C:bash -lc 'ls -la'"],
    'each command sits where it ran, after the reasoning and message before it and before the message after it');
    eq(evs.filter((e) => e.type === 'text').map((e) => e.replyId), ['item-3', 'item-4', 'item-6', 'item-7'], 'each of the model\'s messages is a reply of its own, by its item');
    const calls = evs.filter((e) => e.type === 'toolCall');
    eq(calls.map((c) => [c.id, c.name, c.input.cwd, c.at]), [['call_a', 'shell', '/w', T0 + 3000], ['call_b', 'shell', '/w', T0 + 5000], ['call_c', 'shell', '/w', T0 + 8000]],
      'a command is a shell call with its folder and the time the model called it, the same as a command from thread/read');
    const results = evs.filter((e) => e.type === 'toolResult');
    eq(results.map((r) => [r.id, r.content, r.isError, r.display.exitCode, r.display.durationMs]), [['call_a', 'line one\n', false, 0, 400],
      ['call_b', 'nothing found\n\nExit code 1', true, 1, 200], ['call_c', '', false, null, null]],
    'its output, exit code and how long it ran as the tool wrote them, and none for a command the rollout has no output for');

    const s = vm.reduceAll(evs, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), 1);
    const rows = s.items.filter((it) => it.kind === 'text' || it.kind === 'tool').map((it) => (it.kind === 'tool' ? `tool:${it.name}` : it.text));
    eq(rows, ['Green probe result build import part simple.', 'tool:shell', 'Simple context minor detail.', 'tool:shell', 'Flat add trigger inside safe query.',
      'Alter store grid total watch.', 'tool:shell'], 'on the page each message is a row of its own, including the two in a row, and each command is a call\'s row between them');
    const glued = s.items.filter((it) => it.kind === 'text' && /[.!?][A-Z]/.test(it.text)).map((it) => it.text);
    eq(glued, [], 'no message runs into the next: no row has one message\'s last word glued to the next message\'s first');
  });

  await section('reasoning that is not the rollout\'s', async () => {
    /* thread/read gives one reasoning item where the rollout has two: the command goes before the next message. */
    const file = write([...turnHead('t1', 'Go.'), ...say(1000, 'One.'), ...think(1500, 'a'), ...shell(2000, 'call_a', 'make', 2100, JSON.stringify({ output: '', metadata: { exit_code: 0 } })),
      ...think(2500, 'b'), ...say(3000, 'Two.')]);
    const evs = mapper.historyEvents({ id: 'th', path: file, turns: [{ id: 't1', status: 'completed', items: [{ type: 'userMessage', id: 'item-1', content: [{ type: 'text', text: 'Go.' }] },
      { type: 'agentMessage', id: 'item-2', text: 'One.' }, { type: 'reasoning', id: 'item-3', summary: ['a', 'b'], content: [] }, { type: 'agentMessage', id: 'item-4', text: 'Two.' }] }] });
    eq(seq(evs), ['U', 'T:One.', 'R:a\n\nb', "C:bash -lc make", 'T:Two.'], 'the command stays where it ran, between the two messages');
  });

  await section('a turn a newer Codex wrote', async () => {
    /* thread/read gives the command's item, written when it completed, under the call's id. */
    const item = { type: 'commandExecution', id: 'call_n', command: "/bin/bash -lc 'git status'", cwd: '/w', status: 'completed', aggregatedOutput: 'clean\n', exitCode: 0, durationMs: 30 };
    const file = write([...turnHead('t1', 'Go.'), ...say(1000, 'Checking.'),
      [2000, 'response_item', { type: 'function_call', name: 'exec_command', arguments: JSON.stringify({ cmd: 'git status' }), call_id: 'call_n' }],
      [2030, 'event_msg', { type: 'item_completed', turn_id: 't1', item: { type: 'CommandExecution', id: 'call_n' } }],
      [2030, 'response_item', { type: 'function_call_output', call_id: 'call_n', output: 'Process exited with code 0\nOutput:\nclean\n' }],
      [2500, 'response_item', { type: 'function_call', name: 'exec_command', arguments: JSON.stringify({ cmd: 'sleep 9' }), call_id: 'call_r' }],
      ...say(3000, 'Clean.')]);
    eq(older.callsOf(file).size, 0, 'the rollout adds no command of its own to a turn that has items, not even a command whose item is not written yet');
    const evs = mapper.historyEvents({ id: 'th', path: file, turns: [{ id: 't1', status: 'completed', items: [{ type: 'userMessage', id: 'u', content: [{ type: 'text', text: 'Go.' }] },
      { type: 'agentMessage', id: 'm1', text: 'Checking.' }, item, { type: 'agentMessage', id: 'm2', text: 'Clean.' }] }] });
    eq(seq(evs), ['U', 'T:Checking.', "C:/bin/bash -lc 'git status'", 'T:Clean.'], 'its command is drawn once, from thread/read');
  });

  await section('an older Codex\'s turn a newer Codex rewrote', async () => {
    /* A newer Codex that resumes the conversation rewrites the rollout in its own format: item_completed lines for the
       user's message, the model's messages and reasoning, none for the calls, which stay the model's calls and their
       output. thread/read gives the messages alone. */
    const done = (at, item) => [at, 'event_msg', { type: 'item_completed', thread_id: 'th', turn_id: 't1', item }];
    const patch = '*** Begin Patch\n*** Update File: src/a.txt\n@@\n-old\n+new\n*** End Patch';
    const file = write([[0, 'session_meta', { id: 'th', cwd: '/w' }], [0, 'turn_context', { turn_id: 't1', cwd: '/w', model: 'gpt-5.2-codex', effort: 'medium' }],
      [0, 'event_msg', { type: 'task_started', turn_id: 't1' }],
      [0, 'response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Go.' }] }],
      done(0, { type: 'UserMessage', id: 'item-1', content: [{ type: 'Text', text: 'Go.' }] }),
      ...say(1000, 'Checking.').slice(0, 1), done(1000, { type: 'AgentMessage', id: 'item-2', content: [{ type: 'Text', text: 'Checking.' }] }),
      ...shell(2000, 'call_a', 'make', 2400, 'Exit code: 0\nWall time: 0.4 seconds\nOutput:\nbuilt\n'),
      [2500, 'response_item', { type: 'custom_tool_call', status: 'completed', call_id: 'call_p', name: 'apply_patch', input: patch }],
      [2600, 'response_item', { type: 'custom_tool_call_output', call_id: 'call_p', output: 'Exit code: 0\nWall time: 0 seconds\nOutput:\nSuccess. Updated the following files:\nM src/a.txt\n' }],
      ...shell(2700, 'call_r', 'sleep 9', null, null),
      ...say(3000, 'Clean.').slice(0, 1), done(3000, { type: 'AgentMessage', id: 'item-3', content: [{ type: 'Text', text: 'Clean.' }] }),
      [9000, 'event_msg', { type: 'task_complete', turn_id: 't1' }]]);
    const got = (older.callsOf(file).get('t1') || []).map((c) => [c.item.id, c.item.type, c.item.status, c.after]);
    eq(got, [['call_a', 'commandExecution', 'completed', 1], ['call_p', 'fileChange', 'completed', 1]],
      'a turn whose item_completed lines are only for messages keeps the calls that have their output, where they ran, and leaves out one with none');
    const evs = mapper.historyEvents({ id: 'th', path: file, cwd: '/w', turns: [{ id: 't1', status: 'completed', items: [{ type: 'userMessage', id: 'item-1', content: [{ type: 'text', text: 'Go.' }] },
      { type: 'agentMessage', id: 'item-2', text: 'Checking.' }, { type: 'agentMessage', id: 'item-3', text: 'Clean.' }] }] });
    const rows = evs.filter((e) => ['userMessage', 'text', 'toolCall'].includes(e.type))
      .map((e) => (e.type === 'text' ? `T:${e.delta}` : e.type === 'userMessage' ? 'U' : e.input.path ? `P:${e.input.path}` : `C:${e.input.command}`));
    eq(rows, ['U', 'T:Checking.', 'C:bash -lc make', 'P:/w/src/a.txt', 'T:Clean.'], 'its command and its file change are drawn between the two messages, where they ran');
  });

  await section('the shell tools of each version', async () => {
    const file = write([...turnHead('t1', 'Go.'),
      [100, 'response_item', { type: 'local_shell_call', call_id: 'call_l', status: 'completed', action: { type: 'exec', command: ['ls', '-la', 'a b'], working_directory: '/x' } }],
      [150, 'response_item', { type: 'function_call_output', call_id: 'call_l', output: JSON.stringify({ output: 'ok\n', metadata: { exit_code: 0, duration_seconds: 1.25 } }) }],
      [200, 'response_item', { type: 'function_call', name: 'shell_command', arguments: JSON.stringify({ command: 'npm test', workdir: '/y' }), call_id: 'call_s' }],
      [250, 'response_item', { type: 'function_call_output', call_id: 'call_s', output: 'Exit code: 2\nWall time: 3.5 seconds\nOutput:\nfailed\n' }],
      [300, 'response_item', { type: 'function_call', name: 'exec_command', arguments: JSON.stringify({ cmd: 'cargo build' }), call_id: 'call_e' }],
      [350, 'response_item', { type: 'function_call_output', call_id: 'call_e', output: 'Chunk ID: 1\nWall time: 0.0500 seconds\nProcess exited with code 0\nOriginal token count: 1\nOutput:\ndone\n' }],
      [400, 'response_item', { type: 'function_call', name: 'container.exec', arguments: JSON.stringify({ command: ['echo', "it's"] }), call_id: 'call_c' }],
      [450, 'response_item', { type: 'function_call_output', call_id: 'call_c', output: { content: 'it\'s\n', success: true } }],
      [500, 'response_item', { type: 'function_call', name: 'shell', namespace: 'some_server', arguments: '{}', call_id: 'call_m' }],
      [600, 'response_item', { type: 'function_call', name: 'update_plan', arguments: '{}', call_id: 'call_u' }]]);
    const got = (older.callsOf(file).get('t1') || []).map((c) => [c.item.id, c.item.command, c.item.cwd, c.item.status, c.item.exitCode, c.item.durationMs, c.item.aggregatedOutput]);
    eq(got, [['call_l', "ls -la 'a b'", '/x', 'completed', 0, 1250, 'ok\n'], ['call_s', 'npm test', '/y', 'failed', 2, 3500, 'failed\n'],
      ['call_e', 'cargo build', '/w', 'completed', 0, 50, 'done\n'], ['call_c', "echo 'it'\\''s'", '/w', 'completed', null, 50, 'it\'s\n']],
    'local_shell_call, shell_command, exec_command and container.exec are read, with a word quoted where a shell needs it; another server\'s tool and update_plan are not');
  });

  await section('live', async () => {
    const got = [];
    const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => 5000, solicited: () => true });
    m.handle('turn/started', { threadId: 'th', turn: { id: 't1' } });
    m.handle('item/agentMessage/delta', { threadId: 'th', turnId: 't1', itemId: 'm1', delta: 'part simple.' });
    m.handle('item/completed', { threadId: 'th', turnId: 't1', item: { type: 'agentMessage', id: 'm1', text: 'part simple.' } });
    m.handle('item/completed', { threadId: 'th', turnId: 't1', item: { type: 'agentMessage', id: 'm2', text: 'Simple context.' } });
    const s = vm.reduceAll(got, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), 1);
    eq(s.items.filter((it) => it.kind === 'text').map((it) => it.text), ['part simple.', 'Simple context.'], 'live, two messages in a row also give two rows');
  });
};
