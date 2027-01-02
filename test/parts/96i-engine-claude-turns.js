// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The turns a Claude Code conversation's program begins on its own (src/engines/claude/mapper.js as it runs,
 * history.js replayed): what began each, the message that says so, when the turn began, and what the chat page draws
 * of them (chat/src/ui/view-model.js). The messages are shaped like those of Claude Code 2.1.346, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const S = 'f1e2d3c4-b5a6-4978-8877-665544332211';
  const T0 = Date.parse('2026-12-01T10:00:00.000Z');
  const iso = (ms) => new Date(T0 + ms).toISOString();
  let clock = T0;
  let seq = 0;
  const mapper = (opts = {}) => M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '', ...opts });
  /* Each message moves the clock to its time, as the program's messages come in order. */
  const feedAll = (m, msgs) => msgs.flatMap((x) => { const t = Date.parse(x.written_at || x.timestamp || ''); if (t > 0) clock = t; return m.feed(x); });

  const sys = (ms, subtype, f = {}) => ({ type: 'system', subtype, session_id: S, written_at: iso(ms), ...f });
  const started = (ms, f = {}) => ({ type: 'command_lifecycle', command_uuid: `c-${ms}`, state: 'started', session_id: S, written_at: iso(ms), ...f });
  const say = (ms, id, text) => ({ type: 'assistant', message: { model: 'claude-x', id, role: 'assistant', content: [{ type: 'text', text }] }, parent_tool_use_id: null, session_id: S, timestamp: iso(ms) });
  const call = (ms, id, name, input) => ({ type: 'assistant', message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] },
    parent_tool_use_id: null, session_id: S, timestamp: iso(ms) });
  const answer = (ms, id, text, meta) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text, is_error: false }] },
    parent_tool_use_id: null, session_id: S, timestamp: iso(ms), ...(meta ? { tool_use_result: meta } : {}) });
  const result = (ms, f = {}) => ({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: S, written_at: iso(ms), ...f });
  const replayed = (ms, uuid, content, origin) => ({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null, session_id: S, uuid, timestamp: iso(ms),
    isReplay: true, isSynthetic: true, origin });
  const callStart = (ms, id) => ({ type: 'stream_event', event: { type: 'message_start', message: { model: 'claude-x', id, usage: {} } }, parent_tool_use_id: null, session_id: S, api_message_id: id, written_at: iso(ms) });

  /* The turns and messages of a list of events, as lines: a turn's start with what began it and when, each message
     nobody typed with what it is, and a turn's end. */
  const shape = (evs) => evs.filter((e) => ['turnStart', 'userMessage', 'turnEnd'].includes(e.type)).map((e) => {
    if (e.type === 'turnStart') return `start${e.unsolicited ? ` by ${e.origin || '?'}` : ''} at ${e.at - T0}`;
    if (e.type === 'turnEnd') return `end at ${e.at - T0}`;
    if (!e.synthetic) return `user: ${e.text}`;
    const summary = VM.taskNoticeOf(e.text);
    return `${e.origin}${e.from ? ` from ${e.from}` : ''}${e.wakeup ? ` by ${e.wakeup}` : ''}: ${summary ? summary.summary : e.text}`;
  });
  /* What the page draws of the events: its lines saying what began a turn or what ended, a subagent's report, a
     scheduled prompt, the messages of other conversations, and each reply's length. */
  const page = (evs) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => clock).items
    .filter((it) => it.hidden !== true && (it.kind === 'notice' || it.kind === 'figures' || it.kind === 'aside' || (it.kind === 'user' && (it.sender || it.wakeup))))
    .map((it) => (it.kind === 'figures' ? `took ${VM.fmtDuration(it.durationMs)}` : it.kind === 'aside' ? `${it.label}: ${it.text}`
      : it.kind === 'user' && it.wakeup ? `${it.fired}: ${it.text.replace(/\s+/g, ' ')}` : it.kind === 'user' ? `message from ${it.sender.title}: ${it.text}` : it.text));

  /* A background subagent that hands back its report, and a background command that ends */
  {
    const m = mapper();
    m.startTurn('t1');
    const evs = feedAll(m, [
      call(1000, 'ag1', 'Agent', { description: 'Count to three', prompt: 'Reply with three.', run_in_background: true }),
      call(1100, 'tu1', 'Bash', { command: 'sleep 20', description: 'Sleep twenty', run_in_background: true }),
      sys(1200, 'task_started', { task_id: 'a1', tool_use_id: 'ag1', description: 'Count to three', task_type: 'local_agent', is_backgrounded: true }),
      answer(1210, 'ag1', 'Async agent launched successfully.', { isAsync: true, status: 'async_launched' }),
      sys(1250, 'task_started', { task_id: 'b1', tool_use_id: 'tu1', description: 'Sleep twenty', task_type: 'local_bash', is_backgrounded: true }),
      answer(1260, 'tu1', 'Command running in background with ID: b1.', { backgroundTaskId: 'b1' }),
      say(2000, 'm1', 'STARTED'),
      result(2100),
      sys(2200, 'init', { model: 'claude-x' }),
      sys(2210, 'status', { status: 'requesting' }),
      sys(2250, 'task_notification', { task_id: 'a1', tool_use_id: 'ag1', run_id: 'r-a1', description: 'Count to three', status: 'completed',
        summary: 'This agent\'s report was delivered to you as a message from "a1". Read it there.', handback: 'send', handback_report: { text: 'three' } }),
      replayed(2150, 'u-report', 'Another Claude session sent a message:\n<agent-message from="a1">\n[Subagent hand-back] The report follows:\n  three\n</agent-message>',
        { kind: 'peer', from: 'a1', senderTaskId: 'a1', body: '[Subagent hand-back] The report follows:\n  three', handback: true, handbackReportText: 'three', name: 'general-purpose' }),
      say(4000, 'm2', 'The subagent replied three.'),
      result(4050),
      sys(4060, 'init', {}),
      result(4070, { num_turns: 0, stop_reason: null, result: '', origin: { kind: 'task-notification', runId: 'r-a1' } }),
      sys(22000, 'task_notification', { task_id: 'b1', tool_use_id: 'tu1', run_id: 'r-b1', status: 'completed', summary: 'Background command "Sleep twenty" completed (exit code 0)' }),
      sys(22080, 'init', {}),
      sys(22090, 'status', { status: 'requesting' }),
      say(24300, 'm3', 'The sleep finished.'),
      result(24500),
    ]);
    eq(shape(evs), ['end at 2100',
      'start by subagent-report at 2150', 'subagent-report from Count to three: three', 'end at 4050',
      'task-notification: Agent "Count to three" finished',
      'start by task-notification at 22080', 'task-notification: Background command "Sleep twenty" completed (exit code 0)', 'end at 24500'],
    'a subagent\'s report begins a turn of its own named by the subagent; the result of no turns after it begins none, and its notice waits for the next turn; the command\'s end begins one, from when the program said it starts');
    eq(evs.filter((e) => e.type === 'subagent' && e.status === 'done').map((e) => e.summary), ['three'],
      'the subagent ends with its report, not with the note that the report came as a message');
    const ends = evs.map((e, i) => (e.type === 'turnEnd' ? i : -1)).filter((i) => i >= 0);
    eq([page(evs.slice(ends[0] + 1, ends[1] + 1)), page(evs.slice(ends[1] + 1))],
      [['message from Count to three: three', 'took 2s'], ['took 2s']],
      'the page draws what began each turn instead of a line saying the agent began it, and the length of each reply; it draws no line for the command\'s notice or the subagent\'s, as Claude Code\'s panel draws no line for a background task\'s end while the conversation runs');
  }

  /* Another conversation's message, from a process Claude Code's sessions/ records still name */
  {
    const dir = tmp('claude-folder');
    fs.mkdirSync(path.join(dir, 'sessions'));
    const sender = '0a0b0c0d-1111-4222-8333-444455556666';
    fs.writeFileSync(path.join(dir, 'sessions', '4242.json'), JSON.stringify({ pid: 4242, sessionId: sender, procStart: '777', name: 'helper-a4' }));
    const m = mapper({ claudeDir: () => dir });
    const origin = { kind: 'peer', from: 'uds:/run/peer/4242.sock', verifiedPeerPid: 4242, verifiedPeerProcStart: '777', name: 'helper-a4', body: 'Please reply PONG.' };
    const evs = feedAll(m, [
      started(5000, { command_uuid: 'u-peer' }),
      sys(5050, 'init', {}),
      sys(5060, 'status', { status: 'requesting' }),
      replayed(5001, 'u-peer', 'Another Claude session sent a message:\n<cross-session-message from="uds:/run/peer/4242.sock" from-name="helper-a4" from-mode="prompting">\n'
        + 'Please reply PONG.\n</cross-session-message>\n\nThis came from another Claude session.', origin),
      say(7000, 'm4', 'PONG sent back.'),
      result(7100, { origin }),
    ]);
    eq(shape(evs), ['start by peer at 5000', `peer from helper-a4: ${evs.find((e) => e.type === 'userMessage').text}`, 'end at 7100'],
      'another conversation\'s message begins a turn of its own, named by its sender, from when the program said it starts on it');
    eq([evs.find((e) => e.type === 'userMessage').fromSession, evs.find((e) => e.type === 'userMessage').messageId], [sender, 'u-peer'],
      'it names the sender\'s session as Claude Code\'s record of the sending process does, and keeps its own id');
    eq([M.peerSession({ ...origin, verifiedPeerProcStart: '778' }, dir), M.peerSession({ ...origin, verifiedPeerPid: 4343 }, dir)], ['', ''],
      'a record of another start of that process, or none at all, names no session');
    eq(page(evs), ['message from helper-a4: Please reply PONG.', 'took 2s'],
      'the page draws it as a message from that conversation, in place of the line saying the agent began the turn');
    eq(VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => clock).items.find((it) => it.kind === 'user').sender,
      { sourceId: 'claude-code', sessionId: sender, title: 'helper-a4', nameOnly: true }, 'and names the sending session, so that the page can open it');
  }

  /* Scheduled prompts: a CronCreate one and a ScheduleWakeup one */
  {
    const m = mapper();
    m.startTurn('t2');
    let evs = feedAll(m, [
      call(30000, 'cr1', 'CronCreate', { cron: '2 10 1 12 *', prompt: 'Reply with the single word WOKE.\nThen stop.', recurring: false }),
      answer(30100, 'cr1', 'Scheduled one-shot task j1 (2 10 1 12 *).', { id: 'j1', recurring: false, durable: false, nextFireAt: T0 + 120000 }),
      call(30150, 'sw1', 'ScheduleWakeup', { delaySeconds: 300, prompt: 'Look at the deploy again.', reason: 'the deploy' }),
      answer(30160, 'sw1', 'Next wakeup scheduled.', { scheduledFor: T0 + 330000 }),
      say(30200, 'm5', 'SCHEDULED'),
      result(30300),
    ]);
    evs = feedAll(m, [started(120000, { wakeup_source: 'schedule_wakeup' }), sys(120070, 'init', {}), say(121800, 'm6', 'WOKE'), result(121870)]);
    eq(shape(evs), ['start by scheduled at 120000', 'scheduled by schedule_wakeup: Reply with the single word WOKE.\nThen stop.', 'end at 121870'],
      'a CronCreate prompt that fires begins a turn of its own with the whole prompt the call gave, which the program does not repeat');
    eq(page(evs), ['Scheduled task started: Reply with the single word WOKE. Then stop.', 'took 2s'], 'the page draws it as a wake-up box with the prompt, named as Claude Code names a CronCreate prompt');
    evs = feedAll(m, [started(330000, { wakeup_source: 'loop_wakeup', scheduled_for: T0 + 330000 }), say(331000, 'm7', 'Looked.'), result(331500)]);
    eq(shape(evs), ['start by scheduled at 330000', 'scheduled by loop_wakeup: Look at the deploy again.', 'end at 331500'],
      'so does a wake-up ScheduleWakeup set, with its prompt rather than its reason');
    eq(page(evs), ['Loop woke up: Look at the deploy again.', 'took 2s'], 'which the page names as Claude Code names a ScheduleWakeup prompt');
  }

  /* A background command that ends while a turn runs */
  {
    const m = mapper();
    m.startTurn('t3');
    const evs = feedAll(m, [
      call(400000, 'tu5', 'Bash', { command: 'sleep 5', description: 'Nap', run_in_background: true }),
      sys(400050, 'task_started', { task_id: 'b5', tool_use_id: 'tu5', description: 'Nap', task_type: 'local_bash', is_backgrounded: true }),
      answer(400060, 'tu5', 'Command running in background with ID: b5.', { backgroundTaskId: 'b5' }),
      call(400100, 'tu6', 'Bash', { command: 'make', description: 'Build' }),
      sys(405000, 'task_notification', { task_id: 'b5', tool_use_id: 'tu5', run_id: 'r-b5', status: 'completed', summary: 'Background command "Nap" completed (exit code 0)' }),
      answer(408000, 'tu6', 'built'),
      callStart(408100, 'm8'),
      say(409000, 'm8', 'Built, and the nap is over.'),
      sys(409050, 'task_notification', { task_id: 'b6', status: 'completed', summary: 'Background command "Late" completed (exit code 0)' }),
      result(409100),
      sys(409200, 'init', {}),
      say(410000, 'm9', 'The late one ended too.'),
      result(410100),
    ]);
    eq(shape(evs), ['task-notification: Background command "Nap" completed (exit code 0)', 'end at 409100',
      'start by task-notification at 409200', 'task-notification: Background command "Late" completed (exit code 0)', 'end at 410100'],
    'one that ends while the turn runs comes in it with the model call that takes it up; one that ends during the last call waits for the turn the program begins for it');
    const types = evs.map((e) => e.type);
    eq(types.indexOf('userMessage') > types.lastIndexOf('toolResult'), true, 'the notice comes after the result the call that took it up follows');
  }

  /* The same turns replayed from the transcript */
  {
    const dir = tmp('claude-replay');
    const proj = path.join(dir, 'projects', '-work-here');
    const R = '5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d';
    fs.mkdirSync(path.join(proj, R, 'subagents'), { recursive: true });
    fs.writeFileSync(path.join(proj, R, 'subagents', 'agent-a1.meta.json'), JSON.stringify({ agentType: 'general-purpose', description: 'Count to three', toolUseId: 'ag1', finished: true }));
    fs.writeFileSync(path.join(proj, R, 'subagents', 'agent-a1.jsonl'), '');
    let n = 0;
    const rec = (ms, o) => JSON.stringify({ sessionId: R, cwd: '/work/here', uuid: `r-${++n}`, timestamp: iso(ms), ...o });
    const asst = (ms, id, blocks, stop = 'end_turn') => rec(ms, { type: 'assistant', message: { id, model: 'claude-x', role: 'assistant', content: blocks, stop_reason: stop,
      usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 100, cache_creation_input_tokens: 0 } } });
    const user = (ms, content, o = {}) => rec(ms, { type: 'user', message: { role: 'user', content }, ...o });
    const notice = (id, summary) => `<task-notification>\n<task-id>${id}</task-id>\n<status>completed</status>\n<summary>${summary}</summary>\n</task-notification>`;
    fs.writeFileSync(path.join(proj, `${R}.jsonl`), [
      user(0, [{ type: 'text', text: 'Start both.' }], { origin: { kind: 'human' } }),
      asst(1000, 'h1', [{ type: 'tool_use', id: 'ag1', name: 'Agent', input: { description: 'Count to three', prompt: 'Reply with three.', run_in_background: true } }], 'tool_use'),
      user(1200, [{ type: 'tool_result', tool_use_id: 'ag1', content: 'Async agent launched successfully.' }]),
      asst(2000, 'h2', [{ type: 'text', text: 'STARTED' }]),
      user(2150, 'Another Claude session sent a message:\n<agent-message from="a1">\n  three\n</agent-message>', { isMeta: true,
        origin: { kind: 'peer', from: 'a1', senderTaskId: 'a1', handback: true, handbackReportText: 'three', name: 'general-purpose' } }),
      asst(4000, 'h3', [{ type: 'text', text: 'The subagent replied three.' }]),
      user(4070, notice('a1', 'Agent "Count to three" finished'), { origin: { kind: 'task-notification', runId: 'r-a1' } }),
      user(22080, notice('b1', 'Background command "Sleep twenty" completed (exit code 0)'), { origin: { kind: 'task-notification', runId: 'r-b1' }, turnOrigin: 'task_notification' }),
      asst(24300, 'h4', [{ type: 'text', text: 'The sleep finished.' }]),
      user(120000, 'Reply with the single word WOKE.', { isMeta: true, wakeupSource: 'schedule_wakeup', turnOrigin: 'scheduled' }),
      asst(121800, 'h5', [{ type: 'text', text: 'WOKE' }]),
      user(125000, notice('b9', 'Background command "Never answered" completed (exit code 0)'), { origin: { kind: 'task-notification' } }),
    ].join('\n') + '\n');
    const h = await H.historyOf(path.join(proj, `${R}.jsonl`));
    eq(shape(h), ['start at 0', 'user: Start both.', 'end at 2000',
      'start by subagent-report at 2150', 'subagent-report from Count to three: three', 'end at 4000',
      'start by task-notification at 22080', 'task-notification: Agent "Count to three" finished', 'task-notification: Background command "Sleep twenty" completed (exit code 0)', 'end at 24300',
      'start by scheduled at 120000', 'scheduled by schedule_wakeup: Reply with the single word WOKE.', 'end at 121800',
      'task-notification: Background command "Never answered" completed (exit code 0)'],
    'a replay names the report by the subagent\'s title, puts a notice the model answered with nothing in the turn after it, begins each turn at the message that began it, and leaves one never answered in no turn');
    const drawn = page(h);
    const inOrder = (want) => want.every((w, i) => drawn.indexOf(w) >= 0 && (i === 0 || drawn.indexOf(w) > drawn.indexOf(want[i - 1])));
    eq(inOrder(['message from Count to three: three', 'Agent "Count to three" finished', 'Background command "Sleep twenty" completed (exit code 0)',
      'Scheduled task started: Reply with the single word WOKE.', 'Background command "Never answered" completed (exit code 0)']), true,
    'the page draws the replay\'s lines as it draws those of the running conversation');
    eq(page(h).filter((l) => /^took/.test(l)), ['took 2s', 'took 2s', 'took 2s', 'took 2s'], 'and each reply\'s length from the message that began its turn');
  }

  /* A CronCreate call's next run, from the program's account of it (nextFireAt), is on the call's item for its row
     (display.nextRun, media/claude-call-says.js), while the conversation runs and replayed from the transcript; a call
     whose account gives no next run has none. */
  {
    const ONCE = 'Scheduled one-shot task j9 (2 10 1 12 *). Session-only (not written to disk, dies when Claude exits). It will fire once then auto-delete.';
    const EVERY = 'Scheduled recurring job j8 (Every 20 minutes). Session-only (not written to disk, dies when Claude exits). Auto-expires after 7 days. Use CronDelete to cancel sooner.';
    const nextOf = (evs) => {
      const tools = VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => clock).items.filter((it) => it.kind === 'tool' && it.name === 'CronCreate');
      return tools.map((it) => (it.display && 'nextRun' in it.display ? it.display.nextRun : null));
    };
    const m = mapper();
    m.startTurn('t9');
    const live = feedAll(m, [
      call(40000, 'cr9', 'CronCreate', { cron: '2 10 1 12 *', prompt: 'Look again.', recurring: false }),
      answer(40100, 'cr9', ONCE, { id: 'j9', humanSchedule: '2 10 1 12 *', recurring: false, durable: false, nextFireAt: T0 + 180000 }),
      call(40200, 'cr8', 'CronCreate', { cron: '*/20 * * * *', prompt: 'Look often.' }),
      answer(40300, 'cr8', EVERY, { id: 'j8', humanSchedule: 'Every 20 minutes', recurring: true, durable: false }),
      say(40400, 'm9', 'SCHEDULED'),
      result(40500),
    ]);
    eq(nextOf(live), [T0 + 180000, null], 'a one-shot task\'s next run reaches its row as the conversation runs; a call whose account gives none has none');
    const dir = tmp('claude-next-run');
    const proj = path.join(dir, 'projects', '-work-here');
    const R = '9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d';
    fs.mkdirSync(proj, { recursive: true });
    let n = 0;
    const rec = (ms, o) => JSON.stringify({ sessionId: R, cwd: '/work/here', uuid: `n-${++n}`, timestamp: iso(ms), ...o });
    const asst = (ms, id, blocks, stop = 'end_turn') => rec(ms, { type: 'assistant', message: { id, model: 'claude-x', role: 'assistant', content: blocks, stop_reason: stop,
      usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 100, cache_creation_input_tokens: 0 } } });
    const user = (ms, content, o = {}) => rec(ms, { type: 'user', message: { role: 'user', content }, ...o });
    fs.writeFileSync(path.join(proj, `${R}.jsonl`), [
      user(0, [{ type: 'text', text: 'Remind me twice.' }], { origin: { kind: 'human' } }),
      asst(1000, 'n1', [{ type: 'tool_use', id: 'cr9', name: 'CronCreate', input: { cron: '2 10 1 12 *', prompt: 'Look again.', recurring: false } }], 'tool_use'),
      user(1100, [{ type: 'tool_result', tool_use_id: 'cr9', content: ONCE }], { toolUseResult: { id: 'j9', humanSchedule: '2 10 1 12 *', recurring: false, durable: false, nextFireAt: T0 + 180000 } }),
      asst(1200, 'n2', [{ type: 'tool_use', id: 'cr8', name: 'CronCreate', input: { cron: '*/20 * * * *', prompt: 'Look often.' } }], 'tool_use'),
      user(1300, [{ type: 'tool_result', tool_use_id: 'cr8', content: EVERY }], { toolUseResult: { id: 'j8', humanSchedule: 'Every 20 minutes', recurring: true, durable: false } }),
      asst(1400, 'n3', [{ type: 'text', text: 'SCHEDULED' }]),
    ].join('\n') + '\n');
    eq(nextOf(await H.historyOf(path.join(proj, `${R}.jsonl`))), [T0 + 180000, null], 'and replayed from the transcript, as while it ran');
  }
};
