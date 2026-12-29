// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The format numbers of a task that runs a command (src/schedules/format.js, store.js): its definition, state, run
 * records, lists of conversations and the lines it pushes into its history are written in format 2, so that a build
 * that reads format 1 only shows them and never runs one as a prompt task; a prompt task's files stay in format 1, and
 * so does the windows' switch (src/scheduled-tasks/enabled.js), which a build that reads format 1 must still read. A
 * need (`needs`) this build does not know leaves a task read-only, as a newer format does. The switch carries whether
 * command tasks run (`commands`), off when a window of an earlier build left it out.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp }) => {
  const S = (f) => require(path.join(__dirname, '..', '..', 'src', 'schedules', f));
  const format = S('format.js');
  const { createStore, readJson } = S('store.js');
  const enabled = require(path.join(__dirname, '..', '..', 'src', 'scheduled-tasks', 'enabled.js'));

  eq([format.FORMAT, format.BASE_FORMAT, format.COMMAND_FORMAT], [2, 1, 2], 'this build reads format 2, writes prompt tasks in 1 and command tasks in 2');
  eq([format.formatOf({ kind: 'command' }), format.formatOf({ kind: 'prompt' }), format.formatOf({}), format.formatOf(null)], [2, 1, 1, 1], 'the format a task\'s files are written in');
  eq([format.tooNew({ format: 2 }), format.tooNew({ format: 3 })], [false, true], 'format 2 is understood here, 3 is not');
  eq([format.unknownNeeds({ needs: ['wake-later'] }), format.unknownNeeds({ needs: ['wake-conversation'] }), format.unknownNeeds({ needs: ['wake-new'] }), format.unknownNeeds({ needs: [] }), format.unknownNeeds({}), format.unknownNeeds({ needs: 'x' })],
    [['wake-later'], [], [], [], [], ['x']], 'a need this build does not know is named, waking an existing conversation or a new one is known; needs that are not a list are not understood');

  const base = tmp('cmd-format');
  const store = createStore({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: () => 1000 });
  store.ready();
  const cmd = { id: 'c0c0c0c0c0c0', kind: 'command', revision: 1, name: 'Check', command: { line: 'true', cwd: '/w', timeoutMinutes: 30, origin: 'user' }, target: { kind: 'none' } };
  const prm = { id: 'a1a1a1a1a1a1', revision: 1, name: 'Ask', prompt: 'Hello', target: { kind: 'conversation', key: 'claude:x', engine: 'claude', sessionId: 'x', cwd: '/w' } };
  store.putTask(cmd);
  store.putTask(prm);
  store.putState(cmd.id, { status: 'active' });
  store.putState(prm.id, { status: 'active' });
  store.putRun(cmd.id, 5, 1, { runId: `${cmd.id}-5`, slot: 5, outcome: 'done', endedAt: 9 });
  store.putRun(prm.id, 5, 1, { runId: `${prm.id}-5`, slot: 5, outcome: 'done', endedAt: 9 });
  const fmt = (f) => (readJson(f) || {}).format;
  eq([fmt(store.paths.fileOf(cmd.id)), fmt(store.paths.stateOf(cmd.id)), fmt(path.join(store.paths.runsOf(cmd.id), '5-1.json'))], [2, 2, 2], 'a command task\'s definition, state and records are format 2');
  eq([fmt(store.paths.fileOf(prm.id)), fmt(store.paths.stateOf(prm.id)), fmt(path.join(store.paths.runsOf(prm.id), '5-1.json'))], [1, 1, 1], 'a prompt task\'s stay format 1');
  store.putArchive(cmd.id, ['claude:k']);
  store.putTemps(cmd.id, [{ key: 'claude:t' }]);
  eq([fmt(store.paths.archiveOf(cmd.id)), fmt(store.paths.tempsOf(cmd.id))], [2, 2], 'and so are its lists of conversations');

  /* Pushed out to the history, a line carries the task's format. */
  for (let i = 2; i <= 3; i++) store.putRun(cmd.id, 5 + i, 1, { runId: `${cmd.id}-${5 + i}`, slot: 5 + i, outcome: 'done', endedAt: 9 + i });
  store.prune(cmd.id, 1);
  const hist = store.paths.historyOf(cmd.id);
  const lines = fs.readdirSync(hist).flatMap((n) => fs.readFileSync(path.join(hist, n), 'utf8').trim().split('\n')).map((l) => JSON.parse(l));
  eq([lines.length, lines.every((l) => l.f === 2)], [2, true], 'a command task\'s history lines carry format 2');

  /* The windows' switch stays format 1, with `commands`. */
  enabled.write(true, { base, now: 5, commands: true });
  const sw = readJson(path.join(base, 'schedules', 'enabled.json'));
  eq([sw.format, sw.commands, store.enabled().commands], [1, true, true], 'the switch is written in format 1 and says that command tasks run');
  enabled.write(true, { base, now: 6, commands: false });
  eq([store.enabled().commands, enabled.read(base).commands], [false, false], 'turned off, they do not');
  fs.writeFileSync(path.join(base, 'schedules', 'enabled.json'), JSON.stringify({ format: 1, writer: {}, enabled: true }));
  eq(store.enabled().commands, false, 'a switch without it, as an earlier build writes it, leaves them off');

  /* A task with a need this build does not know is shown and left alone, as one of a newer format is. */
  {
    const { createScheduler } = S('scheduler.js');
    const b2 = tmp('cmd-needs');
    const st2 = createStore({ base: b2, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: () => 1000 });
    st2.ready();
    enabled.write(true, { base: b2, now: 5, commands: true });
    const sched = createScheduler({ store: st2, now: () => 1000, timers: { setTimeout: () => 0, clearTimeout: () => {} }, machine: 'm1', machineLabel: 'm', log: () => {} });
    const t = { id: 'b2b2b2b2b2b2', revision: 1, name: 'Later', prompt: 'Hi', needs: ['wake-in-a-way-to-come'], machine: 'm1', createdBy: { kind: 'user' },
      approval: { state: 'approved', revision: 1, at: 1 }, target: { kind: 'conversation', key: 'claude:x', engine: 'claude', sessionId: 'x', cwd: '/w' }, schedule: { type: 'every', minutes: 10 }, tz: 'UTC', createdAt: 1 };
    st2.putTask(t);
    const item = sched.list({}).tasks.find((x) => x.task.id === t.id);
    eq([item.readOnly, item.number, sched.pause({ id: t.id }).refused ? 'refused' : 'paused'], ['format-newer', 0, 'refused'], 'a need not known here makes the task read-only: not numbered, not changed');
  }
};
