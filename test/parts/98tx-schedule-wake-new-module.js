// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Command tasks that wake a new conversation each time, in the host's module of the scheduled tasks
 * (src/agent-host/schedules.js), in a host started in this process with a window connected, stand-ins for the commands
 * and for the dispatch: such a task is held to what a task that starts new conversations is, its new conversation's
 * folder trusted and a mode that runs every tool unasked confirmed, while the task's own folder stays its command's; a
 * change that makes it start them elsewhere, or start them at all, is held so again and takes the mode its next one
 * finds; the first failure no longer sent for being the same is told in a window, naming a new conversation.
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

  const base = tmp('host-wake-new');
  const project = tmp('wake-new-project');
  const notes = tmp('wake-new-notes');
  const other = tmp('wake-new-other');
  const d = dirs(base);
  const runs = [];
  const commands = { run: (task, run) => new Promise((resolve) => runs.push({ id: task.id, run, end: resolve })), adopt: async () => ({ outcome: 'unknown', reason: 'keeper-gone: x' }), stop: () => '', sweep: () => {} };
  const real = (p) => fs.realpathSync(p);
  const trustOf = (p) => ([project, notes].some((x) => p.startsWith(x)) ? { state: 'trusted', of: real(p), realPath: real(p) } : { state: 'unknown', of: '' });
  let started = 0;
  const dispatch = async (task, run) => {
    const key = `claude:n-${++started}`;
    if (run.onConversation) run.onConversation(key);
    if (run.onHanding && run.onHanding() === false) return { outcome: 'skipped', reason: 'host-stopped: x', conversationKey: key };
    if (run.onSubmitted) run.onSubmitted();
    return { outcome: 'done', reason: null, summary: 'Seen.', conversationKey: key };
  };
  const factory = schedules.create({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, log: () => {}, commands, trustOf, dispatch, settleMs: 50, pollMs: 50, askMs: 50 });
  const host = createHost({ d, version: 't', log: () => {}, idleHostMs: 60000, makeBackend: () => null, modules: [(api) => factory(api)] });
  eq(await host.listen(), { listening: true }, 'the host listens');
  const notices = [];
  const actions = { notice: async (args) => { notices.push(args); return { outcome: 'shown' }; } };
  const w = remote.connectWindow({ dirs: d, version: 't', reconnectMs: 100, actions });
  eq(await w.running(), true, 'a window connects');
  fs.mkdirSync(path.join(base, 'schedules', 'tasks'), { recursive: true, mode: 0o700 });
  writeJson(path.join(base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true, commands: true, newConversations: true });

  const fresh = (over = {}) => Object.assign({ kind: 'new', engine: 'claude', cwd: notes, settings: { model: '', effort: '', permissionMode: '' } }, over);
  const task = (over = {}) => Object.assign({ kind: 'command', name: 'Build check', command: { line: './check.sh', cwd: project, timeoutMinutes: 30 }, target: fresh(), wake: { when: 'failure' },
    prompt: 'Look at the build.', schedule: { type: 'every', minutes: 60 }, tz: 'UTC' }, over);
  const rowOf = async (id) => (await w.module('schedules.list', {})).tasks.find((x) => x.task.id === id);
  const why = (r) => String((r && r.refused) || '').split(':')[0];

  /* ── Held to what a new conversation is ── */
  eq(why(await w.module('schedules.create', { task: task({ target: fresh({ cwd: other }) }) })), 'untrusted', 'one whose new conversations would work in a folder VS Code has not trusted is refused');
  const unasked = fresh({ settings: { model: '', effort: '', permissionMode: 'bypassPermissions' } });
  eq(why(await w.module('schedules.create', { task: task({ target: unasked }) })), 'unasked-unconfirmed', 'one whose new conversations would run every tool without asking waits for the user to confirm it');
  const sure = await w.module('schedules.create', { task: task({ target: unasked, permission: { recorded: 'default', unasked: true } }) });
  eq([typeof sure.id, (await rowOf(sure.id)).task.permission], ['string', { recorded: '', unasked: true }], 'confirmed, it is made, with no mode recorded for its first conversation to find');
  const made = await w.module('schedules.create', { task: task() });
  const t = (await rowOf(made.id)).task;
  eq([t.needs, t.target.cwd, t.trust && t.trust.realPath, t.permission], [['wake-new'], notes, real(project), { recorded: '' }],
    'made, its new conversations work in their folder, while the task\'s own folder, which its runs hold it to, is its command\'s');

  /* ── Changed ── */
  eq(why(await w.module('schedules.update', { id: made.id, revision: 1, patch: { target: fresh({ cwd: other }) } })), 'untrusted', 'changed to start them in a folder not trusted, it is refused');
  const conv = { kind: 'conversation', key: 'claude:c-1', engine: 'claude', sessionId: 'c-1', cwd: project, title: 'Build triage' };
  const was = await w.module('schedules.create', { task: task({ name: 'Was', target: conv, permission: { recorded: 'default' } }) });
  eq((await rowOf(was.id)).task.permission, { recorded: 'default' }, 'one that wakes an existing conversation keeps that conversation\'s mode');
  const moved = await w.module('schedules.update', { id: was.id, revision: 1, patch: { target: fresh() } });
  eq([moved.revision, (await rowOf(was.id)).task.permission, (await rowOf(was.id)).task.needs], [2, { recorded: '' }, ['wake-new']],
    'changed to wake a new conversation each time, it takes the mode its next one finds, not the old conversation\'s');
  eq(why(await w.module('schedules.update', { id: was.id, revision: 2, patch: { target: unasked } })), 'unasked-unconfirmed', 'and changed so that they would run every tool unasked, it waits for the user\'s confirmation');

  /* ── Told in a window ── */
  const runOnce = async (id, result) => {
    const n = runs.length;
    await w.module('schedules.runNow', { id });
    await until(() => runs.length > n);
    runs[runs.length - 1].end(result);
    await until(async () => !(await rowOf(id)).running);
    await wait(80);
  };
  const failed = { outcome: 'failed', reason: 'exit: code 3', summary: 'boom', command: { exitCode: 3, tail: 'boom\n', news: true, log: '/l.log', bytes: 5 } };
  for (let i = 0; i < 4; i++) await runOnce(made.id, failed);
  await until(() => notices.length > 0);
  await wait(100);
  const row = await rowOf(made.id);
  eq([notices.length, notices[0].text, row.lastRuns.filter((r) => r.conversationKey).length, row.state.wakeStarted], [1, `Scheduled task #${row.number} "Build check" failed again with the same result, so it no longer wakes a new conversation until the result changes.`, 3,
    ['claude:n-1', 'claude:n-2', 'claude:n-3']], 'three wakes started three conversations; the first failure no longer sent for being the same is told once, naming a new conversation');

  w.dispose();
  await host.close({});
};
