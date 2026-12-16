// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code conversation's background command or monitor ended, on its `background` event of status 'done':
 * `outcome` 'completed', 'failed' or 'stopped' as the program said, live (background.js, from task_notification and
 * task_updated) and in a replay (history.js, from <task-notification> records, queued notices and TaskStop results),
 * none where the program said nothing. And the context windows the engine keeps (index.js): a model and its [1m]
 * version each have their own. Messages and records are shaped like those of Claude Code 2.1.346, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

/*
 * A stand-in program for the windows: --model, else the `model` of the user's settings, else claude-fake-9, naming every
 * model without the [1m] mark as Claude Code does on Bedrock; each turn's result and get_usage give the window
 * FAKE_WINDOW for the model, and the turn is written to the transcript FAKE_TRANSCRIPT.
 */
function windowsProgram() {
  const fs = require('fs');
  const path = require('path');
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
  const sessionId = opt('--resume') || opt('--session-id');
  let settings = '';
  try { settings = JSON.parse(fs.readFileSync(path.join(process.env.CLAUDE_CONFIG_DIR, 'settings.json'), 'utf8')).model || ''; } catch (_) { settings = ''; }
  const model = (opt('--model') || settings || 'claude-fake-9').replace(/\[1m\]$/i, '');
  const served = model.replace(/^.*?(?=claude-)/, '');
  const WINDOW = Number(process.env.FAKE_WINDOW) || 200000;
  let seq = 0;
  const out = (m) => process.stdout.write(JSON.stringify(m) + '\n');
  const uuid = () => `00000000-0000-4000-9000-${String(++seq).padStart(12, '0')}`;
  const base = () => ({ session_id: sessionId, uuid: uuid() });
  const write = (o) => fs.appendFileSync(process.env.FAKE_TRANSCRIPT, JSON.stringify({ isSidechain: false, cwd: process.cwd(), sessionId, timestamp: new Date().toISOString(), ...o }) + '\n');
  const usage = { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 150000, cache_creation_input_tokens: 100 };
  const onControl = (m) => {
    const req = m.request || {};
    const ok = (response) => out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
    if (req.subtype === 'initialize') {
      ok({ commands: [], models: [{ value: 'default', resolvedModel: model, displayName: 'Default', supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high'] }],
        current_permission_mode: 'default', account: { apiProvider: 'bedrock' }, claude_code_version: '2.1.346', pid: process.pid });
    } else if (req.subtype === 'get_settings') {
      ok({ effective: settings ? { model: settings } : {}, sources: [], applied: { model, effort: 'medium' } });
    } else if (req.subtype === 'get_usage') {
      ok({ session: { total_cost_usd: 0, total_api_duration_ms: 10, total_duration_ms: 10, total_lines_added: 0, total_lines_removed: 0,
        model_usage: { [model]: { inputTokens: 10, outputTokens: 20, costUSD: 0.001, contextWindow: WINDOW, maxOutputTokens: 128000 } } } });
    } else out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: `Unsupported: ${req.subtype}` } });
  };
  const turn = (m) => {
    const text = (m.message.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    out({ type: 'system', subtype: 'init', model, permissionMode: 'default', tools: ['Bash'], cwd: process.cwd(), ...base() });
    out({ type: 'user', message: m.message, parent_tool_use_id: null, ...base(), uuid: m.uuid, isReplay: true });
    write({ type: 'user', uuid: m.uuid, message: m.message });
    const reply = uuid();
    const msg = { model: served, id: `msg_${seq}`, type: 'message', role: 'assistant', content: [{ type: 'text', text: `echo: ${text}` }], usage, stop_reason: 'end_turn' };
    out({ type: 'stream_event', event: { type: 'message_start', message: { model: served, id: msg.id, role: 'assistant', content: [], usage } }, parent_tool_use_id: null, api_message_id: msg.id, ...base() });
    out({ type: 'assistant', message: msg, parent_tool_use_id: null, session_id: sessionId, uuid: reply });
    write({ type: 'assistant', uuid: reply, requestedModel: model, message: msg });
    out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', total_cost_usd: 0.01, usage,
      modelUsage: { [model]: { contextWindow: WINDOW, maxOutputTokens: 128000, costUSD: 0.01 } }, num_turns: 1, result: '', ...base() });
  };
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      const m = JSON.parse(line);
      if (m.type === 'control_request') onControl(m);
      else if (m.type === 'user') turn(m);
    }
  });
  process.stdin.on('end', () => process.exit(0));
}

