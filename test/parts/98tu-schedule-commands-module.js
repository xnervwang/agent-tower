// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tasks that run a command in the host's module of the scheduled tasks (src/agent-host/schedules.js), in a host started
 * in this process with a window connected and a stand-in for the commands: one is made only in a folder the windows
 * trust, keeping that folder's real path; the list says the kinds this host makes; a failure that wakes nobody is told
 * to the user in one window once, after a run that did not fail, and marked as told; a stop of one run and of every
 * one; the user's delete of a task whose command runs stops it first.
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

  const base = tmp('host-cmd');
  const trusted = tmp('cmd-trusted');
  const d = dirs(base);
  const runs = [], stops = [];
  const commands = {
    run: (task, run) => new Promise((resolve) => runs.push({ id: task.id, run, end: resolve })),
    adopt: async () => ({ outcome: 'unknown', reason: 'keeper-gone: x' }),
    stop: (id, reason) => {
      stops.push([id, reason]);
      const r = runs.find((x) => x.id === id && !x.ended);
      if (!r) return '';
      r.ended = true;
      setTimeout(() => r.end({ outcome: 'failed', reason: `stopped: ${reason}`, summary: '', command: { stopped: reason } }), 30);
      return r.run.runId;
    },
    sweep: () => {},
  };
  const trustOf = (p) => (p.startsWith(trusted) ? { state: 'trusted', of: fs.realpathSync(trusted), realPath: fs.realpathSync(trusted) } : { state: 'unknown', of: '' });
  let part = null;
  const factory = schedules.create({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, log: () => {}, commands, trustOf });
  const host = createHost({ d, version: 't', log: () => {}, idleHostMs: 60000, makeBackend: () => null, modules: [(api) => { part = factory(api); return part; }] });
  eq(await host.listen(), { listening: true }, 'the host listens');
  const notices = [];
  const w = remote.connectWindow({ dirs: d, version: 't', reconnectMs: 100, actions: { notice: async (args) => { notices.push(args); return { outcome: 'shown' }; } } });
  eq(await w.running(), true, 'a window connects');
  fs.mkdirSync(path.join(base, 'schedules', 'tasks'), { recursive: true, mode: 0o700 });
  writeJson(path.join(base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true, commands: true });

  const task = (cwd) => ({ kind: 'command', name: 'Build check', command: { line: './check.sh', cwd, timeoutMinutes: 30 }, schedule: { type: 'every', minutes: 60 }, tz: 'UTC' });
  const no = await w.module('schedules.create', { task: task(tmp('cmd-untrusted')) });
  eq(no.refused.split(':')[0], 'untrusted', 'a command is not made in a folder the windows have not trusted');
  const made = await w.module('schedules.create', { task: task(trusted) });
  const listed = await w.module('schedules.list', {});
  const row = listed.tasks.find((x) => x.task.id === made.id);
  eq([row.task.kind, row.task.trust.trusted, row.task.trust.realPath, listed.kinds, listed.commands], ['command', true, fs.realpathSync(trusted), ['prompt', 'command'], true],
    'in a trusted folder it is made, keeping the folder\'s real path; the list says this host makes commands, and that they run');

  /* ── Failures told in a window ── */
  const runOnce = async (result) => {
    const n = runs.length;
    await w.module('schedules.runNow', { id: made.id });
    await until(() => runs.length > n);
    runs[runs.length - 1].ended = true;
    runs[runs.length - 1].end(result);
    await until(async () => !(await w.module('schedules.list', {})).tasks.find((x) => x.task.id === made.id).running);
    await wait(60);
  };
  await runOnce({ outcome: 'done', reason: null, summary: 'fine', command: { exitCode: 0 } });
  eq(notices.length, 0, 'a run that is done tells nothing');
  await runOnce({ outcome: 'failed', reason: 'exit: code 2', summary: 'boom', command: { exitCode: 2, log: '/l.log' } });
  await until(() => notices.length > 0);
  eq([notices.length, notices[0].text, notices[0].log, notices[0].taskId], [1, 'Scheduled task #1 "Build check" failed: exit code 2.', '/l.log', made.id], 'a failure after a run that did not fail is told in a window');
  await until(async () => (await w.module('schedules.list', {})).tasks.find((x) => x.task.id === made.id).lastRuns[0].told === true);
  await runOnce({ outcome: 'timeout', reason: 'timeout: the command ran longer than 30 minutes and was stopped', summary: '', command: {} });
  eq(notices.length, 1, 'a failure after a failure is not told again');
  await runOnce({ outcome: 'done', reason: null, summary: '', command: { exitCode: 0 } });
  await runOnce({ outcome: 'failed', reason: 'not-found: exit code 127', summary: '', command: {} });
  await until(() => notices.length > 1);
  eq(notices[1].text, 'Scheduled task #1 "Build check" failed: exit code 127.', 'after a run that is done, the next failure is told again');

  /* ── Stops and the delete ── */
  await w.module('schedules.runNow', { id: made.id });
  await until(() => runs.some((x) => !x.ended));
  eq((await w.module('schedules.stopRun', { id: made.id })).stopping.startsWith(`${made.id}-`), true, 'schedules.stopRun asks the run under way to stop');
  await until(async () => !(await w.module('schedules.list', {})).tasks.find((x) => x.task.id === made.id).running);
  await w.module('schedules.runNow', { id: made.id });
  await until(() => runs.some((x) => !x.ended));
  eq(await w.module('schedules.stopCommands', { reason: 'user-stop' }), { stopping: 1, settled: true }, 'schedules.stopCommands stops every one and waits for them');
  await w.module('schedules.runNow', { id: made.id });
  await until(() => runs.some((x) => !x.ended));
  eq((await w.module('schedules.delete', { id: made.id })).deleted, true, 'a task whose command runs is deleted');
  eq([stops.map((x) => x[1]), fs.existsSync(path.join(base, 'schedules', 'tasks', `${made.id}.json`))], [['stop-run', 'user-stop', 'delete'], false], 'once its command was asked to stop');

  w.dispose();
  await host.close({});
};
