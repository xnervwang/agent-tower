// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window's side of the entry that starts the host with VS Code closed (src/scheduled-tasks/window.js, view.js,
 * summary.js) on macOS and Windows, as on Linux: the first task that runs with VS Code closed asks once, the question
 * naming that system's entry and saying that tasks there run only once the user has logged in; an answer is kept and
 * the entry made as it says; the view's toggle button Run While Closed says in its hover text when the system starts the
 * host, and the summary names the entry, as they are on that system. The entry is the stand-in table of autostart.js fake(); the editor is test/fake-vscode.js.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
  const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
  const S = require(path.join(root, 'src', 'scheduled-tasks', 'summary.js'));
  const A = require(path.join(root, 'src', 'agent-host', 'autostart.js'));
  const dirsOf = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const settle = () => wait(40);

  eq([W.askTextOf('linux'), W.askTextOf('freebsd')], [W.ASK_TEXT, W.ASK_TEXT], 'on Linux and the other Unix systems the question is the crontab one');
  eq(W.askTextOf('darwin'), 'Scheduled tasks can run while VS Code is closed. For that, Agent Tower adds a LaunchAgent that starts its background process '
    + 'when you log in and every minute; it goes once no task needs it or Agent Tower is uninstalled. On macOS tasks run only once '
    + 'you have logged in, with or without VS Code open. Without it, tasks run only while VS Code is open.', 'on macOS it names the LaunchAgent and says tasks run only once the user has logged in');
  eq(W.askTextOf('win32'), 'Scheduled tasks can run while VS Code is closed. For that, Agent Tower adds a scheduled task to Windows that starts its '
    + 'background process when you sign in and every 5 minutes; it goes once no task needs it or Agent Tower is uninstalled. On Windows '
    + 'tasks run only once you have signed in, with or without VS Code open. Without it, tasks run only while VS Code is open.', 'on Windows it names the scheduled task and says tasks run only once the user has signed in');

  const placed = { state: 'installed', needed: true, consent: true };
  eq([V.closedToggle(placed, true, 'linux').title, V.closedToggle(placed, true, 'darwin').title, V.closedToggle(placed, true, 'win32').title],
    ['Runs scheduled tasks while VS Code is closed too: the system starts the background process at boot and every minute. On now.',
      'Runs scheduled tasks while VS Code is closed too, once you have logged in: the system starts the background process at login and every minute. On now.',
      'Runs scheduled tasks while VS Code is closed too, once you have signed in: Windows starts the background process at sign-in and every 5 minutes. On now.'],
    'the toggle button\'s hover text says when the system starts the background host, as it is on each system');
  eq(['linux', 'darwin', 'win32'].map((p) => [V.entryLine(placed, p), V.closedToggle(placed, true, p).act, V.closedToggle(placed, true, p).label]),
    [[null, 'onlyOpen', 'Run While Closed'], [null, 'onlyOpen', 'Run While Closed'], [null, 'onlyOpen', 'Run While Closed']],
    'on each system a written entry has no line of its own, and the pressed button goes back to running tasks only while VS Code is open');
  const offMac = { state: 'failed', needed: true, consent: true, reason: 'disabled: the LaunchAgent io.example.autostart.0123 is turned off (System Settings > General > Login Items); Agent Tower leaves it so' };
  const offWin = { state: 'failed', needed: true, consent: true, reason: 'disabled: the scheduled task AgentTower-autostart-0123 is turned off in Task Scheduler; Agent Tower leaves it so' };
  eq([V.entryLine(offMac, 'darwin'), V.entryLine(offWin, 'win32'), V.entryLine({ state: 'failed', needed: true, consent: true, reason: 'disabled' }, 'darwin').text],
    [{ tone: 'bad', text: 'Tasks run only while VS Code is open: the LaunchAgent io.example.autostart.0123 is turned off (System Settings > General > Login Items); Agent Tower leaves it so.', act: 'entryRetry', label: 'Try Again' },
      { tone: 'bad', text: 'Tasks run only while VS Code is open: the scheduled task AgentTower-autostart-0123 is turned off in Task Scheduler; Agent Tower leaves it so.', act: 'entryRetry', label: 'Try Again' },
      'Tasks run only while VS Code is open: the entry that starts the background process is turned off in the system.'],
    'an entry the user turned off in Login Items or Task Scheduler: the line says it is off, not that it could not be written');
  eq(V.entryLine({ state: 'failed', needed: true, consent: true, reason: 'launchctl-failed: Bootstrap failed: 5' }, 'darwin').text,
    'Tasks run only while VS Code is open: the entry that starts the background process could not be written (Bootstrap failed: 5).', 'any other failure still says it could not be written');
  const news ={ problems: [{ at: 1, word: 'remove-failed', detail: 'denied: no' }], started: 0, latest: 1 };
  eq(['linux', 'darwin', 'win32'].map((p) => S.launcherText(news, p).replace(/^While VS Code was closed, the launcher that starts the background process /, '').replace(/ \(denied: no\).*$/, '')),
    ['could not remove its crontab lines', 'could not remove its LaunchAgent', 'could not remove its scheduled task'], 'the summary names the entry the launcher could not remove, as it is on each system');

  /* A window over a stand-in host whose list has `tasks`. */
  const hostTask = (id) => ({ task: { format: 1, id, revision: 1, name: 'Triage', machine: 'm-here', tz: 'UTC', schedule: { type: 'cron', cron: '3 9 * * 1-5' }, whenClosed: true,
    approval: { state: 'approved', revision: 1, at: 1 }, target: { kind: 'conversation', key: 'claude:a-c', engine: 'claude', sessionId: 'a-c', cwd: '/w/budget' }, prompt: 'p' },
  state: { status: 'active' }, lastRuns: [], unseen: 0, readOnly: null });
  for (const platform of ['darwin', 'win32']) {
    fake.fresh(root);
    const { vscode, control } = fake.create();
    const undo = fake.install(vscode);
    control.state.config['agentTower.chat.scheduledTasks'] = true;
    const base = tmp(`window-entry-${platform}`);
    const memo = fake.memento();
    const tasks = [];
    const notes = new Set();
    const link = () => ({ running: async () => true,
      module: async (name) => (name === 'schedules.list' ? { tasks: JSON.parse(JSON.stringify(tasks)), on: true, machine: 'm-here' } : name === 'schedules.entry' ? { state: 'installed' } : {}),
      onConnect: () => ({ dispose() {} }), onModuleEvent: (fn) => { notes.add(fn); return { dispose: () => notes.delete(fn) }; }, dispose() {} });
    const table = A.fake({ d: dirsOf.dirs(base) });
    const calls = [];
    const as = { reconcile: (o) => { calls.push(o.wanted); return A.reconcile(o); }, backend: table };
    const w = W.create({ vscode, context: { globalState: memo, extensionPath: '/x/exts/xnervwang.agent-tower-9.9.9' }, say: () => {}, trusted: () => true, folders: () => ['/w/budget'],
      rows: () => [], others: () => [], front: () => ({}), link, base, now: () => Date.UTC(2026, 11, 19, 20, 0), machine: 'm-here', stopped: () => false, pollMs: 3600e3, autostart: as, platform });
    try {
      await settle();
      control.answer('Scheduled tasks can run while VS Code is closed', W.ALLOW);
      tasks.push(hostTask('aaaaaaaaaaa1'));
      for (const fn of [...notes]) fn('schedules.changed', { id: '' });
      await until(() => memo.get(W.CONSENT_KEY) === true, 3000);
      await until(() => calls.includes(true), 3000);
      await settle();
      const asks = control.state.said.filter((m) => /^Scheduled tasks can run while VS Code is closed/.test(m.message));
      eq([asks.length, asks[0] && asks[0].message === W.askTextOf(platform), calls.includes(true), (await table.state()).state, w.model().entry, w.model().closed.pressed, w.model().closed.title],
        [1, true, true, 'installed', null, true, V.closedToggle(placed, true, platform).title],
        `on ${platform === 'darwin' ? 'macOS' : 'Windows'} the first task that runs with VS Code closed asks once, in that system's words; allowed, the entry is made and the pressed button says when it runs`);
    } finally { w.dispose(); undo(); }
  }
};
