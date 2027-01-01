// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Command tasks that wake an existing conversation, in the host's module of the scheduled tasks
 * (src/agent-host/schedules.js), in a host started in this process with a window connected, stand-ins for the commands
 * and for the dispatch: one waking a conversation that runs every tool without asking is made only with the user's
 * confirmation, keeping that mode; a result given up, and the first failure no longer sent for being the same, are told
 * in a window once; a wake that waited for a turn is tried again once the turn has ended and settled, and one that
 * waited for a window once another window connects; the model of the conversation it wakes sees it listed as a task
 * that runs a command, with its condition.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const schedules = H('schedules.js');
  const { writeJson } = require(path.join(root, 'src', 'schedules', 'store.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const base = tmp('host-wake');
  const trusted = tmp('wake-trusted');
  const d = dirs(base);
  const runs = [];
  const commands = { run: (task, run) => new Promise((resolve) => runs.push({ id: task.id, run, end: resolve })), adopt: async () => ({ outcome: 'unknown', reason: 'keeper-gone: x' }), stop: () => '', sweep: () => {} };
  const trustOf = (p) => (p.startsWith(trusted) ? { state: 'trusted', of: fs.realpathSync(trusted), realPath: fs.realpathSync(trusted) } : { state: 'unknown', of: '' });
  /* The dispatch answers as `answers` says, 'sent' once they run out. */
  const answers = [], calls = [];
  const dispatch = async (task, run) => {
    calls.push({ task, run, at: Date.now() });
    const a = answers.length ? answers.shift() : 'sent';
    if (a !== 'sent') return a;
    if (run.onHanding && run.onHanding() === false) return { outcome: 'skipped', reason: 'host-stopped: x' };
    if (run.onSubmitted) run.onSubmitted();
    return { outcome: 'done', reason: null, summary: 'Seen.', conversationKey: task.target.key };
  };
  const factory = schedules.create({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, log: () => {}, commands, trustOf, dispatch, settleMs: 50, pollMs: 50, askMs: 50 });
  const host = createHost({ d, version: 't', log: () => {}, idleHostMs: 60000, makeBackend: () => null, modules: [(api) => factory(api)] });
  eq(await host.listen(), { listening: true }, 'the host listens');
  const notices = [];
  const actions = { notice: async (args) => { notices.push(args); return { outcome: 'shown' }; } };
  const w = remote.connectWindow({ dirs: d, version: 't', reconnectMs: 100, actions });
  eq(await w.running(), true, 'a window connects');
  fs.mkdirSync(path.join(base, 'schedules', 'tasks'), { recursive: true, mode: 0o700 });
  writeJson(path.join(base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true, commands: true });

  const target = { kind: 'conversation', key: 'claude:c-1', engine: 'claude', sessionId: 'c-1', cwd: trusted, title: 'Build triage' };
  const task = (over = {}) => Object.assign({ kind: 'command', name: 'Build check', command: { line: './check.sh', cwd: trusted, timeoutMinutes: 30 }, target, wake: { when: 'failure' },
    prompt: 'Look at the build.', schedule: { type: 'every', minutes: 60 }, tz: 'UTC' }, over);

  /* ── A conversation that runs every tool without asking ── */
  const no = await w.module('schedules.create', { task: task({ permission: { recorded: 'bypassPermissions' } }) });
  eq((no.refused || '').split(':')[0], 'unasked-unconfirmed', 'one waking a conversation that runs every tool without asking is refused until the user confirms it');
  const yes = await w.module('schedules.create', { task: task({ permission: { recorded: 'bypassPermissions', unasked: true } }) });
  const listed = await w.module('schedules.list', {});
  const row = listed.tasks.find((x) => x.task.id === yes.id);
  eq([row.task.permission, row.task.needs, listed.wakes], [{ recorded: 'bypassPermissions', unasked: true }, ['wake-conversation'], ['none', 'conversation', 'new']], 'confirmed, it is made, keeping the mode and the confirmation');
  await w.module('schedules.delete', { id: yes.id });
  const plain = await w.module('schedules.create', { task: task() });
  eq((await w.module('schedules.list', {})).tasks.find((x) => x.task.id === plain.id).task.permission, { recorded: '' }, 'one whose mode cannot be read now keeps none, for its first wake to find');
  const { shownTask } = H('schedule-requests.js');
  const shown = shownTask((await w.module('schedules.list', {})).tasks.find((x) => x.task.id === plain.id), 'claude:c-1');
  eq([shown.kind, shown.wakeWhen, shown.sendsTo, shown.prompt], ['command', 'failure', 'this conversation', 'Look at the build.'],
    'to the model of the conversation it wakes, it is listed as a task that runs a command, with its condition and the message its result comes after');

  const runOnce = async (id, result) => {
    const n = runs.length;
    await w.module('schedules.runNow', { id });
    await until(() => runs.length > n);
    runs[runs.length - 1].end(result);
    await until(async () => !(await w.module('schedules.list', {})).tasks.find((x) => x.task.id === id).running);
    await wait(80);
  };
  const failed = (code, tail = 'boom\n') => ({ outcome: 'failed', reason: `exit: code ${code}`, summary: 'boom', command: { exitCode: code, tail, news: true, log: '/l.log', bytes: 5 } });
  const wakeOf = async (id, i = 0) => ((await w.module('schedules.list', {})).tasks.find((x) => x.task.id === id).lastRuns[i] || {}).wake || {};

  /* ── Told in a window ── */
  answers.push({ outcome: 'skipped', reason: 'target-gone: its conversation was archived' });
  await runOnce(plain.id, failed(2));
  await until(() => notices.length > 0);
  eq([notices.length, notices[0].text], [1, 'The result of scheduled task #1 "Build check" did not reach "Build triage": its conversation was archived. The task keeps running; edit it to wake another conversation.'],
    'a result given up is told in a window');
  eq((await w.module('schedules.list', {})).tasks.find((x) => x.task.id === plain.id).state.status, 'active', 'its conversation gone, the task keeps running');
  for (let i = 0; i < 4; i++) await runOnce(plain.id, failed(3));
  await until(() => notices.length > 1);
  await wait(100);
  eq([notices.length, notices[1].text], [2, 'Scheduled task #1 "Build check" failed again with the same result, so it no longer wakes "Build triage" until the result changes.'],
    'the first failure no longer sent for being the same is told once');
  eq((await wakeOf(plain.id)).state, 'suppressed', 'and its run says so');

  /* ── Tried again after a turn, and when a window connects ── */
  const other = await w.module('schedules.create', { task: task({ name: 'Other', wake: { when: 'always' } }) });
  answers.push({ outcome: 'skipped', reason: 'turn-running: its conversation is in a turn' });
  const before = calls.length;
  await runOnce(other.id, { outcome: 'done', reason: null, summary: '', command: { exitCode: 0, tail: '', news: false, log: '/l.log' } });
  await until(async () => (await wakeOf(other.id)).state === 'sent', 3000);
  eq([(await wakeOf(other.id)).state, calls.length - before], ['sent', 2], 'a wake that waited for a turn goes once the turn has ended and settled, not a minute later');
  answers.push({ outcome: 'skipped', reason: 'no-window: Antigravity cannot continue a conversation while no VS Code window is open' });
  await runOnce(other.id, { outcome: 'done', reason: null, summary: '', command: { exitCode: 0, tail: '', news: false, log: '/l.log' } });
  eq((await wakeOf(other.id)).state, 'pending', 'one that waits for a window is pending');
  const w2 = remote.connectWindow({ dirs: d, version: 't', reconnectMs: 100, actions });
  await w2.running();
  await until(async () => (await wakeOf(other.id)).state === 'sent', 3000);
  eq((await wakeOf(other.id)).state, 'sent', 'and goes once another window connects');

  w2.dispose(); w.dispose();
  await host.close({});
};
