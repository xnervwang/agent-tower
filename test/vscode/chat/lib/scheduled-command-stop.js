// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-command-stop of test/vscode/chat/run.js: stopping a scheduled task's command, in a window of its own
 * (lib/scheduled-kit.js) with agentTower.chat.scheduledTasks on.
 *
 * - A command that sleeps ten minutes, run now: while it runs the row says "Running for <n> min" and has Stop, and
 *   Pause's hover says a running command goes on. Stop ends it within seconds: its record ends Stopped, "you stopped it",
 *   and on Linux and macOS no process of its group is left.
 * - The same command with a time limit of one minute: about a minute after it starts, Agent Tower stops it, and its
 *   record ends timed out; the row says Timed out, in red.
 * - Delete while it runs: the dialog says that deleting stops it, and once deleted, its command ends.
 * - Pictures of the running row and of the timed-out one.
 */
const { windowFor, storeOf, kit, PANEL } = require('./scheduled-kit');

const NAME = 'scheduled-command-stop';
const WIN = process.platform === 'win32';
const LONG = WIN ? 'echo started& ping -n 600 127.0.0.1 > nul' : 'echo started; sleep 600';
const FEATURES = ['scheduled-commands'];
const RUNNING_DELETE = 'Its command is running now; deleting the task stops it.';

/* Whether process `pid`'s group, or on Windows the process, still has a process in it. */
const alive = (pid) => {
  if (!(pid > 0)) return false;
  try { process.kill(WIN ? pid : -pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; }
};

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until, sleep } = T;
  const prof = windowFor(T, 'sched-cmd-stop');
  const store = storeOf(prof.base);
  const keeperOf = (id) => { try { return JSON.parse(require('fs').readFileSync(require('path').join(store.root, 'tasks', `${id}.running`, 'keeper.json'), 'utf8')); } catch (_) { return null; } };
  let w = null;
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    if (!check(!!await k.hostReady(), `${NAME}: the view reads the list from the background process`)) return;
    const cwd = await w.call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;');
    const task = await k.makeTask({ kind: 'command', name: 'Long check', line: LONG, cwd, preset: 'daily', time: '05:00', tz: 'UTC', whenClosed: false });
    if (!task) return;
    let f = await k.view();
    await k.until(f, (r) => !!k.row(r, task.id), 30000);

    // S1. Running, then Stop.
    await k.act(f, task.id, 'run');
    const running = await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && /^Running for \d+ min$/.test(x.last) && x.acts.some((b) => b.act === 'stop'); }, 45000);
    check(!!running, `${NAME}: while the command runs, the row says Running for <n> min and has Stop`, running ? k.row(running, task.id) : k.row(await k.read(f), task.id));
    const keeper = await until(() => { const x = keeperOf(task.id); return x && x.childPid ? x : null; }, 30000, 500);
    const over = await k.hovered(f, task.id);
    const pause = over && over.acts.find((b) => b.act === 'pause');
    check(!!pause && pause.title === 'Pause: a command already running goes on until it ends; Stop ends it', `${NAME}: Pause's hover says a running command goes on`, over);
    await k.toastsAway();
    await k.away();
    await shot('scheduled-command-stop-00-running', { on: w.page, features: FEATURES, part: PANEL,
      expect: 'The bottom panel on its Scheduled tasks tab: the task "Long check" with a terminal icon and its sleep line, "→ wakes nobody", and "Running for 1 min" in blue. Nothing cut off or overlapping.' });
    const asked = Date.now();
    await k.act(f, task.id, 'stop');
    const stopped = await until(() => store.runs(task.id).find((x) => x.outcome && x.outcome !== 'dispatched') || null, 60000, 250);
    const took = Date.now() - asked;
    check(!!stopped && stopped.outcome === 'failed' && stopped.reason === 'stopped: you stopped it' && took < 20000,
      `${NAME}: Stop ends the command within seconds (${Math.round(took / 1000)} s), its record Stopped, "you stopped it"`, stopped);
    check(WIN || (!!keeper && !alive(keeper.pgid || keeper.childPid)), `${NAME}: no process of its group is left`, keeper);
    const yellow = await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && x.last === 'Stopped' && x.lastTone === 'warn'; }, 30000);
    check(!!yellow, `${NAME}: the row says Stopped, in yellow`, yellow ? k.row(yellow, task.id) : k.row(await k.read(f), task.id));

    // S2. The time limit.
    const short = await k.makeTask({ kind: 'command', name: 'Short check', line: LONG, cwd, timeout: 1, preset: 'daily', time: '05:30', tz: 'UTC', whenClosed: false });
    if (!short) return;
    check(short.command.timeoutMinutes === 1, `${NAME}: the form keeps a time limit of one minute`, short.command);
    f = (await k.view()) || f;
    await k.until(f, (r) => !!k.row(r, short.id), 30000);
    const began = Date.now();
    await k.act(f, short.id, 'run');
    const timedOut = await until(() => store.runs(short.id).find((x) => x.outcome && x.outcome !== 'dispatched') || null, 180000, 1000);
    const after = Date.now() - began;
    check(!!timedOut && timedOut.outcome === 'timeout' && timedOut.reason === 'timeout: the command ran longer than 1 minute and was stopped' && after > 55000 && after < 120000,
      `${NAME}: about a minute after it starts (${Math.round(after / 1000)} s), its command is stopped and its record ends timed out`, timedOut);
    const red = await k.until(f, (r) => { const x = k.row(r, short.id); return !!x && x.last === 'Timed out' && x.lastTone === 'bad'; }, 30000);
    check(!!red, `${NAME}: the row says Timed out, in red`, red ? k.row(red, short.id) : k.row(await k.read(f), short.id));
    await k.toastsAway();
    await k.away();
    const rough = await k.look(f);
    check(rough.length === 0, `${NAME}: nothing of the rows is cut off, overlaps or reaches past its edge`, rough);
    await shot('scheduled-command-stop-01-timeout', { on: w.page, features: FEATURES, part: PANEL,
      expect: 'The Scheduled tasks view: "Long check" with "Stopped" in yellow and how long it ran, and "Short check" with "Timed out" in red, "· 1 min" and how long ago. Nothing cut off or overlapping.' });

    // S3. Delete while it runs.
    await k.act(f, task.id, 'run');
    await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && /^Running for/.test(x.last); }, 45000);
    const keeper2 = await until(() => { const x = keeperOf(task.id); return x && x.childPid && x.childPid !== (keeper && keeper.childPid) ? x : null; }, 30000, 500);
    await k.act(f, task.id, 'remove');
    const dlg = await until(() => k.dialog(), 10000, 250);
    check(!!dlg && dlg.message === 'Delete the scheduled task #1 "Long check"?' && dlg.detail.includes(RUNNING_DELETE), `${NAME}: Delete says that deleting stops the running command`, dlg);
    if (dlg) await k.pressDialog('Delete');
    const gone = await until(() => (!store.task(task.id) ? true : null), 40000, 500);
    const ended = await until(() => (!keeper2 || !alive(WIN ? keeper2.pid : keeper2.pgid || keeper2.childPid) ? true : null), 40000, 500);
    check(!!gone && !!ended, `${NAME}: once deleted, the task is gone and its command has ended`, { task: store.task(task.id), keeper2 });
    await sleep(200);
  } finally {
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
