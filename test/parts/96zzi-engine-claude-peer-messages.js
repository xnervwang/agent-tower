// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words of other speakers that the Claude engine gives as userMessages nobody typed (src/engines/claude/mapper.js
 * while the conversation runs, history.js replayed): another conversation's message, a claude --bg session's among
 * them, that comes while a turn runs or begins a turn of its own; what a subagent tells the conversation while it runs;
 * and a subagent's report. Each is given once, where the model read it, with who sent it and when it came, the same
 * while the conversation runs and once it is replayed. Messages and records are shaped like those of Claude Code
 * 2.1.346, with made-up ids, names and paths.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const S = '5e5e5e5e-0000-4000-8000-000000000001';
  const BG = '6f6f6f6f-1111-4222-8333-000000000002';
  const T0 = Date.parse('2026-12-02T09:00:00.000Z');
  const iso = (ms) => new Date(T0 + ms).toISOString();
  let clock = T0;
  let seq = 0;

  /* A Claude Code folder whose sessions/ record names the process that sends the peer messages: a claude --bg session. */
  const claude = tmp('peer-claude-folder');
  fs.mkdirSync(path.join(claude, 'sessions'));
  fs.writeFileSync(path.join(claude, 'sessions', '5151.json'), JSON.stringify({ pid: 5151, sessionId: BG, procStart: '9001', kind: 'bg', jobId: '6f6f6f6f', name: 'nightly-check' }));
  const SOCK = '/tmp/fake-run/cc-socks/5151.sock';
  const HEAD = 'Another Claude session sent a message:\n';
  const envelope = (body) => `<cross-session-message from="uds:${SOCK}" from-name="nightly-check" from-mode="prompting">\n${body}\n</cross-session-message>`;
  const peerOrigin = (body) => ({ kind: 'peer', from: `uds:${SOCK}`, verifiedPeerPid: 5151, verifiedPeerProcStart: '9001', msg_id: `m-${body}`, name: 'nightly-check', fromMode: 'prompting', body, verifiedLocal: true });
  const agentEnvelope = (id, body) => `<agent-message from="${id}">\n${body}\n</agent-message>`;
  const agentOrigin = (id, body) => ({ kind: 'peer', from: id, senderTaskId: id, name: 'general-purpose', body });

  /* What a message's envelope holds, for the lines below. */
  const bodyOf = (text) => { const m = /<(?:cross-session|agent)-message[^>]*>\n?([\s\S]*?)\n?<\/(?:cross-session|agent)-message>/.exec(text); return m ? m[1] : text; };
  /* The turns, results, text and messages of a list of events, as lines. */
  const shape = (evs) => evs.filter((e) => ['turnStart', 'turnEnd', 'userMessage', 'toolResult', 'text'].includes(e.type)).map((e) => {
    if (e.type === 'turnStart') return `start${e.unsolicited ? ` by ${e.origin || '?'}` : ''}`;
    if (e.type === 'turnEnd') return 'end';
    if (e.type === 'toolResult') return `result ${e.id}`;
    if (e.type === 'text') return `text ${e.delta.trim()}`;
    if (!e.synthetic) return `user: ${e.text}`;
    return `${e.origin}${e.from ? ` from ${e.from}` : ''}${e.agentId ? ` agent ${e.agentId}` : ''}${e.fromSession ? ` session ${e.fromSession}` : ''} at ${e.at - T0}: ${bodyOf(e.text)}`;
  });
  const messages = (evs) => evs.filter((e) => e.type === 'userMessage' && e.synthetic);

  {
    eq([M.syntheticOrigin({ type: 'user', origin: agentOrigin('afake0001', 'hi') }),
      M.syntheticOrigin({ type: 'user', origin: { ...agentOrigin('afake0001', 'hi'), handback: true } }),
      M.syntheticOrigin({ type: 'user', origin: peerOrigin('hi') }),
      M.syntheticOrigin({ type: 'user', origin: { kind: 'human' } })],
    ['subagent-message', 'subagent-report', 'peer', ''],
    'a peer message from a task of the conversation that is not a hand-back is a subagent\'s message; one that is, its report; another conversation\'s is a peer message');
    const att = { type: 'attachment', uuid: 'att-x', parentUuid: 'r-x', timestamp: iso(5000),
      attachment: { type: 'queued_command', prompt: envelope('X'), source_uuid: 'q-x', delivery_id: 'd-x', commandMode: 'prompt', origin: peerOrigin('X'), timestamp: iso(2000), isMeta: true } };
    eq([M.queuedUserOf(att), M.queuedUserOf({ ...att, attachment: { ...att.attachment, source_uuid: undefined } }).uuid, M.queuedUserOf({ type: 'user', uuid: 'u' }),
      M.queuedUserOf({ type: 'attachment', attachment: { type: 'output_style' } })],
    [{ type: 'user', uuid: 'q-x', timestamp: iso(2000), isSidechain: false, isMeta: true, origin: peerOrigin('X'), message: { role: 'user', content: envelope('X') }, queued: true },
      'att-x', null, null],
    'a queued_command attachment is the user record of its message: the message\'s own uuid, the time it came, its prompt and origin; nothing else is one');
  }

  /* ---------- while the conversation runs ---------- */
  const mapper = () => M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => claude });
  const feedAll = (m, msgs) => msgs.flatMap((x) => { const t = Date.parse(x.written_at || x.timestamp || ''); if (t > 0) clock = t; return m.feed(x); });
  const sys = (ms, subtype, f = {}) => ({ type: 'system', subtype, session_id: S, written_at: iso(ms), ...f });
  const started = (ms, uuid) => ({ type: 'command_lifecycle', command_uuid: uuid, state: 'started', session_id: S, written_at: iso(ms) });
  const say = (ms, id, text) => ({ type: 'assistant', message: { model: 'claude-x', id, role: 'assistant', content: [{ type: 'text', text }], stop_reason: 'end_turn' }, parent_tool_use_id: null, session_id: S, timestamp: iso(ms) });
  const call = (ms, id, name, input) => ({ type: 'assistant', message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }], stop_reason: 'tool_use' },
    parent_tool_use_id: null, session_id: S, timestamp: iso(ms) });
  const answer = (ms, id, text, meta) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text, is_error: false }] },
    parent_tool_use_id: null, session_id: S, timestamp: iso(ms), ...(meta ? { tool_use_result: meta } : {}) });
  const result = (ms) => ({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: S, written_at: iso(ms) });
  const replayed = (ms, uuid, content, origin) => ({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null, session_id: S, uuid, timestamp: iso(ms),
    isReplay: true, isSynthetic: true, origin });

  const live = mapper();
  live.startTurn('turn-u-1');
  const ran = feedAll(live, [
    call(1000, 'tu_b1', 'Bash', { command: 'python3 -c "import time; time.sleep(40)"' }),
    answer(41000, 'tu_b1', '(Bash completed with no output)'),
    /* Taken up after the result it came during, replayed with the time it came, twice over. */
    replayed(12000, 'q-peer-1', envelope('PEER-MID'), peerOrigin('PEER-MID')),
    replayed(12000, 'q-peer-1', envelope('PEER-MID'), peerOrigin('PEER-MID')),
    started(41010, 'q-peer-1'),
    call(42000, 'tu_ag1', 'Agent', { description: 'Check the build', prompt: 'Check it, and tell me as you go.' }),
    sys(42100, 'task_started', { task_id: 'afake0001', tool_use_id: 'tu_ag1', description: 'Check the build', task_type: 'local_agent', is_backgrounded: false }),
    answer(60000, 'tu_ag1', 'SUB-DONE', { agentId: 'afake0001', status: 'completed' }),
    replayed(50000, 'q-sub-1', agentEnvelope('afake0001', 'SUB-MID'), agentOrigin('afake0001', 'SUB-MID')),
    say(61000, 'mt1', 'All done.'),
    result(61100),
  ]);
  /* A turn the program begins for another conversation's message, and one for a background subagent's. */
  const idle = feedAll(live, [
    started(100000, 'q-peer-2'), sys(100010, 'init', {}), sys(100020, 'status', { status: 'requesting' }),
    replayed(100000, 'q-peer-2', `${HEAD}${envelope('PEER-IDLE')}`, peerOrigin('PEER-IDLE')),
    say(102000, 'mt2', 'Noted.'), result(102100),
  ]);
  /* The user's next turn starts a subagent in the background, which tells the conversation something once it is idle. */
  live.startTurn('turn-u-2');
  const later = feedAll(live, [
    call(110000, 'tu_ag2', 'Agent', { description: 'Background check', prompt: 'Check it in the background.', run_in_background: true }),
    sys(110100, 'task_started', { task_id: 'afake0002', tool_use_id: 'tu_ag2', description: 'Background check', task_type: 'local_agent', is_backgrounded: true }),
    answer(110200, 'tu_ag2', 'Async agent launched successfully.', { isAsync: true, status: 'async_launched', agentId: 'afake0002' }),
    say(111000, 'mt3', 'STARTED'), result(111100),
    started(150000, 'q-sub-2'), sys(150010, 'init', {}), sys(150020, 'status', { status: 'requesting' }),
    replayed(150000, 'q-sub-2', `${HEAD}${agentEnvelope('afake0002', 'SUB-BG')}`, agentOrigin('afake0002', 'SUB-BG')),
    say(152000, 'mt4', 'It said hello.'), result(152100),
    /* A report that names the call it answers, from a subagent the mapper never saw start. */
    started(160000, 'q-rep-1'), sys(160010, 'init', {}),
    replayed(160000, 'q-rep-1', `${HEAD}${agentEnvelope('afake0003', '[Subagent hand-back] REPORT')}`,
      { ...agentOrigin('afake0003', '[Subagent hand-back] REPORT'), handback: true, handbackReportText: 'REPORT', handbackToolUseId: 'tu_ag3' }),
    say(162000, 'mt5', 'Got the report.'), result(162100),
    /* A report whose subagent's call is known: it names the subagent's own SubagentHandback call, not the one that started it. */
    started(170000, 'q-rep-2'), sys(170010, 'init', {}),
    replayed(170000, 'q-rep-2', `${HEAD}${agentEnvelope('afake0002', '[Subagent hand-back] REPORT-2')}`,
      { ...agentOrigin('afake0002', '[Subagent hand-back] REPORT-2'), handback: true, handbackReportText: 'REPORT-2', handbackToolUseId: 'tu_hb2' }),
    say(172000, 'mt6', 'Got the second.'), result(172100),
  ]);
  /* The line of the end of the subagent the turn waited for, which finished (mapper.js agentEndNotice()). */
  const ENDED = 'task-notification at 60000: <task-notification>\n<task-id>afake0001</task-id>\n<tool-use-id>tu_ag1</tool-use-id>\n<status>completed</status>\n<summary>Agent "Check the build" finished</summary>\n</task-notification>';
  eq(shape(ran), ['result tu_b1', `peer from nightly-check session ${BG} at 12000: PEER-MID`, 'result tu_ag1', ENDED,
    'subagent-message from Check the build agent tu_ag1 at 50000: SUB-MID', 'text All done.', 'end'],
  'messages taken up while a turn runs go into it where the model read them, after the results they came with, at the time they came, each once');
  eq(messages(ran)[0], { type: 'userMessage', text: envelope('PEER-MID'), at: T0 + 12000, synthetic: true, origin: 'peer', messageId: 'q-peer-1', from: 'nightly-check', fromSession: BG },
    'another conversation\'s message is its whole text with its envelope, who sent it, the claude --bg session it came from and its own id');
  eq(shape([...idle, ...later]), ['start by peer', `peer from nightly-check session ${BG} at 100000: PEER-IDLE`, 'text Noted.', 'end',
    'result tu_ag2', 'text STARTED', 'end',
    'start by subagent-message', 'subagent-message from Background check agent tu_ag2 at 150000: SUB-BG', 'text It said hello.', 'end',
    'start by subagent-report', 'subagent-report from general-purpose agent tu_ag3 at 160000: REPORT', 'text Got the report.', 'end',
    'start by subagent-report', 'subagent-report from Background check agent tu_ag2 at 170000: REPORT-2', 'text Got the second.', 'end'],
  'one that comes while no turn runs begins a turn of its own, named by what it is; a subagent\'s message and report name the call that started the subagent');

  /* ---------- the same conversation, replayed from its transcript ---------- */
  const project = path.join(claude, 'projects', '-fake-project');
  fs.mkdirSync(path.join(project, S, 'subagents'), { recursive: true });
  for (const [id, call0, title] of [['afake0001', 'tu_ag1', 'Check the build'], ['afake0002', 'tu_ag2', 'Background check']]) {
    fs.writeFileSync(path.join(project, S, 'subagents', `agent-${id}.meta.json`), JSON.stringify({ agentType: 'general-purpose', description: title, toolUseId: call0 }));
    fs.writeFileSync(path.join(project, S, 'subagents', `agent-${id}.jsonl`), '');
  }
  let parent = null;
  const rec = (ms, uuid, o) => { const r = { parentUuid: parent, isSidechain: false, sessionId: S, timestamp: iso(ms), uuid, ...o }; parent = uuid; return JSON.stringify(r); };
  const typed = (ms, uuid, text) => rec(ms, uuid, { type: 'user', message: { role: 'user', content: text }, origin: { kind: 'human' } });
  const reply = (ms, uuid, id, blocks, stop) => rec(ms, uuid, { type: 'assistant', message: { id, model: 'claude-x', role: 'assistant', content: blocks, stop_reason: stop } });
  const results = (ms, uuid, id, text, meta) => rec(ms, uuid, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text }] }, ...(meta ? { toolUseResult: meta } : {}) });
  const queued = (ms, uuid, source, prompt, origin, came) => rec(ms, uuid, { type: 'attachment',
    attachment: { type: 'queued_command', prompt, source_uuid: source, delivery_id: `d-${uuid}`, commandMode: 'prompt', origin, timestamp: iso(came), isMeta: true },
    rendered: [{ content: `<system-reminder>\nAnother Claude session sent a message while you were working:\n${prompt}\n</system-reminder>` }], renderedRole: 'system' });
  const spoken = (ms, uuid, content, origin) => rec(ms, uuid, { type: 'user', message: { role: 'user', content }, isMeta: true, origin, promptSource: 'system', turnOrigin: 'peer' });
  const file = path.join(project, `${S}.jsonl`);
  fs.writeFileSync(file, [
    typed(0, 'u-1', 'Run the long check.'),
    reply(1000, 'a-1', 'mt0', [{ type: 'tool_use', id: 'tu_b1', name: 'Bash', input: { command: 'python3 -c "import time; time.sleep(40)"' } }], 'tool_use'),
    results(41000, 'r-1', 'tu_b1', '(Bash completed with no output)'),
    queued(41000, 'att-1', 'q-peer-1', envelope('PEER-MID'), peerOrigin('PEER-MID'), 12000),
    queued(41000, 'att-1b', 'q-peer-1', envelope('PEER-MID'), peerOrigin('PEER-MID'), 12000),
    reply(42000, 'a-2', 'mt0b', [{ type: 'tool_use', id: 'tu_ag1', name: 'Agent', input: { description: 'Check the build', prompt: 'Check it, and tell me as you go.' } }], 'tool_use'),
    results(60000, 'r-2', 'tu_ag1', 'SUB-DONE', { agentId: 'afake0001', status: 'completed' }),
    queued(60000, 'att-2', 'q-sub-1', agentEnvelope('afake0001', 'SUB-MID'), agentOrigin('afake0001', 'SUB-MID'), 50000),
    reply(61000, 'a-3', 'mt1', [{ type: 'text', text: 'All done.' }], 'end_turn'),
    /* Kept both as the record that begins its turn and as a queued_command: given once, as the record. */
    queued(100000, 'att-3', 'q-peer-2', envelope('PEER-IDLE'), peerOrigin('PEER-IDLE'), 100000),
    spoken(100000, 'q-peer-2', `${HEAD}${envelope('PEER-IDLE')}`, peerOrigin('PEER-IDLE')),
    reply(102000, 'a-4', 'mt2', [{ type: 'text', text: 'Noted.' }], 'end_turn'),
    spoken(150000, 'q-sub-2', `${HEAD}${agentEnvelope('afake0002', 'SUB-BG')}`, agentOrigin('afake0002', 'SUB-BG')),
    reply(152000, 'a-5', 'mt4', [{ type: 'text', text: 'It said hello.' }], 'end_turn'),
    spoken(170000, 'q-rep-2', `${HEAD}${agentEnvelope('afake0002', '[Subagent hand-back] REPORT-2')}`,
      { ...agentOrigin('afake0002', '[Subagent hand-back] REPORT-2'), handback: true, handbackReportText: 'REPORT-2', handbackToolUseId: 'tu_hb2' }),
    reply(172000, 'a-6', 'mt6', [{ type: 'text', text: 'Got the second.' }], 'end_turn'),
  ].join('\n') + '\n');
  const replay = await H.historyOf(file);
  eq(shape(replay), ['start', 'user: Run the long check.', 'result tu_b1', `peer from nightly-check session ${BG} at 12000: PEER-MID`, 'result tu_ag1', ENDED,
    'subagent-message from Check the build agent tu_ag1 at 50000: SUB-MID', 'text All done.', 'end',
    'start by peer', `peer from nightly-check session ${BG} at 100000: PEER-IDLE`, 'text Noted.', 'end',
    'start by subagent-message', 'subagent-message from Background check agent tu_ag2 at 150000: SUB-BG', 'text It said hello.', 'end',
    'start by subagent-report', 'subagent-report from Background check agent tu_ag2 at 170000: REPORT-2', 'text Got the second.', 'end'],
  'replayed, a message taken up while a turn ran is in that turn where the transcript has it, at the time it came, once though kept twice, and one that began a turn begins it');
  const same = (e) => [e.origin, e.messageId, e.from, e.fromSession || '', e.agentId || '', e.at, bodyOf(e.text)];
  eq(messages(replay).map(same), messages([...ran, ...idle, ...later]).filter((e) => e.messageId !== 'q-rep-1').map(same),
    'the replay gives the messages the running conversation gave, with the same ids, senders, calls and times');

  /* Once the claude --bg session has ended, Claude Code's record of its process is gone, and the replay names no session. */
  fs.unlinkSync(path.join(claude, 'sessions', '5151.json'));
  const after = messages(await H.historyOf(file)).filter((e) => e.origin === 'peer');
  eq(after.map((e) => [e.from, 'fromSession' in e]), [['nightly-check', false], ['nightly-check', false]],
    'a sender whose process Claude Code no longer records is named without a session');
};
