// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a chat page shows of the scheduled tasks that send their prompt to its conversation (src/scheduled-tasks/page.js
 * and the window's part of it, window.js `page`): the tasks whose target is that conversation and no other, none of
 * those that have ended, each with its name, its next run in the task's zone and in the reader's, how its last run
 * ended, its state and its buttons; the tasks a model made or changed that wait for the user's approval, each with what
 * its card shows; nothing while agentTower.chat.scheduledTasks is off. The window's part does a task's buttons with the
 * requests the view sends, Approve and Reject with the revision the card showed, opens the form with the conversation
 * chosen, and tells the pages when the list was read again.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const P = require(path.join(root, 'src', 'scheduled-tasks', 'page.js'));
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const H = 3600000;
  const LA = 'America/Los_Angeles';
  const NY = 'America/New_York';
  const KEY = 'claude:conv-here';
  const MON = Date.UTC(2026, 11, 21, 14, 3);
  const task = (id, name, extra = {}) => ({ format: 1, id, revision: 1, name, machine: 'm-here', tz: NY, schedule: { type: 'cron', cron: '3 9 * * 1-5' },
    target: { kind: 'conversation', key: KEY, engine: 'claude', sessionId: 'conv-here', cwd: '/w/budget', title: 'Budget desk' }, prompt: 'Look at the budget',
    catchUp: true, whenClosed: true, expiresAt: null, createdBy: { kind: 'user' }, approval: { state: 'approved', revision: 1, at: 0 }, ...extra });
  const elsewhere = { kind: 'conversation', key: 'codex:conv-other', engine: 'codex', sessionId: 'conv-other', cwd: '/w/budget', title: 'Other' };
  const failedRun = { runId: 'a1a1a1a1a1a1-1', slot: NOW - 2 * H, outcome: 'failed', reason: 'credentials: token expired', dispatchedAt: NOW - 2 * H, endedAt: NOW - 2 * H, seen: true };
  const list = () => ({ machine: 'm-here', tasks: [
    { task: task('a1a1a1a1a1a1', 'Morning triage'), state: { status: 'active', nextDueAt: MON }, next: [{ slot: MON, at: MON }], lastRuns: [failedRun], unseen: 0 },
    { task: task('a2a2a2a2a2a2', 'Paused by me'), state: { status: 'paused', pausedReason: 'user' }, lastRuns: [], unseen: 0 },
    { task: task('a3a3a3a3a3a3', 'Paused itself'), state: { status: 'paused', pausedReason: 'failures: credentials' }, lastRuns: [], unseen: 0 },
    { task: task('a4a4a4a4a4a4', 'Not here', { target: elsewhere }), state: { status: 'active' }, lastRuns: [], unseen: 0 },
    { task: task('a5a5a5a5a5a5', 'Ran once', { schedule: { type: 'at', at: '2026-12-18T09:00' } }), state: { status: 'done' }, lastRuns: [], unseen: 0 },
    { task: task('a6a6a6a6a6a6', 'New one', { target: { kind: 'new', engine: 'claude', cwd: '/w/budget' } }), state: { status: 'active' }, lastRuns: [], unseen: 0 },
    { task: task('a7a7a7a7a7a7', 'From the model', { prompt: 'Read the build log\nand say what broke', createdBy: { kind: 'model', key: KEY },
      approval: { state: 'pending', revision: 1, at: 0 }, expiresAt: NOW + 7 * 24 * H, permission: { recorded: 'default' } }), state: { status: 'pending', pausedReason: 'approval-needed' }, lastRuns: [], unseen: 0 },
    { task: task('a8a8a8a8a8a8', 'Changed by the model', { revision: 3, schedule: { type: 'every', minutes: 120, from: NOW }, catchUp: false, whenClosed: false,
      createdBy: { kind: 'model', key: 'codex:conv-other' }, approval: { state: 'pending', revision: 3, at: 0 } }), state: { status: 'paused', pausedReason: 'user' }, lastRuns: [], unseen: 0 },
    { task: task('a9a9a9a9a9a9', 'Rejected', { createdBy: { kind: 'model', key: KEY }, approval: { state: 'rejected', revision: 1, at: 0 } }), state: { status: 'cancelled' }, lastRuns: [], unseen: 0 },
  ] });
  const titleOf = (t) => ({ title: t && t.sessionId === 'conv-other' ? 'Release notes' : 'Budget desk', sourceId: 'claude-code', sessionId: String((t && t.sessionId) || '') });
  const ctx = (o = {}) => ({ on: true, now: NOW, machine: 'm-here', trusted: true, background: true, host: { state: 'ok', reason: '' }, titleOf, readerZone: LA, ...o });

  /* ── The pure part ── */
  eq(P.pageOf(list(), KEY, ctx({ on: false })), { on: false, tasks: [], asks: [] }, 'with the setting off a page shows nothing');
  eq(P.pageOf(null, KEY, ctx()), { on: true, tasks: [], asks: [] }, 'before the list is read, nothing yet');
  const page = P.pageOf(list(), KEY, ctx());
  eq(page.tasks.map((t) => t.name), ['Morning triage', 'Changed by the model', 'From the model', 'Paused by me', 'Paused itself'],
    "this conversation's tasks, the one due first, the rest by name; not another conversation's, not one that ended, not one that starts a new conversation");
  const [mt] = page.tasks;
  eq([mt.id, mt.revision, mt.dot, mt.status, mt.next, mt.last], ['a1a1a1a1a1a1', 1, 'timer', { text: '', tone: 'ok' },
    { text: 'Mon, Dec 21, 09:03 EST', zone: NY, local: 'Mon, Dec 21, 06:03 PST', localZone: LA },
    { text: 'Failed', tone: 'bad', why: 'the agent could not sign in (token expired)', ago: '2h ago' }],
  'a task: its next run in its own zone and, the reader being elsewhere, in the reader\'s; how its last run ended and why');
  eq([mt.actions, mt.off], [['run', 'pause', 'edit', 'remove'], {}], 'an active task can be run, paused, edited and deleted');
  eq(P.pageOf(list(), KEY, ctx({ readerZone: NY })).tasks[0].next, { text: 'Mon, Dec 21, 09:03 EST', zone: NY, local: '', localZone: '' }, 'a reader in the task\'s zone is not told twice');
  const byName = (n, p = page) => p.tasks.find((t) => t.name === n);
  eq([byName('Paused by me').dot, byName('Paused by me').status, byName('Paused by me').actions, byName('Paused by me').next.text, byName('Paused by me').last],
    ['idle', { text: 'Paused', tone: 'warn' }, ['run', 'resume', 'edit', 'remove'], '', null], 'a task the user paused: Resume in place of Pause, no next run, not run yet');
  eq([byName('Paused itself').dot, byName('Paused itself').status.text, byName('Paused itself').off.run], ['failed', 'Paused: it failed three times in a row (the agent could not sign in)', 'Resume it first'],
    'a task the scheduler paused is marked, and runs only once resumed');
  eq([byName('From the model').status.text, byName('From the model').off], ['Waiting for your approval', { run: 'It waits for your approval', pause: 'It is not active' }],
    'one waiting for approval is listed with its state, and cannot run or pause before it is approved');
  const locked = P.pageOf(list(), KEY, ctx({ trusted: false })).tasks[0].off;
  eq(locked, { run: 'Trust this workspace to change scheduled tasks', pause: 'Trust this workspace to change scheduled tasks', edit: 'Trust this workspace to change scheduled tasks',
    remove: 'Trust this workspace to change scheduled tasks' }, 'in Restricted Mode every button says why it is off');
  eq(['gone', 'stopped', 'failed'].map((state) => P.pageOf(list(), KEY, ctx({ host: { state, reason: '' } })).tasks[0].off.edit),
    ['The background process is not running, so the task cannot be changed now', 'The background conversations are stopped, so the task cannot be changed now',
      'The background process does not answer, so the task cannot be changed now'],
    'nor can a task be changed while no host answers, for the reason the Scheduled tasks view gives');

  eq(page.asks.map((a) => a.id), ['a8a8a8a8a8a8', 'a7a7a7a7a7a7'], 'the tasks that wait for approval, in the map\'s order, not one approved nor one rejected');
  const [changed, made] = page.asks;
  eq(made, { id: 'a7a7a7a7a7a7', revision: 1, name: 'From the model', prompt: 'Read the build log\nand say what broke', made: 'made', by: { title: 'Budget desk', self: true },
    schedule: 'Weekdays at 09:03', zone: NY, next: ['Mon, Dec 21, 09:03 EST', 'Tue, Dec 22, 09:03 EST', 'Wed, Dec 23, 09:03 EST'],
    local: ['Mon, Dec 21, 06:03 PST', 'Tue, Dec 22, 06:03 PST', 'Wed, Dec 23, 06:03 PST'], localZone: LA, target: 'Budget desk', catchUp: true, whenClosed: true,
    expires: 'Sat, Dec 26, 15:00 EST', permission: 'Manual', mode: { value: 'default', skip: false }, runsWith: '', allowed: '', warning: '' },
  'a card: the whole prompt, the schedule with its next three times in both zones, the conversation, catch-up, running while closed, when it expires, '
    + 'and the permission mode kept, in the words its agent\'s page names it by, with the value of the mode menu it stands for');
  /* A task this page's conversation asked for that sends to another conversation: the page's own mode menu names none
     of that conversation's modes, so the card names the kept mode in the words of that conversation's agent. */
  const otherAsk = (engine, recorded) => {
    const x = list().tasks[6];
    const t = { ...x.task, target: { kind: 'conversation', key: `${engine}:conv-far`, engine, sessionId: 'conv-far', cwd: '/w/budget', title: 'Far' }, permission: { recorded } };
    const a = P.pageOf({ machine: 'm-here', tasks: [{ ...x, task: t }] }, KEY, ctx()).asks[0];
    return a ? [a.permission, a.mode.value] : null;
  };
  eq([otherAsk('claude', 'bypassPermissions'), otherAsk('opencode', 'unasked'), otherAsk('opencode', 'asks'), otherAsk('antigravity', 'mode=auto skip=1'),
    otherAsk('codex', 'approval=never sandbox=dangerFullAccess reviewer=user'), otherAsk('codex', 'approval=untrusted sandbox=readOnly reviewer=user'), otherAsk('claude', 'odd')],
  [['Bypass permissions', ''], ["OpenCode's permission prompts off", ''], ["OpenCode's permission prompts on", ''], ['Auto, agy started with --dangerously-skip-permissions', ''],
    ['Full access', ''], ['approval untrusted, sandbox readOnly', ''], ['odd', '']],
  'another conversation\'s kept mode in its agent\'s words, not the words Agent Tower keeps it in; words that name no mode as they are');
  eq([changed.made, changed.by, changed.revision, changed.schedule, changed.catchUp, changed.whenClosed, changed.expires, changed.permission, changed.mode, changed.next.length],
    ['changed', { title: 'Release notes', self: false }, 3, 'Every 2 hours', false, false, '', '', { value: '', skip: false }, 3], 'a task a model changed, approved for the revision it is at now');
  /* What a kept permission mode stands for in each agent's mode menu (src/schedules/permission.js optionOf). */
  const M = require(path.join(root, 'src', 'schedules', 'permission.js'));
  eq([M.optionOf('claude', 'bypassPermissions'), M.optionOf('claude', 'odd'), M.optionOf('opencode', 'unasked'), M.optionOf('opencode', 'asks'),
    M.optionOf('antigravity', 'mode=default skip=0'), M.optionOf('antigravity', 'mode=accept-edits skip=1'), M.optionOf('antigravity', 'mode=yolo skip=0'),
    M.optionOf('codex', 'approval=on-request sandbox=workspaceWrite reviewer=user'), M.optionOf('codex', 'approval=on-request sandbox=workspaceWrite reviewer=auto_review'),
    M.optionOf('codex', 'approval=never sandbox=dangerFullAccess reviewer=user'), M.optionOf('codex', 'approval=untrusted sandbox=readOnly reviewer=user'), M.optionOf('gemini', 'x')],
  [{ value: 'bypassPermissions', skip: false }, { value: '', skip: false }, { value: 'unasked', skip: false }, { value: '', skip: false },
    { value: 'default', skip: false }, { value: 'accept-edits', skip: true }, { value: '', skip: false },
    { value: 'ask', skip: false }, { value: 'auto-review', skip: false }, { value: 'full-access', skip: false }, { value: '', skip: false }, { value: '', skip: false }],
  "a kept mode stands for its mode menu's value: Claude Code's mode, OpenCode's prompts off, agy's mode and whether agy skips its permissions, "
    + "the Codex mode whose settings they are; none for words no one mode has");
  eq(P.pageOf({ tasks: [list().tasks[6]].map((x) => ({ ...x, task: { ...x.task, machine: 'm-other' } })) }, KEY, ctx()).asks, [], 'one of another machine is not asked about here');

  eq([P.scheduleText({ type: 'cron', cron: '7 * * * *' }), P.scheduleText({ type: 'cron', cron: '3 9 * * *' }), P.scheduleText({ type: 'cron', cron: '3 9 * * 1' }),
    P.scheduleText({ type: 'cron', cron: '*/5 9-17 * * 1-5' }), P.scheduleText({ type: 'every', minutes: 1 }), P.scheduleText({ type: 'every', minutes: 30 }),
    P.scheduleText({ type: 'every', minutes: 60 }), P.scheduleText({ type: 'at', at: '2026-12-21T09:03' }, NY, NOW)],
  ['Every hour at :07', 'Every day at 09:03', 'Every Monday at 09:03', 'cron */5 9-17 * * 1-5', 'Every minute', 'Every 30 minutes', 'Every hour', 'Once, Mon, Dec 21, 09:03 EST'],
  'the schedule in words, a cron line it has no words for as written');
  /* When names the zone once: after the words of a schedule that repeats, in the time of one that runs once. */
  eq([P.whenText({ type: 'cron', cron: '3 9 * * 1-5' }, NY, NOW), P.whenText({ type: 'every', minutes: 30 }, 'UTC', NOW), P.whenText({ type: 'at', at: '2026-12-21T09:03' }, NY, NOW),
    P.whenText({ type: 'at', at: '2026-12-21T09:03' }, 'UTC', NOW)],
  ['Weekdays at 09:03 (America/New_York)', 'Every 30 minutes (UTC)', 'Once, Mon, Dec 21, 09:03 EST', 'Once, Mon, Dec 21, 09:03 UTC'],
  'When: the zone in brackets after the words of a schedule that repeats; a one-time task\'s time names its zone, and no brackets follow');
  const onceAsk = (() => {
    const x = list().tasks[6];
    return P.pageOf({ machine: 'm-here', tasks: [{ ...x, task: { ...x.task, schedule: { type: 'at', at: '2026-12-21T09:03' } } }] }, KEY, ctx()).asks[0];
  })();
  eq(onceAsk && [onceAsk.schedule, onceAsk.zone, onceAsk.next, onceAsk.localZone], ['Once, Mon, Dec 21, 09:03 EST', '', ['Mon, Dec 21, 09:03 EST'], LA],
    'the card of a one-time task gets no zone to write after its time, which names it; its next run and the reader\'s zone as before');

  /* ── The window's part ── */
  fake.fresh(root);
  const { vscode, control } = fake.create();
  const panels = [];
  vscode.window.createWebviewPanel = (type, title) => { const p = { type, title, webview: { html: '', cspSource: 'x', postMessage() {}, onDidReceiveMessage() {} }, reveal() {}, onDidDispose() {}, dispose() {} }; panels.push(p); return p; };
  const undo = fake.install(vscode);
  const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
  control.state.config['agentTower.chat.scheduledTasks'] = true;
  const asked = [], notes = new Set();
  let tasks = list().tasks;
  const link = () => ({
    running: async () => true,
    module: async (name, args) => {
      asked.push([name.replace(/^schedules\./, ''), args]);
      const op = name.replace(/^schedules\./, '');
      if (op === 'list') return { machine: 'm-here', tasks: JSON.parse(JSON.stringify(tasks)) };
      if (op === 'approve' || op === 'reject') return args.revision === 1 ? { state: { status: op === 'approve' ? 'active' : 'cancelled' } } : { conflict: 1 };
      return { state: {} };
    },
    onConnect: () => ({ dispose() {} }),
    onModuleEvent: (fn) => { notes.add(fn); return { dispose: () => notes.delete(fn) }; },
    dispose() {},
  });
  let trusted = true;
  const rows = [{ sourceId: 'claude-code', sessionId: 'conv-here', title: 'Budget desk', cwd: '/w/budget', label: 'Claude Code' },
    { sourceId: 'codex', sessionId: 'conv-other', title: 'Release notes', cwd: '/w/budget', label: 'Codex' }];
  const w = W.create({ vscode, context: { globalState: fake.memento() }, say: () => {}, trusted: () => trusted, folders: () => ['/w/budget'], rows: () => rows, others: () => [],
    front: () => ({ sourceId: 'codex', sessionId: 'conv-other' }), link, base: tmp('sched-page'), now: () => NOW, machine: 'm-here', stopped: () => false, pollMs: 3600e3,
    readerZone: () => LA });
  let told = 0;
  const sub = w.page.onDidChange(() => { told++; });
  await wait(40);
  eq([w.page.of(KEY).on, w.page.of(KEY).tasks.map((t) => t.name).slice(0, 2), w.page.of(KEY).asks.map((a) => a.id), told > 0],
    [true, ['Morning triage', 'Changed by the model'], ['a8a8a8a8a8a8', 'a7a7a7a7a7a7'], true], 'the window gives a page its conversation\'s tasks and asks, and says when it has read them');
  eq(w.page.of('claude:nobody'), { on: true, tasks: [], asks: [] }, 'a conversation no task sends to has none');

  const n = told;
  tasks = tasks.map((x) => (x.task.id === 'a1a1a1a1a1a1' ? { ...x, task: { ...x.task, name: 'Triage, renamed' } } : x));
  for (const fn of [...notes]) fn('schedules.changed', { id: 'a1a1a1a1a1a1' });
  await wait(40);
  eq([told > n, w.page.of(KEY).tasks[0].name], [true, 'Triage, renamed'], 'schedules.changed reads the list again and the pages are told');

  const from = asked.length;
  eq(await w.page.act('a1a1a1a1a1a1', 'pause'), true);
  await w.page.act('a2a2a2a2a2a2', 'resume');
  await w.page.act('a1a1a1a1a1a1', 'run');
  let asks = 0;
  control.answer('Delete the scheduled task "Paused by me"?', () => (asks++ ? 'Delete' : undefined));
  await w.page.act('a2a2a2a2a2a2', 'remove');
  await w.page.act('a2a2a2a2a2a2', 'remove');
  eq(await w.page.act('a7a7a7a7a7a7', 'approve', 1), true, 'Approve is done');
  await w.page.act('a8a8a8a8a8a8', 'reject', 1);
  eq(await w.page.act('a8a8a8a8a8a8', 'approve', 3), false, 'an answer for a revision the task is no longer at is not done');
  eq(await w.page.act('a1a1a1a1a1a1', 'explode'), false, 'nor is a button that does not exist');
  eq(await w.page.act('a7a7a7a7a7a7', 'approve', 'one'), false, 'nor an answer without a revision');
  eq(asked.slice(from).filter((a) => a[0] !== 'list'), [['pause', { id: 'a1a1a1a1a1a1' }], ['resume', { id: 'a2a2a2a2a2a2' }], ['runNow', { id: 'a1a1a1a1a1a1' }],
    ['delete', { id: 'a2a2a2a2a2a2' }], ['approve', { id: 'a7a7a7a7a7a7', revision: 1 }], ['reject', { id: 'a8a8a8a8a8a8', revision: 1 }], ['approve', { id: 'a8a8a8a8a8a8', revision: 3 }]],
  'each button sends the request the view sends for it, Delete once confirmed, Approve and Reject with the revision the card showed');
  eq(control.state.said.filter((x) => /Delete the scheduled task/.test(x.message)).map((x) => x.buttons), [['Delete'], ['Delete']], 'Delete asks first each time, and a dialog closed without Delete deletes nothing');
  eq(control.state.said.some((x) => x.kind === 'warning' && /"Changed by the model" was not approved: it changed after its card was drawn/.test(x.message)), true,
    'an answer that came too late says so');

  await w.page.act('a1a1a1a1a1a1', 'edit');
  eq(panels.map((p) => p.title), ['Edit "Triage, renamed"'], 'Edit opens the task\'s form');
  w.page.schedule(KEY);
  const form = panels[panels.length - 1];
  eq([form.title, /<option value="claude-code\nconv-here" selected>/.test(form.webview.html), /<option value="codex\nconv-other" selected>/.test(form.webview.html)],
    ['New Scheduled Task', true, false], 'Schedule a task for this conversation opens the form with that conversation chosen, not the one in front');

  trusted = false;
  const m = asked.length;
  eq(await w.page.act('a7a7a7a7a7a7', 'approve', 1), false);
  await w.page.act('a1a1a1a1a1a1', 'pause');
  eq(asked.slice(m).filter((a) => a[0] !== 'list'), [], 'an untrusted window changes nothing');
  trusted = true;

  const k = told;
  control.state.config['agentTower.chat.scheduledTasks'] = false;
  control.changeConfig(['agentTower.chat.scheduledTasks']);
  await wait(20);
  eq([w.page.of(KEY), told > k], [{ on: false, tasks: [], asks: [] }, true], 'turned off, the pages are told and show nothing');
  eq(await w.page.act('a1a1a1a1a1a1', 'pause'), false, 'and no button does anything');
  sub.dispose();
  w.dispose();
  undo();
  fake.fresh(root);
};
