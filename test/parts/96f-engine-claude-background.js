// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code conversation leaves running or scheduled after its turn (src/engines/claude/background.js, and
 * mapper.js's `background`, `subagent` and `pending` events): background commands and monitors, subagents run in the
 * background, scheduled prompts, and `claude --bg` sessions read from their records. The messages are shaped like those
 * of Claude Code 2.1.346, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const B = require(path.join(root, 'src', 'engines', 'claude', 'background.js'));
  const S = '3c2b1a09-8f7e-4d6c-9b5a-4e3d2c1b0a9f';
  const T0 = Date.parse('2026-12-01T10:00:00.000Z');
  let clock = T0;
  const now = () => clock;
  const mapper = (opts = {}) => M.createMapper({ now, durable: () => [], ...opts });
  const feedAll = (m, msgs) => msgs.flatMap((x) => m.feed(x));
  const sys = (subtype, fields) => ({ type: 'system', subtype, session_id: S, ...fields });
  const call = (id, name, input, parent = null) => ({ type: 'assistant', message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] }, parent_tool_use_id: parent, session_id: S });
  const answer = (id, text, meta, parent = null) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text, is_error: false }] },
    parent_tool_use_id: parent, session_id: S, ...(meta ? { tool_use_result: meta } : {}) });
  const result = () => ({ type: 'result', subtype: 'success', stop_reason: 'end_turn', total_cost_usd: 0, usage: {}, session_id: S });
  const pendings = (evs) => evs.filter((e) => e.type === 'pending').map((e) => e.items);
  /* A scheduled prompt's item without the fields other checks look at. */
  const brief = (i) => (i.kind === 'wakeUp' ? { kind: i.kind, until: i.until, label: i.label } : { kind: i.kind, until: i.until, label: i.label, firedAt: i.firedAt, armed: i.armed });
  const of = (evs, type) => evs.filter((e) => e.type === type).map((e) => { const x = { ...e }; delete x.at; return x; });

  /* A command run in the background, from the call to its task's end */
  {
    const m = mapper();
    m.startTurn('t1');
    const evs = feedAll(m, [
      call('tu1', 'Bash', { command: 'sleep 8', description: 'Wait eight seconds', run_in_background: true }),
      sys('background_tasks_changed', { tasks: [{ task_id: 'b1', task_type: 'local_bash', description: 'Wait eight seconds', start_time: T0 }] }),
      sys('task_started', { task_id: 'b1', tool_use_id: 'tu1', description: 'Wait eight seconds', is_backgrounded: true, task_type: 'local_bash' }),
      answer('tu1', 'Command running in background with ID: b1.', { backgroundTaskId: 'b1', backgroundOutputPath: '/nowhere/b1.output' }),
      result(),
      sys('task_updated', { task_id: 'b1', patch: { status: 'completed', end_time: T0 + 8000 } }),
      sys('task_notification', { task_id: 'b1', tool_use_id: 'tu1', status: 'completed', output_file: '/nowhere/b1.output', summary: 'Background command "Wait eight seconds" completed (exit code 0)' }),
      sys('background_tasks_changed', { tasks: [] }),
    ]);
    eq(of(evs, 'background'), [
      { type: 'background', id: 'tu1', kind: 'shell', title: 'Wait eight seconds', status: 'running', taskId: 'b1', command: 'sleep 8' },
      { type: 'background', id: 'tu1', kind: 'shell', title: 'Wait eight seconds', status: 'running', taskId: 'b1', command: 'sleep 8', output: '/nowhere/b1.output' },
      { type: 'background', id: 'tu1', kind: 'shell', title: 'Wait eight seconds', status: 'done', taskId: 'b1', command: 'sleep 8', output: '/nowhere/b1.output', outcome: 'completed', summary: 'Background command "Wait eight seconds" completed (exit code 0)', exitCode: 0 },
    ], 'a command in the background runs under the id of its call, with its command, and again with the file of its output once its call\'s result names it, until its task\'s notice, which gives its outcome, summary and exit code');
    eq(pendings(evs), [[{ kind: 'command', label: 'Wait eight seconds' }], []],
      'it is pending from the moment the list of background tasks names it, and the list empties once its task has ended');
  }

  /* A Monitor, and tasks stopped */
  {
    const m = mapper();
    m.startTurn('t1');
    const evs = feedAll(m, [
      call('tu2', 'Monitor', { command: 'tail -f app.log', description: 'Errors in app.log', timeout_ms: 60000 }),
      sys('background_tasks_changed', { tasks: [{ task_id: 'b2', task_type: 'local_bash', description: 'Errors in app.log', start_time: T0 }] }),
      sys('task_started', { task_id: 'b2', tool_use_id: 'tu2', description: 'Errors in app.log', is_backgrounded: true, task_type: 'local_bash' }),
      answer('tu2', 'Monitor started (task b2).', { taskId: 'b2', timeoutMs: 60000, persistent: false }),
      result(),
      sys('task_notification', { task_id: 'b2', tool_use_id: 'tu2', status: 'stopped', output_file: '', summary: 'Errors in app.log' }),
      sys('task_updated', { task_id: 'b2', patch: { status: 'killed' } }),
      sys('background_tasks_changed', { tasks: [] }),
    ]);
    eq([of(evs, 'background').map((e) => [e.kind, e.status, e.outcome || '', e.summary || '']), pendings(evs).pop()],
      [[['monitor', 'running', '', ''], ['monitor', 'done', 'stopped', '']], []],
      'a Monitor is a background item of its own kind; a stopped one ends as stopped, without a summary that only repeats its title');
    const pend = pendings(evs);
    eq(pend[pend.length - 2], [{ kind: 'monitor', label: 'Errors in app.log' }], 'a running Monitor is pending as a monitor');
  }

  /* The list of background tasks is the whole of them */
  {
    const m = mapper();
    m.startTurn('t1');
    const evs = feedAll(m, [
      call('tu3', 'Bash', { command: 'make', description: 'Build', run_in_background: true }),
      sys('background_tasks_changed', { tasks: [{ task_id: 'b3', task_type: 'local_bash', description: 'Build', start_time: T0 }] }),
      sys('background_tasks_changed', { tasks: [{ task_id: 'b3', task_type: 'local_bash', description: 'Build', start_time: T0 }, { task_id: 'b4', task_type: 'local_bash', description: 'Test', start_time: T0 }] }),
      sys('task_updated', { task_id: 'b3', patch: { status: 'failed' } }),
      sys('background_tasks_changed', { tasks: [{ task_id: 'b4', task_type: 'local_bash', description: 'Test', start_time: T0 }] }),
    ]);
    eq([of(evs, 'background').map((e) => [e.id, e.status, e.outcome || '']), pendings(evs)],
      [[['b3', 'running', ''], ['b4', 'running', ''], ['b3', 'done', 'failed']], [[{ kind: 'command', label: 'Build' }], [{ kind: 'command', label: 'Build' }, { kind: 'command', label: 'Test' }], [{ kind: 'command', label: 'Test' }]]],
      'a task the list still names with no task_started runs under its task id, and one the list drops has ended, with the status its update gave');
  }

  /* A subagent the program runs in the background stays running until its task's notice */
  {
    const m = mapper();
    m.startTurn('t1');
    const evs = feedAll(m, [
      call('ag1', 'Agent', { description: 'Look through notes', prompt: 'find the delay', subagent_type: 'general-purpose', run_in_background: true }),
      sys('background_tasks_changed', { tasks: [{ task_id: 'a1', task_type: 'local_agent', subagent_type: 'general-purpose', description: 'Look through notes', start_time: T0 }] }),
      sys('task_started', { task_id: 'a1', tool_use_id: 'ag1', description: 'Look through notes', is_backgrounded: true, task_type: 'local_agent', prompt: 'find the delay' }),
      answer('ag1', [{ type: 'text', text: 'Async agent launched successfully.' }], { isAsync: true, status: 'async_launched', agentId: 'a1' }),
      result(),
      call('in1', 'Bash', { command: 'grep -r delay', description: 'Search' }, 'ag1'),
      { type: 'assistant', message: { model: 'claude-x', id: 'm-r', role: 'assistant', content: [{ type: 'text', text: 'The delay is 30 seconds.\nSet in config.' }] }, parent_tool_use_id: 'ag1', session_id: S },
      sys('task_updated', { task_id: 'a1', patch: { status: 'completed' } }),
      sys('task_notification', { task_id: 'a1', tool_use_id: 'ag1', status: 'completed', summary: 'The delay is 30 seconds.\nSet in config.', summary_is_report: true }),
      sys('background_tasks_changed', { tasks: [] }),
    ]);
    const subs = evs.filter((e) => e.type === 'subagent').map((e) => [e.status, e.event ? e.event.type : '', e.title, e.summary || '']);
    eq(subs, [['running', '', 'Look through notes', ''], ['running', 'toolCall', 'Look through notes', ''], ['running', 'text', 'Look through notes', ''],
      ['done', '', 'Look through notes', 'The delay is 30 seconds.\nSet in config.']],
    'the call\'s quick answer does not end the subagent: its steps stay its own, titled by the call, and it is done with its report, lines kept, once its task ends');
    eq(pendings(evs), [[{ kind: 'subagent', label: 'Look through notes' }], []], 'the subagent is pending while it runs');
    const quiet = mapper();
    quiet.startTurn('t1');
    const sync = feedAll(quiet, [call('ag2', 'Task', { description: 'Find files', prompt: 'find' }), answer('ag2', 'two files')]);
    eq(sync.filter((e) => e.type === 'subagent').map((e) => e.status), ['running', 'done'], 'a subagent the call waited for is done with the call\'s result, as before');
    const failed = feedAll(mapper(), [
      call('ag3', 'Agent', { description: 'Review', prompt: 'review' }),
      sys('task_started', { task_id: 'a3', tool_use_id: 'ag3', description: 'Review', is_backgrounded: true, task_type: 'local_agent' }),
      answer('ag3', 'Async agent launched successfully.', { isAsync: true }),
      sys('task_notification', { task_id: 'a3', tool_use_id: 'ag3', status: 'failed', summary: 'The model call failed.' }),
    ]).filter((e) => e.type === 'subagent').pop();
    eq([failed.status, failed.error], ['failed', 'The model call failed.'], 'a background subagent that failed says why');
  }

  /* Scheduled prompts */
  {
    const m = mapper();
    m.startTurn('t1');
    clock = T0;
    const at = (min) => T0 + min * 60000;
    let evs = feedAll(m, [
      call('c1', 'CronCreate', { cron: '0 0 1 1 *', prompt: 'Check the build\nand report', recurring: false }),
      answer('c1', 'Scheduled one-shot task j1.', { id: 'j1', humanSchedule: 'once', recurring: false, durable: false, nextFireAt: at(10) }),
      call('w1', 'ScheduleWakeup', { delaySeconds: 600, prompt: '<<autonomous-loop-dynamic>>', reason: 'waiting on the deploy' }),
      answer('w1', 'Next wakeup scheduled.', { scheduledFor: at(20), clampedDelaySeconds: 600, wasClamped: false }),
      call('c2', 'CronCreate', { cron: '* * * * *', prompt: 'Poll the queue', recurring: true }),
      answer('c2', 'Scheduled recurring job j2.', { id: 'j2', recurring: true, durable: false, nextFireAt: at(1) + 20000, maxAgeMs: 30 * 86400000 }),
      result(),
    ]);
    eq(pendings(evs).pop(), [
      { kind: 'loop', until: at(1) + 20000, label: 'Poll the queue', id: 'j2', prompt: 'Poll the queue', cron: '* * * * *', recurring: true, durable: false, firedAt: 0, armed: true },
      { kind: 'timer', until: at(10), label: 'Check the build', id: 'j1', prompt: 'Check the build\nand report', cron: '0 0 1 1 *', recurring: false, durable: false, firedAt: 0, armed: true },
      { kind: 'wakeUp', until: at(20), label: 'waiting on the deploy' }],
    'a one-shot CronCreate is a timer, a recurring one a loop and ScheduleWakeup a wake-up, each with its time, by when it is due');
    evs = feedAll(m, [call('w2', 'ScheduleWakeup', { delaySeconds: 900, prompt: 'Look again', reason: '' }), answer('w2', 'Next wakeup scheduled.', { scheduledFor: at(25) })]);
    eq(pendings(evs).pop().filter((i) => i.kind === 'wakeUp'), [{ kind: 'wakeUp', until: at(25), label: 'Look again' }], 'a later wake-up replaces the earlier one');
    clock = at(1) + 20000;
    evs = feedAll(m, [{ type: 'command_lifecycle', command_uuid: 'x1', state: 'started', wakeup_source: 'schedule_wakeup', session_id: S }]);
    eq(brief(pendings(evs).pop()[0]), { kind: 'loop', until: at(2) + 20000, label: 'Poll the queue', firedAt: at(1) + 20000, armed: true },
      'once a recurring prompt fires, its next time is the next match of its cron expression, shifted as the program shifted the first, and it says when it fired');
    clock = at(10);
    evs = feedAll(m, [{ type: 'command_lifecycle', command_uuid: 'x2', state: 'started', wakeup_source: 'schedule_wakeup', session_id: S }]);
    eq(pendings(evs).pop().map((i) => i.kind), ['loop', 'wakeUp'], 'a one-shot prompt that fires is no longer pending');
    clock = at(25);
    evs = feedAll(m, [{ type: 'command_lifecycle', command_uuid: 'x3', state: 'started', wakeup_source: 'loop_wakeup', scheduled_for: at(25), session_id: S }]);
    eq(pendings(evs).pop().map((i) => i.kind), ['loop'], 'nor is the wake-up once it fires');
    evs = feedAll(m, [call('d1', 'CronDelete', { id: 'j2' }), answer('d1', 'Cancelled job j2.', { id: 'j2' })]);
    eq(pendings(evs).pop(), [], 'CronDelete takes its job off the list');
    evs = feedAll(m, [
      call('w3', 'ScheduleWakeup', { delaySeconds: 60, prompt: 'Again', reason: 'again' }), answer('w3', 'Next wakeup scheduled.', { scheduledFor: at(27) }),
      call('w4', 'ScheduleWakeup', { stop: true }), answer('w4', 'Loop stopped.', { stopped: true, cancelledWakeups: 1 }),
    ]);
    eq(pendings(evs).pop(), [], 'ScheduleWakeup with stop cancels the wake-up');
    clock = T0;
    const listed = mapper();
    evs = feedAll(listed, [
      call('w5', 'ScheduleWakeup', { delaySeconds: 60, prompt: 'Wake check', reason: 'the deploy' }), answer('w5', 'Next wakeup scheduled.', { scheduledFor: at(3) }),
      call('l1', 'CronList', {}), answer('l1', 'jobs', { jobs: [
        { id: 'j7', cron: '3 10 * * *', humanSchedule: 'Every day', prompt: 'Wake check', durable: false, nextFireAt: at(3) },
        { id: 'j8', cron: '17 3 * * *', humanSchedule: 'Every day at 3:17 AM', prompt: 'Nightly', recurring: true, nextFireAt: at(600) },
      ] }),
    ]);
    eq(pendings(evs).pop().map(brief), [{ kind: 'wakeUp', until: at(3), label: 'the deploy' }, { kind: 'loop', until: at(600), label: 'Nightly', firedAt: 0, armed: true }],
      'CronList\'s answer is the whole list: the wake-up keeps its kind and label, and a job made before is added');
    eq(pendings(listed.processEnded()).pop().map(brief), [{ kind: 'loop', until: at(600), label: 'Nightly', firedAt: 0, armed: false }],
      'when the process exits, only the prompt CronList gave without durable: false stays, since the program takes it up again, and nothing delivers it meanwhile');
    const plain = mapper();
    const fromText = feedAll(plain, [call('c8', 'CronCreate', { cron: '* * * * *', prompt: 'Tick', recurring: true }),
      answer('c8', 'Scheduled recurring job 0a1b2c3d (Every minute). Next run: Dec 1 10:01am. Session-only (not written to disk, dies when Claude exits).')]);
    eq(pendings(fromText).pop().map(brief), [{ kind: 'loop', until: at(1), label: 'Tick', firedAt: 0, armed: true }], 'without the program\'s account of the call, its text gives the job and the cron expression its time');
    const stale = mapper();
    feedAll(stale, [call('c9', 'CronCreate', { cron: '0 0 1 1 *', prompt: 'Once', recurring: false }), answer('c9', 'ok', { id: 'j9', recurring: false, nextFireAt: at(5) })]);
    clock = at(5) + B.STALE_MS + 1000;
    eq(pendings(stale.check()), [[]], 'a one-shot prompt long past its time is dropped even without the message that it fired');
    clock = T0;
  }

  /* Cron expressions */
  {
    const tz = process.env.TZ;
    process.env.TZ = 'UTC';
    try {
      const t = Date.parse('2026-12-01T10:07:30.000Z');
      eq([B.nextCron('*/15 * * * *', t), B.nextCron('0 9 * * 1-5', Date.parse('2026-12-05T10:00:00.000Z')), B.nextCron('30 4 1,15 * *', t), B.nextCron('0 0 31 2 *', t)].map((x) => (x ? new Date(x).toISOString() : 0)),
        ['2026-12-01T10:15:00.000Z', '2026-12-07T09:00:00.000Z', '2026-12-15T04:30:00.000Z', 0],
        'nextCron gives the next matching minute for steps, ranges and lists, and 0 for a date that never comes');
      eq([B.nextCron('0 12 13 * 5', Date.parse('2026-12-01T00:00:00.000Z')), B.prevCron('17 3 * * *', Date.parse('2026-12-01T03:47:00.000Z'))].map((x) => new Date(x).toISOString()),
        ['2026-12-04T12:00:00.000Z', '2026-12-01T03:17:00.000Z'], 'a day of the month and a day of the week both given match either; prevCron finds the match a late time came from');
      eq([B.parseCron('61 * * * *'), B.parseCron('* * *'), !!B.parseCron('0 9 * jan mon-fri')], [null, null, true], 'parseCron refuses what is not a five-field expression and takes month and day names');
    } finally {
      if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz;
    }
  }

  /* The first pending event */
  {
    const m = mapper();
    m.startTurn('t1');
    const quiet = feedAll(m, [{ type: 'assistant', message: { model: 'claude-x', id: 'mm', role: 'assistant', content: [{ type: 'text', text: 'hi' }] }, parent_tool_use_id: null, session_id: S }, result()]);
    const now0 = m.pendingNow();
    m.startTurn('t2');
    const evs = feedAll(m, [
      call('tu8', 'Bash', { command: 'sleep 9', description: 'Nap', run_in_background: true }),
      sys('task_started', { task_id: 'b8', tool_use_id: 'tu8', description: 'Nap', is_backgrounded: true, task_type: 'local_bash' }),
      sys('task_notification', { task_id: 'b8', tool_use_id: 'tu8', status: 'completed', summary: 'Nap' }),
      result(),
    ]);
    eq([pendings(quiet), now0, pendings(evs)], [[], { type: 'pending', items: [] }, [[{ kind: 'command', label: 'Nap' }], []]],
      'no empty list goes out on its own before anything is pending: pendingNow() gives it, and the lists after it are sent as they change');
  }

  /* `claude --bg` sessions */
  {
    eq(B.launchesIn('Starting background service…\nbackgrounded · 1a2b3c4d\n  claude agents             list sessions\n  claude attach 1a2b3c4d    open in this terminal\n'),
      ['1a2b3c4d'], 'the launch line names the job');
    eq([B.launchesIn('\x1b[2m  claude logs 5e6f7a8b     show recent output\x1b[0m', { known: (id) => id === '5e6f7a8b' }), B.launchesIn('  claude stop 9c8b7a6d     stop this session', { known: () => false })],
      [['5e6f7a8b'], []], 'a hint line alone names a job only when the job has a record');
    const home = tmp('bg-home');
    const job = (id, d) => { fs.mkdirSync(path.join(home, 'jobs', id), { recursive: true }); fs.writeFileSync(path.join(home, 'jobs', id, 'state.json'), JSON.stringify(d)); };
    const transcript = path.join(home, 'projects', 'p', 'f1e2d3c4-0000-4000-8000-000000000001.jsonl');
    fs.mkdirSync(path.dirname(transcript), { recursive: true });
    fs.writeFileSync(transcript, `${JSON.stringify({ type: 'user', message: { content: 'go' } })}\n`);
    job('1a2b3c4d', { state: 'working', tempo: 'active', detail: 'Reading', tokens: 80, intent: 'Write the nightly digest\nfrom the logs', sessionId: 'f1e2d3c4-0000-4000-8000-000000000001',
      linkScanPath: transcript, createdAt: new Date(T0).toISOString(), updatedAt: new Date(T0).toISOString() });
    fs.mkdirSync(path.join(home, 'sessions'), { recursive: true });
    fs.writeFileSync(path.join(home, 'sessions', '4242.json'), JSON.stringify({ pid: 4242, kind: 'bg', jobId: '1a2b3c4d', status: 'busy' }));
    clock = T0;
    const m = mapper({ jobs: B.createJobs({ dir: home, now, isAlive: (pid) => pid === 4242 }) });
    m.startTurn('t1');
    let evs = feedAll(m, [
      call('bs1', 'Bash', { command: 'claude --bg "Write the nightly digest from the logs"', description: 'Start a background session' }),
      answer('bs1', 'Starting background service…\nbackgrounded · 1a2b3c4d\n  claude attach 1a2b3c4d    open in this terminal'),
      result(),
    ]);
    eq([of(evs, 'background'), pendings(evs).pop()], [[{ type: 'background', id: '1a2b3c4d', kind: 'session', title: 'Write the nightly digest', status: 'running', state: 'working', toolId: 'bs1',
      sessionId: 'f1e2d3c4-0000-4000-8000-000000000001', startedAt: T0, task: 'Write the nightly digest\nfrom the logs', detail: 'Reading', tokens: 80 }],
      [{ kind: 'subagent', label: 'Write the nightly digest' }]], 'a session the Bash call started runs under its job id, titled by its prompt, and is pending');
    eq(m.watching(), true, 'the mapper asks to be checked while the session runs');
    {
      const other = mapper({ jobs: B.createJobs({ dir: home, now, isAlive: (pid) => pid === 4242 }) });
      other.startTurn('t2');
      const shown = feedAll(other, [call('bs9', 'Bash', { command: 'cat /tmp/old-launch-output.txt' }), answer('bs9', 'backgrounded · 1a2b3c4d\n  claude attach 1a2b3c4d    open in this terminal'), result()]);
      eq(of(shown, 'background'), [], 'a launch line in the output of a command that did not run claude --bg starts no session of this conversation\'s');
    }
    job('1a2b3c4d', { state: 'blocked', needs: 'Allow Bash: rm -rf build?', tokens: 120, name: 'nightly-digest', sessionId: 'f1e2d3c4-0000-4000-8000-000000000001', linkScanPath: transcript, updatedAt: new Date(T0).toISOString() });
    evs = m.check();
    eq(of(evs, 'background').map((e) => [e.status, e.state, e.needs, e.title]), [['running', 'blocked', 'Allow Bash: rm -rf build?', 'nightly-digest']], 'a blocked session says what it waits for');
    eq(m.check(), [], 'nothing is reported again while the record is unchanged');
    job('1a2b3c4d', { state: 'done', tokens: 200, name: 'nightly-digest', output: { result: 'The digest is written.\n2 failures.' }, sessionId: 'f1e2d3c4-0000-4000-8000-000000000001', linkScanPath: transcript,
      lastTerminalAt: new Date(T0 + 60000).toISOString() });
    fs.rmSync(path.join(home, 'sessions', '4242.json'));
    evs = m.check();
    eq(of(evs, 'background').map((e) => [e.status, e.outcome, e.result, e.costUsd]), [['done', 'done', 'The digest is written.\n2 failures.', undefined]], 'a session that ended gives its outcome and result');
    eq(pendings(evs), [[]], 'and is no longer pending');
    fs.appendFileSync(transcript, `${JSON.stringify({ type: 'cost-state', totalCostUSD: 0.42421 })}\n`);
    clock = T0 + 70000;
    eq(of(m.check(), 'background').map((e) => [e.status, e.costUsd]), [['done', 0.4242]], 'its cost follows once its transcript has it');
    eq(m.watching(), false, 'and then nothing is left to check');
    job('5e6f7a8b', { state: 'working', intent: 'Slow job', updatedAt: new Date(T0).toISOString() });
    const dead = mapper({ jobs: B.createJobs({ dir: home, now, isAlive: () => false }) });
    dead.startTurn('t1');
    feedAll(dead, [call('bs2', 'Bash', { command: 'claude --bg "Slow job"' }), answer('bs2', 'backgrounded · 5e6f7a8b'), result()]);
    clock = T0 + B.DEAD_AFTER_MS + 61000;
    eq(of(dead.check(), 'background').map((e) => [e.status, e.outcome]), [['done', 'died']], 'a session whose record has not changed for a while and that has no process has died');
    clock = T0;
    job('6a7b8c9d', { state: 'working', intent: 'Check the links', updatedAt: new Date(T0).toISOString() });
    const ps = mapper({ jobs: B.createJobs({ dir: home, now, isAlive: () => true }) });
    ps.startTurn('t3');
    const fromPs = feedAll(ps, [call('bp1', 'PowerShell', { command: "claude --bg 'Check the links'" }), answer('bp1', 'backgrounded · 6a7b8c9d'), result()]);
    eq(of(fromPs, 'background').map((e) => [e.id, e.kind, e.toolId, e.status]), [['6a7b8c9d', 'session', 'bp1', 'running']],
      'a session a PowerShell call started runs under its job id, as one a Bash call started does');
  }

  /* A launch written to a background command's output */
  {
    const dir = tmp('bg-out');
    const home = path.join(dir, 'claude');
    fs.mkdirSync(path.join(home, 'jobs', '0f1e2d3c'), { recursive: true });
    fs.writeFileSync(path.join(home, 'jobs', '0f1e2d3c', 'state.json'), JSON.stringify({ state: 'working', intent: 'Weekly digest', updatedAt: new Date(T0).toISOString() }));
    const output = path.join(dir, 'b5.output');
    fs.writeFileSync(output, '');
    const m = mapper({ jobs: B.createJobs({ dir: home, now, isAlive: () => true }) });
    m.startTurn('t1');
    feedAll(m, [
      call('tb', 'Bash', { command: 'sleep 15; claude --bg "Weekly digest" | tail -3', description: 'Launch later', run_in_background: true }),
      sys('task_started', { task_id: 'b5', tool_use_id: 'tb', description: 'Launch later', is_backgrounded: true, task_type: 'local_bash' }),
      answer('tb', `Command running in background with ID: b5. Output is being written to: ${output}.`, { backgroundTaskId: 'b5', backgroundOutputPath: output }),
      result(),
    ]);
    eq(m.check().filter((e) => e.type === 'background' && e.kind === 'session'), [], 'nothing is found before the command prints the launch');
    fs.writeFileSync(output, '  claude attach 0f1e2d3c    open in this terminal\n  claude logs 0f1e2d3c      show recent output\n  claude stop 0f1e2d3c      stop this session\n');
    eq(m.check().filter((e) => e.type === 'background' && e.kind === 'session').map((e) => [e.id, e.title, e.toolId]), [['0f1e2d3c', 'Weekly digest', 'tb']],
      'a session launched by a command in the background is found in that command\'s output');
  }

  /* The process exits */
  {
    const m = mapper();
    m.startTurn('t1');
    feedAll(m, [
      call('tu7', 'Bash', { command: 'sleep 100', description: 'Long sleep', run_in_background: true }),
      sys('task_started', { task_id: 'b7', tool_use_id: 'tu7', description: 'Long sleep', is_backgrounded: true, task_type: 'local_bash' }),
      call('ag7', 'Agent', { description: 'Helper', prompt: 'help' }),
      sys('task_started', { task_id: 'a7', tool_use_id: 'ag7', description: 'Helper', is_backgrounded: true, task_type: 'local_agent' }),
      answer('ag7', 'Async agent launched successfully.', { isAsync: true }),
      call('c7', 'CronCreate', { cron: '* * * * *', prompt: 'Poll', recurring: true }), answer('c7', 'ok', { id: 'j7', recurring: true, durable: false, nextFireAt: T0 + 60000 }),
      result(),
    ]);
    const evs = m.processEnded();
    eq([of(evs, 'background').map((e) => [e.id, e.status, e.outcome]), evs.filter((e) => e.type === 'subagent').map((e) => [e.childId, e.status]), pendings(evs)],
      [[['tu7', 'done', undefined]], [['ag7', 'stopped']], [[{ kind: 'loop', until: T0 + 60000, label: 'Poll', id: 'j7', prompt: 'Poll', cron: '* * * * *', recurring: true, durable: false, firedAt: 0, armed: false }]]],
      'what ran in the process ends with it, a command with no outcome since the program said none, a subagent stopped; the prompt its session scheduled stays, not delivered until a program resumes the session');
  }

  /* Durable prompts the program takes up again */
  {
    const cwd = tmp('durable');
    fs.mkdirSync(path.join(cwd, '.claude'));
    fs.writeFileSync(path.join(cwd, '.claude', 'scheduled_tasks.json'), JSON.stringify({ tasks: [
      { id: 'd1', cron: '* * * * *', prompt: 'Mine', recurring: true, createdAt: T0, maxAgeMs: 30 * 86400000, createdBySessionId: S },
      { id: 'd2', cron: '* * * * *', prompt: 'Another conversation\'s', recurring: true, createdAt: T0, createdBySessionId: '00000000-0000-4000-8000-000000000000' },
    ] }));
    eq(B.durableJobs(cwd, S).map((j) => j.id), ['d1'], 'durableJobs gives the prompts this conversation scheduled');
    clock = T0 + 30000;
    const m = M.createMapper({ now });
    m.startTurn('t1');
    const evs = feedAll(m, [sys('init', { cwd, model: 'claude-x', tools: [] }), result()]);
    eq(pendings(evs).pop(), [{ kind: 'loop', until: T0 + 60000, label: 'Mine', id: 'd1', prompt: 'Mine', cron: '* * * * *', recurring: true, durable: true, firedAt: 0, armed: true }],
      'a conversation that starts again lists the durable prompt it scheduled before');
    clock = T0;
  }
};
