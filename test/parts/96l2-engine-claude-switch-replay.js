// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A model switched between turns from the chat page (a set_model request), replayed from the transcript
 * (src/engines/claude/history.js): the program keeps each switch as a /model record it marks noCommandRan, then the
 * output "Set model to ...". The replay gives that output as the running conversation gives it (mapper.js): a line
 * between turns that names the command and its arguments, which the page draws as the line across the log naming
 * the model (view-model.js `switchedTo`), and the turn before it ends at its own last record, so that its reply shows
 * how long it took. The records are shaped like those of Claude Code 2.1.347, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const S = '5d0e2c41-7b9a-4f36-8e15-c2a9d4b7e630';
  const T0 = Date.parse('2026-12-03T10:00:00.000Z');
  const iso = (ms) => new Date(T0 + ms).toISOString();
  let clock = T0;
  let seq = 0;
  const mapper = () => M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '' });
  const feedAll = (m, msgs) => msgs.flatMap((x) => { const t = Date.parse(x.written_at || x.timestamp || ''); if (t > 0) clock = t; return m.feed(x); });
  const page = (evs) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => clock).items;
  const CAVEAT = '<local-command-caveat>The command below was run directly in Claude Code, not sent to you as a request, and its output goes straight to the user. It\'s recorded here as context for later messages.</local-command-caveat>';
  const MODEL = (args) => `<command-name>/model</command-name>\n            <command-message>model</command-message>\n            <command-args>${args}</command-args>`;
  const SAID_SONNET = '<local-command-stdout>Set model to `sonnet (claude-sonnet-5-5)`</local-command-stdout>';
  const SAID_DEFAULT = '<local-command-stdout>Set model to `claude-opus-5-5`</local-command-stdout>';

  /* A transcript of records `list`, each { ms, ...record }, chained by parentUuid as the program writes them. */
  const transcript = (name, list) => {
    const proj = path.join(tmp(name), 'projects', '-work-here');
    fs.mkdirSync(proj, { recursive: true });
    let parent = null;
    const lines = list.map(({ ms, ...o }, i) => {
      const uuid = o.uuid || `${name}-${i + 1}`;
      const rec = { parentUuid: parent, isSidechain: false, sessionId: S, cwd: '/work/here', ...o, uuid, timestamp: iso(ms) };
      parent = uuid;
      return JSON.stringify(rec);
    });
    const file = path.join(proj, `${S}.jsonl`);
    fs.writeFileSync(file, lines.join('\n') + '\n');
    return file;
  };
  const typed = (ms, text, o = {}) => ({ ms, type: 'user', rowSource: 'local', message: { role: 'user', content: [{ type: 'text', text }] }, ...o });
  const local = (ms, content, o = {}) => ({ ms, type: 'user', rowSource: 'local', message: { role: 'user', content }, ...o });
  const reply = (ms, id, text, stop = 'end_turn', content = null) => ({ ms, type: 'assistant', message: { id, model: 'claude-opus-5-5', role: 'assistant', type: 'message',
    content: content || [{ type: 'text', text }], stop_reason: stop, usage: { input_tokens: 3, output_tokens: 5, cache_read_input_tokens: 100, cache_creation_input_tokens: 0 } } });
  /* The three records the program writes for one switch made by a set_model request, all at the time of the switch. */
  const switched = (ms, args, said, uuid) => [
    local(ms, CAVEAT, { isMeta: true, rowSource: 'harness' }),
    local(ms, MODEL(args), { noCommandRan: true }),
    local(ms, said, { uuid }),
  ];
  const lines = (evs) => evs.filter((e) => e.type === 'other' && e.kind === 'localCommand').map((e) => ({ id: e.id, title: e.title, detail: e.detail || null, status: e.status }));
  const shape = (evs) => evs.filter((e) => ['turnStart', 'userMessage', 'text', 'turnEnd', 'other'].includes(e.type)).map((e) => (e.type === 'other' ? `line ${e.title}` : e.type));
  const WANT_LINES = [
    { id: 'local:7c1d9e0a-2b3f-4a5c-8d6e-0f1a2b3c4d5e', title: 'Set model to sonnet (claude-sonnet-5-5)', detail: { command: 'model', args: 'sonnet' }, status: 'done' },
    { id: 'local:8d2e0f1b-3c4a-4b6d-9e7f-1a2b3c4d5e6f', title: 'Set model to claude-opus-5-5', detail: { command: 'model', args: 'default' }, status: 'done' },
  ];

  /* Switched twice once a turn was over, then a message: as the program writes it, the switches are kept when the
     next message is sent, at the times they were made. */
  const file = transcript('switch-replay', [
    typed(0, 'Reply with ONE.'),
    reply(2200, 'msg-one', 'ONE'),
    ...switched(27000, 'sonnet', SAID_SONNET, '7c1d9e0a-2b3f-4a5c-8d6e-0f1a2b3c4d5e'),
    ...switched(32000, 'default', SAID_DEFAULT, '8d2e0f1b-3c4a-4b6d-9e7f-1a2b3c4d5e6f'),
    typed(34000, 'Reply with TWO.'),
    reply(36000, 'msg-two', 'TWO'),
  ]);
  const h = await H.historyOf(file);
  eq(lines(h), WANT_LINES, 'each switch replays as its command\'s line, with the command and the arguments its /model record names');
  eq(shape(h), ['turnStart', 'userMessage', 'text', 'turnEnd', 'line Set model to sonnet (claude-sonnet-5-5)', 'line Set model to claude-opus-5-5',
    'turnStart', 'userMessage', 'text', 'turnEnd'], 'the lines come between the turns, in none of them');
  const ends = h.filter((e) => e.type === 'turnEnd').map((e) => e.at - T0);
  eq(ends, [2200, 36000], 'the turn before the switches ends at its own reply, not at the switches');
  eq(h.filter((e) => e.type === 'userMessage').map((e) => e.text), ['Reply with ONE.', 'Reply with TWO.'], 'and no switch shows as a message');

  /* The same conversation as it ran: the program replays each switch's output with local_command_run. */
  const m = mapper();
  m.startTurn('t1');
  const live = feedAll(m, [
    { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Reply with ONE.' }] }, parent_tool_use_id: null, session_id: S, uuid: 'switch-replay-1', timestamp: iso(0), isReplay: true },
    { type: 'assistant', message: { model: 'claude-opus-5-5', id: 'msg-one', role: 'assistant', content: [{ type: 'text', text: 'ONE' }] }, parent_tool_use_id: null, session_id: S, timestamp: iso(2200) },
    { type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: S, written_at: iso(2300) },
    { type: 'user', message: { role: 'user', content: SAID_SONNET }, parent_tool_use_id: null, session_id: S, uuid: '7c1d9e0a-2b3f-4a5c-8d6e-0f1a2b3c4d5e', timestamp: iso(27000), isReplay: true,
      local_command_run: { command: 'model', args: 'sonnet' } },
    { type: 'user', message: { role: 'user', content: SAID_DEFAULT }, parent_tool_use_id: null, session_id: S, uuid: '8d2e0f1b-3c4a-4b6d-9e7f-1a2b3c4d5e6f', timestamp: iso(32000), isReplay: true,
      local_command_run: { command: 'model', args: 'default' } },
  ]);
  eq(lines(h), lines(live), 'the replayed lines are the ones the running conversation gave');

  /* The page draws them as it drew them while the conversation ran. */
  const switches = (items) => items.filter((it) => it.kind === 'other' && it.otherKind === 'localCommand').map((it) => [it.turn, it.switchedTo || '']);
  const items = page(h);
  eq(switches(items), [[null, 'sonnet'], [null, 'default']], 'the page has each line in no turn, naming the model switched to');
  eq(switches(items), switches(page([{ type: 'turnStart', turnId: 't1', at: T0 }, ...live])), 'as the page had them while the conversation ran');
  eq(items.filter((it) => it.kind === 'figures').map((it) => it.durationMs), [2200, 2000], 'and each reply shows how long its own turn took');

  /* A switch kept while a turn was still at work stays in that turn, as it came. */
  {
    const f = transcript('switch-working', [
      typed(0, 'List the files.'),
      reply(1000, 'msg-a', '', 'tool_use', [{ type: 'tool_use', id: 'toolu_list1', name: 'Bash', input: { command: 'ls' } }]),
      ...switched(1500, 'sonnet', SAID_SONNET, '9e3f1a2c-4d5b-4c7e-8f9a-2b3c4d5e6f70'),
      local(2000, [{ type: 'tool_result', tool_use_id: 'toolu_list1', content: 'a.txt', is_error: false }]),
      reply(3000, 'msg-b', 'One file.'),
    ]);
    const w = await H.historyOf(f);
    eq(shape(w), ['turnStart', 'userMessage', 'line Set model to sonnet (claude-sonnet-5-5)', 'text', 'turnEnd'], 'a switch made while a turn was at work is a line in that turn');
    eq(w.filter((e) => e.type === 'turnEnd').map((e) => e.at - T0), [3000], 'which ends at its own last reply');
  }

  /* /model typed in a message stays in its turn, its output the command's result, which the page draws as the line
     across the log naming the model, as Claude Code's panel draws a typed command's result; a /model record the program
     ran itself names only the output that follows it. */
  {
    const f = transcript('switch-typed', [
      typed(0, 'Reply with ONE.'),
      reply(1000, 'msg-c', 'ONE'),
      local(5000, MODEL('sonnet')),
      local(5000, SAID_SONNET),
      local(9000, MODEL('default'), { noCommandRan: true }),
      typed(10000, 'Reply with TWO.'),
      reply(11000, 'msg-d', 'TWO'),
      local(12000, '<local-command-stdout>Total cost: $0.01</local-command-stdout>'),
    ]);
    const t = await H.historyOf(f);
    eq(shape(t), ['turnStart', 'userMessage', 'text', 'turnEnd', 'turnStart', 'userMessage', 'line Set model to sonnet (claude-sonnet-5-5)', 'turnEnd',
      'turnStart', 'userMessage', 'text', 'line Total cost: $0.01', 'turnEnd'], 'a typed /model begins a turn with its line in it');
    eq(lines(t).map((l) => l.detail), [null, null], 'and neither that line nor a later command\'s output takes the arguments of a /model record before them');
    eq(switches(page(t)).map(([, to]) => to), ['sonnet', ''], 'so the page draws the typed /model\'s as the model it set, the later output as no switch');
  }
};
