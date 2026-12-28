// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-command-notice of test/vscode/chat/run.js: the warning a window shows when a scheduled command that
 * wakes no conversation starts to fail, in a window of its own (lib/scheduled-kit.js) with
 * agentTower.chat.scheduledTasks on.
 *
 * - A command that exits with the number in a file of its folder. With 0, Run now: done, and no warning.
 * - With 2, Run now: a warning `Scheduled task #1 "<name>" failed: exit code 2.` with Show Runs and Open Log, and the
 *   run's record says a window told it. Run again, still failing: no second warning.
 * - Show Runs opens the Scheduled tasks view with the task's runs shown. A picture of the warning.
 */
const fs = require('fs');
const path = require('path');
const { windowFor, storeOf, kit, PANEL, NOTICES } = require('./scheduled-kit');

const NAME = 'scheduled-command-notice';
const TASK = 'Exit watch';
const WIN = process.platform === 'win32';
const FEATURES = ['scheduled-commands'];
const TOLD = `Scheduled task #1 "${TASK}" failed: exit code 2.`;

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until, sleep } = T;
  const prof = windowFor(T, 'sched-cmd-notice');
  const store = storeOf(prof.base);
  let w = null;
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    if (!check(!!await k.hostReady(), `${NAME}: the view reads the list from the background process`)) return;
    const cwd = await w.call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;');
    const code = (n) => fs.writeFileSync(path.join(cwd, 'exit-code.txt'), `${n}\n`);
    /* cmd.exe expands %c% as it reads a line, so the number is read in a .cmd file of its own lines. */
    if (WIN) fs.writeFileSync(path.join(cwd, 'exit-watch.cmd'), '@set /p c=<exit-code.txt\r\n@exit /b %c%\r\n');
    code(0);
    await k.exec('notifications.clearAll');
    const task = await k.makeTask({ kind: 'command', name: TASK, line: WIN ? 'exit-watch.cmd' : 'exit $(cat exit-code.txt)', cwd, preset: 'daily', time: '04:00', tz: 'UTC', whenClosed: false });
    if (!task) return;
    let f = await k.view();
    await k.until(f, (r) => !!k.row(r, task.id), 30000);
    const ended = (n) => until(() => { const x = store.runs(task.id).filter((r) => r.outcome && r.outcome !== 'dispatched'); return x.length >= n ? x[n - 1] : null; }, 90000, 500);

    // N1. It succeeds: no warning.
    await k.act(f, task.id, 'run');
    const ok = await ended(1);
    check(!!ok && ok.outcome === 'done', `${NAME}: with 0 in the file the command succeeds`, ok);
    await sleep(3000);
    check(!(await k.allNotices()).some((n) => n.text.includes(`Scheduled task #1 "${TASK}"`)), `${NAME}: and no warning comes`, await k.allNotices());

    // N2. It starts to fail: one warning.
    code(2);
    await k.act(f, task.id, 'run');
    const bad = await ended(2);
    check(!!bad && bad.outcome === 'failed' && bad.reason === 'exit: code 2', `${NAME}: with 2 in the file it fails`, bad);
    const told = await k.notice(TOLD, 30000);
    check(!!told && told.buttons.join() === 'Show Runs,Open Log', `${NAME}: a warning says it failed, with Show Runs and Open Log`, told || await k.notices());
    const marked = await until(() => { const r = store.runs(task.id).find((x) => bad && x.runId === bad.runId); return r && r.told === true ? r : null; }, 15000, 500);
    check(!!marked, `${NAME}: and the run's record says a window told it`, store.runs(task.id));
    await shot('scheduled-command-notice-00-warning', { on: w.page, features: FEATURES, part: NOTICES,
      expect: `A warning notification at the bottom right: "[<time>] ${TOLD}" with the buttons Show Runs and Open Log. Nothing is cut off.` });
    await k.act(f, task.id, 'run');
    const again = await ended(3);
    check(!!again && again.outcome === 'failed', `${NAME}: run again, it fails again`, again);
    await sleep(4000);
    const all = await k.allNotices();
    check(all.filter((n) => n.text.includes(`Scheduled task #1 "${TASK}" failed`)).length === 1, `${NAME}: and no second warning comes`, all);

    // N3. Show Runs.
    await k.exec('workbench.action.closePanel');
    await sleep(500);
    check(await k.pressNotice(TOLD, 'Show Runs'), `${NAME}: Show Runs can be pressed`, await k.allNotices());
    f = await k.frame(20000);
    const shown = f ? await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && x.open && x.runs.length === 3; }, 30000) : null;
    const row = shown ? k.row(shown, task.id) : null;
    check(!!row && row.runs[0].what === 'Failed: exit code 2' && row.runs[2].what === 'Exit 0', `${NAME}: it opens the view with the task's runs shown`, row || (f && await k.read(f)));
    await k.toastsAway();
    await k.away();
    const rough = f ? await k.look(f) : ['no view'];
    check(rough.length === 0, `${NAME}: nothing of the row and its runs is cut off, overlaps or reaches past its edge`, rough);
    await shot('scheduled-command-notice-01-runs', { on: w.page, features: FEATURES, part: PANEL,
      expect: `The Scheduled tasks view: "${TASK}" with its arrow open on three runs, the newest two "Failed: exit code 2" in red, the oldest "Exit 0" in green, each with how long it ran. `
        + 'Nothing cut off or overlapping.' });
  } finally {
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