module.exports = async ({ eq, tmp, root, wait }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const S = '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a';
  const T0 = Date.parse('2026-12-02T09:00:00.000Z');
  const clock = T0;
  const mapper = () => M.createMapper({ now: () => clock, durable: () => [] });
  const feedAll = (m, msgs) => msgs.flatMap((x) => m.feed(x));
  const sys = (subtype, fields) => ({ type: 'system', subtype, session_id: S, ...fields });
  const call = (id, name, input) => ({ type: 'assistant', message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] }, parent_tool_use_id: null, session_id: S });
  const answer = (id, text, meta) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text, is_error: false }] }, parent_tool_use_id: null, session_id: S,
    ...(meta ? { tool_use_result: meta } : {}) });
  const result = () => ({ type: 'result', subtype: 'success', stop_reason: 'end_turn', total_cost_usd: 0, usage: {}, session_id: S });
  const ends = (evs) => evs.filter((e) => e.type === 'background' && e.status === 'done').map((e) => { const x = { ...e }; delete x.at; return x; });
  const started = (id, task, cmd, desc) => [
    call(id, 'Bash', { command: cmd, ...(desc ? { description: desc } : {}), run_in_background: true }),
    sys('task_started', { task_id: task, tool_use_id: id, description: desc || cmd, is_backgrounded: true, task_type: 'local_bash' }),
    answer(id, `Command running in background with ID: ${task}.`, { backgroundTaskId: task, backgroundOutputPath: `/nowhere/${task}.output` }),
  ];

  /* ---------- live ---------- */
  {
    const m = mapper();
    m.startTurn('t1');
    const evs = feedAll(m, [
      ...started('tu1', 'b1', 'make', 'Build'), ...started('tu2', 'b2', 'npm test', 'Run the tests'), ...started('tu3', 'b3', 'sleep 600', 'Long sleep'),
      result(),
      sys('task_notification', { task_id: 'b1', tool_use_id: 'tu1', status: 'completed', output_file: '/nowhere/b1.output', summary: 'Background command "Build" completed (exit code 0)' }),
      sys('task_notification', { task_id: 'b2', tool_use_id: 'tu2', status: 'failed', output_file: '/nowhere/b2.output', summary: 'Background command "Run the tests" failed with exit code 1' }),
      sys('task_updated', { task_id: 'b3', patch: { status: 'killed' } }),
      sys('task_notification', { task_id: 'b3', tool_use_id: 'tu3', status: 'stopped', output_file: '/nowhere/b3.output', summary: 'Long sleep' }),
    ]);
    eq(ends(evs).map((e) => [e.id, e.outcome, e.exitCode]), [['tu1', 'completed', 0], ['tu2', 'failed', undefined], ['tu3', 'stopped', undefined]],
      'live: a command that ended says so as its task_notification did, completed with its exit code, failed, or stopped');
  }
  {
    /* The list drops tasks before any notice: one whose update said how it ended, and one the program said nothing of. */
    const m = mapper();
    m.startTurn('t1');
    const evs = feedAll(m, [
      ...started('tu4', 'b4', 'make lint', 'Lint'), ...started('tu5', 'b5', 'make docs', 'Docs'), ...started('tu6', 'b6', 'make pack', 'Pack'),
      sys('background_tasks_changed', { tasks: [{ task_id: 'b4', task_type: 'local_bash', description: 'Lint' }, { task_id: 'b5', task_type: 'local_bash', description: 'Docs' },
        { task_id: 'b6', task_type: 'local_bash', description: 'Pack' }] }),
      sys('task_updated', { task_id: 'b4', patch: { status: 'killed' } }),
      sys('task_updated', { task_id: 'b5', patch: { status: 'running' } }),
      sys('background_tasks_changed', { tasks: [{ task_id: 'b6', task_type: 'local_bash', description: 'Pack' }] }),
      result(),
    ]);
    const exited = m.processEnded();
    eq([ends(evs).map((e) => [e.id, e.outcome || '']), ends(exited).map((e) => [e.id, e.outcome || ''])], [[['tu4', 'stopped'], ['tu5', '']], [['tu6', '']]],
      'live: a task the list drops ends as its last update said (killed is stopped), and without an outcome when no update said how; one that ends with the process has none either, as Claude Code\'s panel draws it of unknown end');
  }
  {
    /* A Monitor stopped with TaskStop by the model. */
    const m = mapper();
    m.startTurn('t1');
    const evs = feedAll(m, [
      call('tm1', 'Monitor', { command: 'tail -f app.log', description: 'Errors in app.log', timeout_ms: 60000 }),
      sys('task_started', { task_id: 'b7', tool_use_id: 'tm1', description: 'Errors in app.log', is_backgrounded: true, task_type: 'local_bash' }),
      answer('tm1', 'Monitor started (task b7, timeout 60000ms).', { taskId: 'b7', timeoutMs: 60000, persistent: false }),
      sys('task_updated', { task_id: 'b7', patch: { status: 'killed' } }),
      sys('task_notification', { task_id: 'b7', tool_use_id: 'tm1', status: 'stopped', output_file: '', summary: 'Errors in app.log' }),
    ]);
    eq(ends(evs), [{ type: 'background', id: 'tm1', kind: 'monitor', title: 'Errors in app.log', status: 'done', taskId: 'b7', command: 'tail -f app.log', outcome: 'stopped' }],
      'live: a stopped Monitor is stopped, with no summary that only repeats its title');
  }

  /* ---------- replay ---------- */
  const SID = '6e5d4c3b-2a1f-4e0d-9c8b-7a6f5e4d3c2b';
  const dir = tmp('bg-outcome-replay');
  let t0 = T0;
  const U = { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 1000, cache_creation_input_tokens: 100 };
  const rec = (o) => JSON.stringify({ isSidechain: false, cwd: '/w', sessionId: SID, timestamp: new Date(t0 += 1000).toISOString(), ...o });
  const typed = (uuid, text) => rec({ type: 'user', uuid, message: { role: 'user', content: [{ type: 'text', text }] } });
  const callRec = (uuid, id, name, input) => rec({ type: 'assistant', uuid, message: { id: `msg_${uuid}`, role: 'assistant', model: 'claude-fake-1', content: [{ type: 'tool_use', id, name, input }], usage: U, stop_reason: 'tool_use' } });
  const resultRec = (uuid, id, text, account) => rec({ type: 'user', uuid, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text, is_error: false }] }, ...(account ? { toolUseResult: account } : {}) });
  const reply = (uuid, text) => rec({ type: 'assistant', uuid, message: { id: `msg_${uuid}`, role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text }], usage: U, stop_reason: 'end_turn' } });
  const block = (task, tool, status, summary, file) => `<task-notification>\n<task-id>${task}</task-id>\n${tool ? `<tool-use-id>${tool}</tool-use-id>\n` : ''}${file ? `<output-file>${file}</output-file>\n` : ''}<status>${status}</status>\n<summary>${summary}</summary>\n</task-notification>`;
  const notice = (uuid, ...blocks) => rec({ type: 'user', uuid, origin: { kind: 'task-notification' }, message: { role: 'user', content: blocks.join('\n') } });
  const queued = (uuid, ...blocks) => rec({ type: 'attachment', uuid, attachment: { type: 'queued_command', commandMode: 'task-notification', prompt: blocks.join('\n') } });
  const id = (n) => `${String(n).padStart(8, '0')}-1b1b-4c1c-8d1d-${String(n).padStart(12, '0')}`;
  const STOP_TEXT = JSON.stringify({ message: 'Successfully stopped task: b3 (tail -f app.log)', task_id: 'b3', task_type: 'local_bash', command: 'tail -f app.log' });
  const file = path.join(dir, `${SID}.jsonl`);
  fs.writeFileSync(file, [
    typed(id(1), 'Start the work'),
    callRec(id(2), 'tb1', 'Bash', { command: 'make', description: 'Build', run_in_background: true }),
    resultRec(id(3), 'tb1', 'Command running in background with ID: b1. Output is being written to: /nowhere/b1.output', { backgroundTaskId: 'b1', backgroundOutputPath: '/nowhere/b1.output' }),
    callRec(id(4), 'tb2', 'Bash', { command: 'npm   test', run_in_background: true }),
    resultRec(id(5), 'tb2', 'Command running in background with ID: b2. Output is being written to: /nowhere/b2.output'),
    callRec(id(6), 'tm3', 'Monitor', { command: 'tail -f app.log', description: 'Errors in app.log', timeout_ms: 60000 }),
    resultRec(id(7), 'tm3', 'Monitor started (task b3, timeout 60000ms).', { taskId: 'b3', timeoutMs: 60000, persistent: false }),
    callRec(id(8), 'tb4', 'Bash', { command: 'sleep 600', description: 'Long sleep', run_in_background: true }),
    resultRec(id(9), 'tb4', 'Command running in background with ID: b4.', { backgroundTaskId: 'b4' }),
    callRec(id(10), 'tb5', 'Bash', { command: 'ls', description: 'List' }),
    resultRec(id(11), 'tb5', 'a\nb', { stdout: 'a\nb', stderr: '', interrupted: false }),
    reply(id(12), 'Started.'),
    notice(id(13), block('b1', 'tb1', 'completed', 'Background command "Build" completed (exit code 0)', '/nowhere/b1.output')),
    reply(id(14), 'The build is done.'),
    typed(id(15), 'And the tests?'),
    queued(id(16), block('b2', 'tb2', 'failed', 'Background command "npm test" failed with exit code 1', '/nowhere/b2.output')),
    reply(id(17), 'They failed.'),
    notice(id(18), block('b3', 'tm3', 'event', 'ERROR in app.log')),
    reply(id(19), 'An error was logged.'),
    typed(id(20), 'Stop watching'),
    callRec(id(21), 'ts6', 'TaskStop', { task_id: 'b3' }),
    resultRec(id(22), 'ts6', STOP_TEXT, { message: 'Successfully stopped task: b3 (tail -f app.log)', task_id: 'b3' }),
    reply(id(23), 'Stopped.'),
    notice(id(24), block('b4', '', 'killed', 'Background command "Long sleep" was stopped', '/nowhere/b4.output'), block('b9', 'tb9', 'completed', 'Background command "Elsewhere" completed (exit code 0)')),
    reply(id(25), 'The sleep was stopped.'),
    notice(id(26), block('b1', 'tb1', 'completed', 'Background command "Build" completed (exit code 0)', '/nowhere/b1.output')),
    reply(id(27), 'Again.'),
  ].join('\n') + '\n');
  const shown = await H.historyOf(file);
  eq(ends(shown), [
    { type: 'background', id: 'tb1', kind: 'shell', title: 'Build', status: 'done', taskId: 'b1', command: 'make', output: '/nowhere/b1.output', outcome: 'completed',
      summary: 'Background command "Build" completed (exit code 0)', exitCode: 0 },
    { type: 'background', id: 'tb2', kind: 'shell', title: 'npm test', status: 'done', taskId: 'b2', command: 'npm   test', output: '/nowhere/b2.output', outcome: 'failed',
      summary: 'Background command "npm test" failed with exit code 1' },
    { type: 'background', id: 'tm3', kind: 'monitor', title: 'Errors in app.log', status: 'done', taskId: 'b3', command: 'tail -f app.log', outcome: 'stopped' },
    { type: 'background', id: 'tb4', kind: 'shell', title: 'Long sleep', status: 'done', taskId: 'b4', command: 'sleep 600', output: '/nowhere/b4.output', outcome: 'stopped',
      summary: 'Background command "Long sleep" was stopped' },
  ], 'replay: each command and monitor that ended, under its call\'s id, as its notice says (a record, or a notice queued during a turn), killed as stopped, and a Monitor TaskStop stopped as stopped; a monitor\'s event, a foreground command, a task of no call here and a notice given twice end nothing');
  const doneAt = (evs, toolId) => evs.findIndex((e) => e.type === 'background' && e.id === toolId);
  const noticeAt = (evs, uuid) => evs.findIndex((e) => e.type === 'userMessage' && e.messageId === uuid);
  const stopAt = shown.findIndex((e) => e.type === 'toolResult' && e.id === 'ts6');
  eq([doneAt(shown, 'tb1') > 0 && doneAt(shown, 'tb1') < noticeAt(shown, id(13)), doneAt(shown, 'tm3') > stopAt, shown.filter((e) => e.type === 'background').length],
    [true, true, 4], 'each comes where its end is: before the notice\'s message, after the TaskStop call\'s result, and the replay gives no running ones');
  const at = (evs, toolId) => (evs.find((e) => e.type === 'background' && e.id === toolId) || {}).at;
  eq([at(shown, 'tb1'), at(shown, 'tb2')], [T0 + 13000, T0 + 16000], 'at the time of the record of its end');

  {
    /* A background subagent whose end the program took up while a turn ran, its notice kept only as a queued command,
       and one whose notice is kept both ways. */
    const ASID = '9b8a7f6e-5d4c-4b3a-8f2e-1d0c9b8a7f6e';
    const af = path.join(dir, `${ASID}.jsonl`);
    const arec = (o) => JSON.stringify({ isSidechain: false, cwd: '/w', sessionId: ASID, timestamp: new Date(t0 += 1000).toISOString(), ...o });
    const agentCall = (uuid, tool, title) => arec({ type: 'assistant', uuid, message: { id: `msg_${uuid}`, role: 'assistant', model: 'claude-fake-1',
      content: [{ type: 'tool_use', id: tool, name: 'Agent', input: { description: title, prompt: 'look', run_in_background: true } }], usage: U, stop_reason: 'tool_use' } });
    const launched = (uuid, tool, agent) => arec({ type: 'user', uuid, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tool, content: 'Async agent launched successfully.', is_error: false }] },
      toolUseResult: { isAsync: true, status: 'async_launched', agentId: agent } });
    const agentEnd = (agent, tool, title, report) => `<task-notification>\n<task-id>${agent}</task-id>\n<tool-use-id>${tool}</tool-use-id>\n<status>completed</status>\n<summary>Agent "${title}" finished</summary>\n<result>${report}</result>\n</task-notification>`;
    const both = agentEnd('a2', 'ag2', 'Second look', 'Also fine.');
    fs.writeFileSync(af, [
      arec({ type: 'user', uuid: id(61), message: { role: 'user', content: [{ type: 'text', text: 'Look into it' }] } }),
      agentCall(id(62), 'ag1', 'First look'), launched(id(63), 'ag1', 'a1'),
      agentCall(id(64), 'ag2', 'Second look'), launched(id(65), 'ag2', 'a2'),
      arec({ type: 'assistant', uuid: id(66), message: { id: 'msg_66', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'Working.' }], usage: U, stop_reason: 'end_turn' } }),
      arec({ type: 'user', uuid: id(67), message: { role: 'user', content: [{ type: 'text', text: 'Any news?' }] } }),
      arec({ type: 'attachment', uuid: id(68), attachment: { type: 'queued_command', commandMode: 'task-notification', prompt: agentEnd('a1', 'ag1', 'First look', 'All fine.') } }),
      arec({ type: 'attachment', uuid: id(69), attachment: { type: 'queued_command', commandMode: 'task-notification', prompt: both, source_uuid: id(70) } }),
      arec({ type: 'user', uuid: id(70), origin: { kind: 'task-notification' }, message: { role: 'user', content: both } }),
      arec({ type: 'assistant', uuid: id(71), message: { id: 'msg_71', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'Both are done.' }], usage: U, stop_reason: 'end_turn' } }),
    ].join('\n') + '\n');
    const subs = (await H.historyOf(af)).filter((e) => e.type === 'subagent' && !e.event && e.status !== 'running').map((e) => [e.childId, e.status, e.summary || '']);
    eq(subs, [['ag1', 'done', 'All fine.'], ['ag2', 'done', 'Also fine.']],
      'replay: a background subagent whose notice was kept only as a queued command ends done with its report, not stopped at the end of the replay; one whose notice is kept both ways ends once');
  }
  {
    /* The same command's end, live and replayed, is the same event. */
    const m = mapper();
    m.startTurn('t1');
    const live = ends(feedAll(m, [
      call('tb1', 'Bash', { command: 'make', description: 'Build', run_in_background: true }),
      sys('task_started', { task_id: 'b1', tool_use_id: 'tb1', description: 'Build', is_backgrounded: true, task_type: 'local_bash' }),
      answer('tb1', 'Command running in background with ID: b1.', { backgroundTaskId: 'b1', backgroundOutputPath: '/nowhere/b1.output' }),
      result(),
      sys('task_notification', { task_id: 'b1', tool_use_id: 'tb1', status: 'completed', output_file: '/nowhere/b1.output', summary: 'Background command "Build" completed (exit code 0)' }),
    ]));
    eq(live, ends(shown).slice(0, 1), 'a command\'s end replayed is the event it was live');
  }
  {
    /* The page: the rows stay done; nothing of these ends runs. */
    const page = VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...shown], null, () => T0 + 60000);
    eq([VM.head(page).background, page.items.filter((it) => it.kind === 'tool' && ['tb1', 'tb2', 'tm3', 'tb4'].includes(it.toolId)).map((it) => it.state)],
      [[], ['done', 'done', 'done', 'done']], 'on the page the replayed ends leave the rows of their calls done and nothing running in the background');
  }

  /* ---------- a model's window and its [1m] version's ---------- */
  const fakeDir = tmp('bg-outcome-fake');
  const fake = path.join(fakeDir, 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${windowsProgram.toString()})();\n`);
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const config = tmp('bg-outcome-config');
  const storageDir = tmp('bg-outcome-storage');
  const cwd = tmp('bg-outcome-cwd');
  /* Two conversations of one turn each, as a terminal ran them: the model each runs on is kept for it. */
  const LONG_SID = '7f6e5d4c-3b2a-4f1e-8d0c-9b8a7f6e5d4c';
  const PLAIN_SID = '8a7f6e5d-4c3b-4a2f-9e1d-0c9b8a7f6e5d';
  let w0 = Date.parse('2026-12-02T10:00:00.000Z');
  const use = { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 150000, cache_creation_input_tokens: 100 };
  const transcript = (sid, n) => {
    const f = path.join(config, 'projects', 'p', `${sid}.jsonl`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const line = (o) => JSON.stringify({ isSidechain: false, cwd, sessionId: sid, timestamp: new Date(w0 += 1000).toISOString(), ...o });
    fs.writeFileSync(f, [line({ type: 'user', uuid: id(n), message: { role: 'user', content: [{ type: 'text', text: 'One' }] } }),
      line({ type: 'assistant', uuid: id(n + 1), requestedModel: 'global.anthropic.claude-fake-9', message: { id: `msg_${n}`, role: 'assistant', model: 'claude-fake-9', content: [{ type: 'text', text: 'First.' }], usage: use, stop_reason: 'end_turn' } }),
    ].join('\n') + '\n');
    return f;
  };
  const txOf = { [LONG_SID]: transcript(LONG_SID, 41), [PLAIN_SID]: transcript(PLAIN_SID, 51) };
  const kept = () => { try { return JSON.parse(fs.readFileSync(path.join(storageDir, 'claude-windows.json'), 'utf8')); } catch (_) { return null; } };
  /* The share of the window the newest reply's line shows, or its count of tokens when the window is not known. */
  const shareOf = (evs) => {
    const tails = VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => Date.parse('2026-12-02T12:00:00.000Z')).items.filter((it) => it.kind === 'figures').map((it) => it.text);
    const m = /ctx ([^ ]+)/.exec(tails[tails.length - 1] || '');
    return m ? m[1] : '';
  };
  const engineOn = (settingsModel, windowSize, sid) => {
    fs.writeFileSync(path.join(config, 'settings.json'), JSON.stringify(settingsModel ? { model: settingsModel } : {}));
    return createEngine({ env: { ...process.env, CLAUDE_CONFIG_DIR: config }, storageDir, log: () => {},
      channels: () => [{ name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_TRANSCRIPT: txOf[sid], FAKE_WINDOW: String(windowSize) } }] });
  };
  {
    /* A turn on the [1m] version: its million is kept under the marked name only. */
    const engine = engineOn('global.anthropic.claude-fake-9[1m]', 1000000, LONG_SID);
    try {
      const c = await engine.session(LONG_SID, { cwd });
      await withTimeout(c.send('Two'), 20000, 'a turn on the [1m] model');
      eq(kept(), { 'claude-fake-9[1m]': 1000000 }, 'a turn on the [1m] version keeps its window under the name with the mark, and the program\'s get_usage, which names the model without the mark, under it too');
    } finally {
      await engine.dispose();
    }
  }
  {
    /* The plain model, before any turn of its own ran here: its replies have no window yet, not the [1m] version's. */
    const engine = engineOn('', 200000, PLAIN_SID);
    try {
      const c = await engine.session(PLAIN_SID, { cwd });
      const before = await c.history();
      eq([shareOf(before), kept()], ['150.1k', { 'claude-fake-9[1m]': 1000000 }],
        'replayed with the plain model, the newest reply shows its count of tokens: the window the [1m] version had is not taken for the plain model\'s');
      await withTimeout(c.send('Three'), 20000, 'a turn on the plain model');
      eq(kept(), { 'claude-fake-9[1m]': 1000000, 'claude-fake-9': 200000 }, 'a turn on the plain model keeps its own window beside the [1m] version\'s');
      eq(shareOf(await c.history()), '75%', 'and the replay then gives its replies their share of the plain model\'s window');
    } finally {
      await engine.dispose();
    }
  }
  void wait;
};
