// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-command-closed of test/vscode/chat/run.js: a scheduled command that runs while no VS Code window is
 * open, in a window of its own (lib/scheduled-kit.js) with agentTower.chat.scheduledTasks on.
 *
 * - In the first window, a task that runs a command every minute with VS Code closed, the command failing with exit
 *   code 4; Allow answers the question about the system's entry (a stand-in table of the run's root here). VS Code then
 *   quits, as when the user closes it.
 * - With no window open, the conversation host runs it: its record ends failed, with exit code 4, its environment the
 *   login shell's (on Windows the registry's), not a window's.
 * - The next window opens on the same profile: the notification says what ran while the user was away and how many
 *   runs did not succeed. The task is paused from its row, so that it runs no more.
 */
const path = require('path');
const { windowFor, storeOf, kit, quit, NOTICES, ROOT } = require('./scheduled-kit');

const NAME = 'scheduled-command-closed';
const TASK = 'Closed check';
const WIN = process.platform === 'win32';
const LINE = WIN ? 'echo closed %AGENT_TOWER_TASK_NAME%& exit /b 4' : 'echo "closed $AGENT_TOWER_TASK_NAME"; exit 4';
const AWAY = 'While you were away';
const FEATURES = ['scheduled-commands'];

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until } = T;
  const prof = windowFor(T, 'sched-cmd-closed');
  const store = storeOf(prof.base);
  const { ALLOW, askTextOf } = require(path.join(ROOT, 'src', 'scheduled-tasks', 'window.js'));
  let w = null;
  try {
    w = await prof.start();
    let k = kit(w, T, prof);
    if (!check(!!await k.hostReady(), `${NAME}: the view reads the list from the background process`)) return;
    const cwd = await w.call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;');
    await k.exec('notifications.clearAll');
    const task = await k.makeTask({ kind: 'command', name: TASK, line: LINE, cwd, preset: 'cron', cron: '* * * * *', tz: 'UTC', whenClosed: true });
    if (!task) return;
    check(task.whenClosed === true, `${NAME}: the form makes a command task that runs with VS Code closed`, task);
    const ask = askTextOf(process.platform);
    if (await k.notice(ask, 30000)) await k.pressNotice(ask, ALLOW);
    await until(() => ((store.enabled() || {}).autostart === true ? true : null), 10000);
    const quitted = await quit(w, until);
    w = null;
    check(quitted, `${NAME}: VS Code quits, as when the user closes its window`);
    const closedAt = Date.now();

    // D1. No window open: the host runs it.
    const ran = await until(() => store.runs(task.id).find((r) => r.outcome && r.outcome !== 'dispatched' && r.dispatchedAt > closedAt) || null, 150000, 1000);
    check(!!ran && ran.outcome === 'failed' && ran.command && ran.command.exitCode === 4 && ran.command.env === (WIN ? 'registry' : 'login-shell') && /closed Closed check/.test(ran.summary),
      `${NAME}: with no window open the host runs the command, which fails with exit code 4, in the ${WIN ? 'registry' : 'login shell'}'s environment`, ran || store.runs(task.id));
    if (!ran) return;

    // D2. The next window.
    w = await prof.start();
    k = kit(w, T, prof);
    const told = await k.notice(AWAY, 60000);
    check(!!told && /While you were away, scheduled tasks ran \d+ times? and \d+ did not succeed \((#\d+ )?"[^"]+"\)\./.test(told.text) && told.buttons.join() === 'Show Scheduled Tasks',
      `${NAME}: the next window says what ran while the user was away, how many runs did not succeed and the task they were of`, told || await k.notices());
    await shot('scheduled-command-closed-00-told', { on: w.page, features: FEATURES, part: NOTICES,
      expect: 'A notification at the bottom right: "[<time>] While you were away, scheduled tasks ran <n> times and <n> did not succeed (#<n> "<the task>")." with a Show Scheduled Tasks button. Nothing is cut off.' });
    const f = await k.view();
    if (f && await k.until(f, (r) => !!k.row(r, task.id), 30000)) await k.act(f, task.id, 'pause');
    const paused = await until(() => ((store.state(task.id) || {}).status === 'paused' ? true : null), 15000, 500);
    check(!!paused, `${NAME}: Pause stops it from running again`, store.state(task.id));
  } finally {
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
