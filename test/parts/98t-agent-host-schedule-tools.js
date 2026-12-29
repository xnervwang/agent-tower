// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The models' scheduled-task tools on the host's side: which calls in a conversation's events stand for a request
 * (src/agent-host/schedule-calls.js: schedule-task.py in Claude Code's Bash tool, work_plan_schedule_* in Codex,
 * schedule_* in OpenCode), that each call confirms one request of its own conversation, made its agent's way, near the
 * time the request was written; and the requests folder the host's schedules module takes (schedule-requests.js),
 * where a request is carried out only once its caller is confirmed, the task's target is that caller unless the
 * parameters name another (98tg-schedule-target-host.js), and the answer comes back in a file of its own.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const calls = H('schedule-calls.js');
  const requests = H('schedule-requests.js');
  const schedules = H('schedules.js');
  const { writeJson } = require(path.join(root, 'src', 'schedules', 'store.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const CLAUDE = '00000000-0000-4000-8000-0000000000c1';
  const OTHER = '00000000-0000-4000-8000-0000000000c2';
  const THREAD = '00000000-0000-7000-8000-0000000000d1';
  const FORGED = '00000000-0000-7000-8000-0000000000d2';
  const OPENCODE = 'ses_0000000000000000000000ab';
  const params = { name: 'Look again', prompt: 'Check the build.', every_minutes: 30 };
  const bash = (json, op = 'create') => `python3 "/plugin/hooks/schedule-task.py" ${op} <<'EOF'\n${json}\nEOF`;

  /* ── Reading a command back ── */
  eq(calls.commandCalls(bash(JSON.stringify(params))), [{ op: 'create', call: params }], 'a run of schedule-task.py gives its op and the JSON object of its here-document');
  eq(calls.commandCalls('python3 /plugin/hooks/schedule-task.py list'), [{ op: 'list', call: {} }], 'a list needs none');
  eq(calls.commandCalls('python3 /p/schedule-task.py create <<EOF\n{"name": "$HOME"}\nEOF'), [], 'a here-document the shell would expand stands for nothing');
  eq(calls.commandCalls('echo \'{"name":"x"}\' | python3 /p/schedule-task.py create'), [], 'nor input from a pipe');
  eq(calls.commandCalls(bash('[1, 2]')), [], 'nor input that is not an object');
  eq(calls.commandCalls(bash('{}', 'archive')), [], 'nor an op the script does not have');
  eq(calls.canon({ b: 1, a: { d: null, c: [1, 'x'] } }), calls.canon({ a: { c: [1, 'x'] }, b: 1 }), 'parameters compare with keys in any order and a null as no key');

  /* ── schedule-task.js, run by Agent Tower's Node launcher (src/node-launcher.js) ── */
  const RUN = '/home/dev/.agent-tower/bin/run-node';
  const WIN_RUN = 'C:\\Users\\dev\\.agent-tower\\bin\\run-node.cmd';
  const WIN_ST = 'C:\\Users\\dev\\.claude\\plugins\\marketplaces\\agent-tower\\agent-work-plan\\hooks\\schedule-task';
  const node = (json, op = 'create') => `${RUN} "/plugin/hooks/schedule-task.js" ${op} <<'EOF'\n${json}\nEOF`;
  eq(calls.commandCalls(node(JSON.stringify(params))), [{ op: 'create', call: params }], 'a run of schedule-task.js by the launcher reads as one of schedule-task.py by Python');
  eq(calls.commandCalls(`~/.agent-tower/bin/run-node /plugin/hooks/schedule-task.js list`), [{ op: 'list', call: {} }], 'the launcher from the home folder');
  eq(calls.commandCalls(`"${WIN_RUN}" "${WIN_ST}.js" list`), [{ op: 'list', call: {} }], 'run-node.cmd with a Windows path, from bash');
  eq(calls.commandCalls(`'${JSON.stringify(params)}' | & '${WIN_RUN}' '${WIN_ST}.js' create`, 'powershell'), [{ op: 'create', call: params }],
    'run-node.cmd with the call operator, in PowerShell');
  eq([calls.commandCalls('node /plugin/hooks/schedule-task.js list'), calls.commandCalls(`& 'C:\\Program Files\\nodejs\\node.exe' '${WIN_ST}.js' list`, 'powershell')],
    [[{ op: 'list', call: {} }], [{ op: 'list', call: {} }]], 'node, and node.exe in PowerShell, run schedule-task.js as the launcher does');
  eq([calls.commandCalls('/plugin/hooks/schedule-task.js list'),
    calls.commandCalls('python3 /plugin/hooks/schedule-task.js list'), calls.commandCalls(`${RUN} /plugin/hooks/schedule-task.py list`),
    calls.commandCalls(`& '${WIN_RUN}' '${WIN_ST}.py' list`, 'powershell')],
  [[], [], [], []], 'schedule-task.js as the program or by Python, and schedule-task.py run by the launcher, stand for nothing');
  {
    const c = calls.createScheduleCalls({ now: () => 1000000, confirmMs: 0 });
    let feed = null;
    c.track(CLAUDE, 'claude', { on(fn) { feed = fn; return () => {}; } });
    feed({ type: 'toolCall', id: 'n1', name: 'Bash', input: { command: node(JSON.stringify(params)) } });
    feed({ type: 'toolCall', id: 'n2', name: 'Bash', input: { command: `node "/plugin/hooks/schedule-task.js" list` } });
    feed({ type: 'toolCall', id: 'n3', name: 'Bash', input: { command: `python3 "/plugin/hooks/schedule-task.js" delete` } });
    eq([await c.madeRequest(CLAUDE, 'claude', 'create', params, { at: 1000000, via: 'command' }), await c.madeRequest(CLAUDE, 'claude', 'list', {}, { at: 1000000, via: 'command' }),
      await c.madeRequest(CLAUDE, 'claude', 'delete', {}, { at: 1000000, via: 'command' })],
      [true, true, false], 'the launcher\'s command and node\'s confirm a Claude Code conversation\'s request, and Python running the .js does not');
  }

  /* ── Confirming a call ── */
  {
    let t = 1000000;
    const c = calls.createScheduleCalls({ now: () => t, confirmMs: 0 });
    const feeds = new Map();
    const conv = (id) => ({ on(fn) { feeds.set(id, fn); return () => feeds.delete(id); } });
    c.track(CLAUDE, 'claude', conv(CLAUDE));
    c.track(THREAD, 'codex', conv(THREAD));
    c.track(OPENCODE, 'opencode', conv(OPENCODE));
    c.track(OTHER, 'claude', conv(OTHER));
    const feed = (id, ev) => feeds.get(id)(ev);
    feed(CLAUDE, { type: 'toolCall', id: 't1', name: 'Bash', input: { command: bash(JSON.stringify(params)) } });
    eq(await c.madeRequest(CLAUDE, 'claude', 'create', { every_minutes: 30, prompt: 'Check the build.', name: 'Look again' }, { at: t, via: 'command' }), true,
      'a Claude Code conversation\'s schedule-task.py command confirms its request');
    eq(await c.madeRequest(CLAUDE, 'claude', 'create', params, { at: t, via: 'command' }), false, 'once only');
    feed(CLAUDE, { type: 'toolCall', id: 't2', name: 'Bash', input: { command: bash(JSON.stringify(params)) } });
    eq(await c.madeRequest(OTHER, 'claude', 'create', params, { at: t, via: 'command' }), false, 'a call confirms no request in another conversation\'s name');
    eq(await c.madeRequest(CLAUDE, 'claude', 'create', Object.assign({}, params, { every_minutes: 5 }), { at: t, via: 'command' }), false, 'nor one with other parameters');
    eq(await c.madeRequest(CLAUDE, 'claude', 'create', params, { at: t, via: 'tool' }), false, 'nor one that says it came from a tool');
    eq(await c.madeRequest(CLAUDE, 'codex', 'create', params, { at: t, via: 'tool' }), false, 'nor one that names another agent');
    eq(await c.madeRequest(CLAUDE, 'claude', 'create', params, { at: t + 6 * 60e3, via: 'command' }), false, 'nor one written more than five minutes after the call');
    eq(await c.madeRequest(CLAUDE, 'claude', 'create', params, { at: t, via: 'command' }), true, 'the call is still there for its own request');

    const codexCall = Object.assign({ thread: THREAD }, params);
    feed(THREAD, { type: 'toolCall', id: 'c1', name: 'schedule_create', input: codexCall });
    eq(await c.madeRequest(THREAD, 'codex', 'create', codexCall, { at: t, via: 'tool' }), false, 'a Codex call counts only from the work plan\'s server');
    feed(THREAD, { type: 'toolCall', id: 'c2', name: 'work_plan_schedule_create', input: codexCall });
    eq(await c.madeRequest(THREAD, 'codex', 'create', codexCall, { at: t, via: 'tool' }), true, 'whose call work_plan_schedule_create confirms the request');
    /* A Codex conversation that gives another thread as its own: the request names that thread, whose events hold no call. */
    const forged = Object.assign({}, params, { thread: FORGED });
    feed(THREAD, { type: 'toolCall', id: 'c3', name: 'work_plan_schedule_create', input: forged });
    eq(await c.madeRequest(FORGED, 'codex', 'create', forged, { at: t, via: 'tool' }), false, 'a thread a conversation names as its own but is not confirms nothing');
    eq(await c.madeRequest(THREAD, 'codex', 'create', forged, { at: t, via: 'tool' }), true, 'the call is the conversation\'s own, and could stand only for a request in its own name');

    feed(OPENCODE, { type: 'toolCall', id: 'o1', name: 'agent-work-plan_schedule_delete', input: { id: 'abcdef012345' } });
    eq(await c.madeRequest(OPENCODE, 'opencode', 'delete', { id: 'abcdef012345' }, { at: t, via: 'tool' }), true, 'an OpenCode plugin tool may carry a prefix');
    feed(OPENCODE, { type: 'subagent', ev: { type: 'toolCall', id: 'o2', name: 'schedule_list', input: {} } });
    eq(await c.madeRequest(OPENCODE, 'opencode', 'list', {}, { at: t, via: 'tool' }), false, 'a subagent\'s call is not the conversation\'s');
    eq(await c.madeRequest('ses_unseen0000000000000000', 'opencode', 'list', {}, { at: t, via: 'tool' }), false, 'a conversation the host has seen nothing of confirms nothing');

    /* A call that waits at its permission prompt counts from when it is allowed. */
    feed(CLAUDE, { type: 'toolCall', id: 't9', name: 'Bash', input: { command: bash('{}', 'list') } });
    feed(CLAUDE, { type: 'permission', requestId: 'r1', toolId: 't9' });
    t += 20 * 60e3;
    feed(CLAUDE, { type: 'permissionSettled', requestId: 'r1', decision: 'allow' });
    eq(await c.madeRequest(CLAUDE, 'claude', 'list', {}, { at: t, via: 'command' }), true, 'a call allowed late confirms the request written once it ran');
    c.dispose();
  }

  /* ── Turning parameters into a task ── */
  {
    const now = () => 1000;
    eq(requests.fieldsOf({ name: 'N', prompt: 'P', cron: '0 9 * * 1-5', tz: 'UTC', catch_up: false, expires_in_days: 2, max_run_minutes: 30 }, 'create', { now, zone: '' }),
      { schedule: { type: 'cron', cron: '0 9 * * 1-5' }, name: 'N', prompt: 'P', tz: 'UTC', catchUp: false, expiresAt: 1000 + 2 * 86400e3, maxRunMinutes: 30 }, 'the parameters become the scheduler\'s fields');
    eq(requests.fieldsOf({ name: 'N', prompt: 'P', at: '2026-12-24T09:00' }, 'create', { now, zone: 'Europe/Paris' }).tz, 'Europe/Paris', 'a create that names no zone takes the reader\'s');
    const why = (call, op = 'create') => String(requests.fieldsOf(call, op, { now, zone: 'UTC' }).refused || '').split(':')[0];
    eq([why({ name: 'N', prompt: 'P' }), why({ name: 'N', prompt: 'P', every_minutes: 10, cron: '* * * * *' }), why({ name: 'N', prompt: 'P', every_minutes: 10, expires_in_days: -1 }),
      why({ name: 'N', prompt: 'P', every_minutes: 10, target: 'x' }), why({ name: 'N', prompt: 'P', every_minutes: 10, permission: 'x' }), why({ prompt: 'P', every_minutes: 10 })],
    ['schedule', 'schedule', 'expiry', 'unknown', 'unknown', 'name'], 'no schedule, two of them, a life of fewer than no days, a target, a permission or no name is refused');
    eq(requests.fieldsOf({ id: 'abcdef012345', prompt: 'Q', thread: 'x' }, 'update', { now, zone: '' }), { prompt: 'Q' }, 'an update gives only what it changes; Codex\'s thread is no field');
  }

  /* ── The requests folder, in the host's module ── */
  {
    const base = tmp('schedule-tools');
    const listeners = new Set();
    const handlers = new Map();
    const open = new Map([[CLAUDE, 'claude'], [THREAD, 'codex']]);
    const api = {
      log: () => {},
      handle(name, fn) { handlers.set(name, fn); return { dispose: () => handlers.delete(name) }; },
      emit: () => {},
      onEvent(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
      conversations: () => [...open].map(([id, engine]) => ({ id, engine })),
      record: (key) => (key === `claude:${CLAUDE}` ? { key, id: CLAUDE, engine: 'claude', title: 'Build watch', cwd: '/work/project' } : null),
      sessions: () => [{ sourceId: 'codex', sessionId: THREAD, cwd: '/work/other', title: 'Codex work' }],
      hostKeyOf: (sourceId, sessionId) => `${sourceId === 'claude-code' ? 'claude' : sourceId}:${sessionId}`,
    };
    const feed = (id, engine, ev) => { for (const fn of [...listeners]) fn({ id, engine, ev }); };
    const part = schedules.create({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, log: () => {}, confirmMs: 300, pollMs: 20, requestPollMs: 50,
      trustOf: (p) => (p === '/work/project' ? { state: 'trusted', of: '/work/project' } : { state: 'unknown', of: p }), permissionOf: (key) => (key === `claude:${CLAUDE}` ? 'default' : '') })(api);
    const dir = path.join(base, 'schedules', 'requests');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeJson(path.join(base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true });
    let n = 0;
    const ask = async (op, caller, via, call, more = {}) => {
      const id = `0000000${++n}-0000-4000-8000-000000000000`;
      writeJson(path.join(dir, `${id}.json`), Object.assign({ format: 1, id, op, caller, via, call, at: Date.now() }, more));
      part.requests.pump();
      const file = path.join(dir, `${id}.result.json`);
      const got = await until(() => fs.existsSync(file), 5000);
      return got ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
    };
    const ran = (id, engine, command) => feed(id, engine, { type: 'toolCall', id: `x${++n}`, name: 'Bash', input: { command } });

    ran(CLAUDE, 'claude', bash(JSON.stringify(params)));
    const made = await ask('create', `claude:${CLAUDE}`, 'command', params, { zone: 'America/Los_Angeles' });
    eq([made && made.outcome, made && /^[0-9a-f]{12}$/.test(made.id), made && made.name], ['submitted', true, 'Look again'], 'a confirmed create is submitted for the user\'s approval');
    const task = part.scheduler.list({}).tasks.find((x) => x.task.id === made.id).task;
    eq([task.target, task.createdBy, task.approval.state, task.permission, task.trust.trusted, task.tz],
      [{ kind: 'conversation', key: `claude:${CLAUDE}`, engine: 'claude', sessionId: CLAUDE, cwd: '/work/project', title: 'Build watch' }, { kind: 'model', key: `claude:${CLAUDE}`, title: 'Build watch' }, 'pending', { recorded: 'default' }, true, 'America/Los_Angeles'],
      'with no to or new_in its target is the conversation that asked, its folder and title the host\'s, made by the model, whose title it keeps, and waiting, with the permission mode, trust and reader\'s zone the host was given');
    eq(fs.existsSync(path.join(dir, `00000001-0000-4000-8000-000000000000.json.taken`)), false, 'the request taken is gone once answered');

    const unconfirmed = await ask('create', `claude:${OTHER}`, 'command', params);
    eq([unconfirmed && unconfirmed.outcome, unconfirmed && unconfirmed.reason.split(':')[0]], ['refused', 'unconfirmed'], 'a request in the name of a conversation that made no such call is refused');
    const again = await ask('create', `claude:${CLAUDE}`, 'command', params, { zone: 'UTC' });
    eq(again.reason.split(':')[0], 'unconfirmed', 'and so is a second request on the strength of one call');

    ran(CLAUDE, 'claude', bash('{}', 'list'));
    const listed = await ask('list', `claude:${CLAUDE}`, 'command', {});
    eq([listed.outcome, listed.tasks.map((x) => [x.id, x.madeBy, x.sendsTo, x.approval, x.schedule])],
      ['listed', [[made.id, 'this conversation', 'this conversation', 'pending', 'every 30 minutes']]], 'a list gives the conversation\'s own task');

    const codexCall = Object.assign({ thread: THREAD }, params, { name: 'Codex task', tz: 'UTC' });
    feed(THREAD, 'codex', { type: 'toolCall', id: 'cx1', name: 'work_plan_schedule_create', input: codexCall });
    const cx = await ask('create', `codex:${THREAD}`, 'tool', codexCall);
    eq(cx.outcome, 'submitted', 'a Codex conversation\'s tool call is confirmed the same way');
    const cxTask = part.scheduler.list({}).tasks.find((x) => x.task.id === cx.id).task;
    eq([cxTask.target.key, cxTask.target.cwd, cxTask.trust.trusted], [`codex:${THREAD}`, '/work/other', false], 'its folder comes from the session table, and a folder nobody said is trusted is kept as not trusted');
    feed(THREAD, 'codex', { type: 'toolCall', id: 'cx2', name: 'work_plan_schedule_delete', input: { thread: THREAD, id: made.id } });
    const notHis = await ask('delete', `codex:${THREAD}`, 'tool', { thread: THREAD, id: made.id });
    eq([notHis.outcome, notHis.reason], ['refused', 'there is no such task'], 'a conversation cannot stop another conversation\'s task');

    ran(CLAUDE, 'claude', bash(JSON.stringify({ id: made.id, prompt: 'Check the build and the tests.' }), 'update'));
    const changed = await ask('update', `claude:${CLAUDE}`, 'command', { id: made.id, prompt: 'Check the build and the tests.' });
    eq([changed.outcome, changed.revision], ['submitted', 2], 'an update makes a new revision that waits for approval');
    ran(CLAUDE, 'claude', bash(JSON.stringify({ id: made.id }), 'delete'));
    const deleted = await ask('delete', `claude:${CLAUDE}`, 'command', { id: made.id });
    eq([deleted.outcome, !!part.scheduler.list({}).tasks.find((x) => x.task.id === made.id)], ['deleted', false], 'a delete of a task the conversation made removes it');

    writeJson(path.join(base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: false, runInBackground: true });
    ran(CLAUDE, 'claude', bash('{}', 'list'));
    const off = await ask('list', `claude:${CLAUDE}`, 'command', {});
    eq(off.reason.split(':')[0], 'off', 'with the scheduled tasks off a confirmed request is refused');
    const stale = await ask('list', `claude:${CLAUDE}`, 'command', {}, { at: Date.now() - 5 * 60e3 });
    eq(stale.reason.split(':')[0], 'stale', 'a request left too long is refused');
    const bad = await ask('list', 'nobody', 'command', {});
    eq(bad.reason.split(':')[0], 'caller', 'and one that names no conversation');
    part.dispose();
  }

  /* ── With no permissionOf given, the mode comes from the host's record of the conversation ── */
  {
    const base = tmp('schedule-tools-mode');
    const listeners = new Set();
    const api = {
      log: () => {},
      handle: () => ({ dispose: () => {} }),
      emit: () => {},
      onEvent(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
      conversations: () => [{ id: CLAUDE, engine: 'claude' }],
      record: (key) => (key === `claude:${CLAUDE}`
        ? { key, id: CLAUDE, engine: 'claude', title: 'Build watch', cwd: '/work/project', permission: { mode: 'acceptEdits', rank: 3 } } : null),
      sessions: () => [],
      hostKeyOf: (sourceId, sessionId) => `${sourceId === 'claude-code' ? 'claude' : sourceId}:${sessionId}`,
    };
    const part = schedules.create({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, log: () => {}, confirmMs: 300, pollMs: 20, requestPollMs: 50,
      trustOf: () => ({ state: 'trusted', of: '/work/project' }) })(api);
    const dir = path.join(base, 'schedules', 'requests');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeJson(path.join(base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true });
    for (const fn of [...listeners]) fn({ id: CLAUDE, engine: 'claude', ev: { type: 'toolCall', id: 'm1', name: 'Bash', input: { command: bash(JSON.stringify(params)) } } });
    const id = '00000099-0000-4000-8000-000000000000';
    writeJson(path.join(dir, `${id}.json`), { format: 1, id, op: 'create', caller: `claude:${CLAUDE}`, via: 'command', call: params, at: Date.now(), zone: 'UTC' });
    part.requests.pump();
    const file = path.join(dir, `${id}.result.json`);
    const got = (await until(() => fs.existsSync(file), 5000)) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
    const task = got && got.id ? part.scheduler.list({}).tasks.find((x) => x.task.id === got.id).task : null;
    eq([got && got.outcome, task && task.permission], ['submitted', { recorded: 'acceptEdits' }],
      'a model\'s task records the permission mode the host\'s record of its conversation gives, when no permissionOf is given');
    part.dispose();
  }
};
