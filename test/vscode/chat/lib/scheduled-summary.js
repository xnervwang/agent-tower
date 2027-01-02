// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-summary of test/vscode/chat/run.js: a task's run that failed while no VS Code window was open is told
 * once, when a window opens next, in a window of its own (lib/scheduled-kit.js) with agentTower.chat.scheduledTasks on.
 *
 * - In the first window, a one-time task, set to run with VS Code closed, about two minutes from now, for an OpenCode
 *   conversation on the run's fake backend whose prompt has the backend fail the turn; Allow answers the question about
 *   the system's entry (a stand-in table of the run's root here). VS Code then quits, as when the user closes it.
 * - With no window open, the conversation host runs it at its time: its record ends failed, not seen.
 * - The next window opens on the same profile: a notification says what ran while the user was away, one run that did
 *   not succeed, with Show Scheduled Tasks. Another window opened beside it says nothing of the same run: the windows of
 *   a profile tell it once.
 * - Show Scheduled Tasks opens the view with the task's runs shown, the failed one with its reason, and marks it seen.
 */
const path = require('path');
const { windowFor, storeOf, kit, quit, PANEL, NOTICES, ROOT } = require('./scheduled-kit');

const NAME = 'scheduled-summary';
const TASK = 'Away check';
const FAILED = [{ type: 'turnEnd', reason: 'error', error: { kind: 'unavailable', message: 'The fake backend failed this turn.' } }];
const PROMPT = `Report on the night.\nPlay: ${JSON.stringify(FAILED)}`;
/* What it tells, naming the task whose run did not succeed by its number, whatever the scheduler gave it, and its name. */
const TOLD = new RegExp(`While you were away, scheduled tasks ran 1 time and 1 did not succeed \\((#\\d+ )?"${TASK}"\\)\\.$`);
const AWAY = 'While you were away';
const SHOW = 'Show Scheduled Tasks';

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until, sleep } = T;
  const prof = windowFor(T, 'sched-summary');
  const store = storeOf(prof.base);
  const { offsetOf } = require(path.join(ROOT, 'src', 'schedules', 'time.js'));
  const { ALLOW, askTextOf } = require(path.join(ROOT, 'src', 'scheduled-tasks', 'window.js'));
  let w = null, b = null;
  try {
    // S1. The task, in a first window that then closes.
    w = await prof.start();
    let k = kit(w, T, prof);
    const c = await k.conversation();
    if (!c) return;
    /* A minute's start 100 to 160 seconds from now, in UTC, which the form takes as the task's wall time. */
    const slot = Math.ceil((Date.now() + 100e3) / 60e3) * 60e3;
    await k.exec('notifications.clearAll');
    const task = await k.makeTask({ name: TASK, target: c.id, prompt: PROMPT, preset: 'once', at: new Date(slot).toISOString().slice(0, 16), tz: 'UTC' });
    if (!task) return;
    const due = slot + offsetOf(task.id);
    const planned = await until(() => ((store.state(task.id) || {}).nextDueAt === slot ? true : null), 35000, 500);
    check(task.schedule.type === 'at' && task.whenClosed === true && !!planned,
      `${NAME}: the form makes a one-time task, set to run with VS Code closed, due at its minute`, { task: task.schedule, state: store.state(task.id), slot });
    const ask = askTextOf(process.platform);
    if (await k.notice(ask, 30000)) await k.pressNotice(ask, ALLOW);
    await until(() => ((store.enabled() || {}).autostart === true ? true : null), 10000);
    await c.close();
    /* Quit as the user quits VS Code, so that the conversation host the window started goes on (scheduled-kit quit). */
    const quitted = await quit(w, until);
    w = null;
    check(quitted, `${NAME}: VS Code quits, as when the user closes its window`);
    const closedAt = Date.now();
    if (!check(closedAt < due, `${NAME}: the first window closed before the task was due`, { closedAt, due })) return;

    // S2. No window open: the host runs it.
    const ran = await until(() => store.runs(task.id).find((r) => r.outcome && r.outcome !== 'dispatched') || null, due - Date.now() + 120000, 1000);
    check(!!ran && ran.outcome === 'failed' && /^turn-failed/.test(String(ran.reason || '')) && ran.dispatchedAt > closedAt && ran.seen !== true,
      `${NAME}: with no window open the host runs the task at its time, and its record ends failed, not seen`, ran || store.runs(task.id));
    if (!ran) return;

    // S3. The next window tells it, once.
    w = await prof.start();
    k = kit(w, T, prof);
    const told = await k.notice(AWAY, 60000);
    check(!!told && TOLD.test(told.text) && told.buttons.join() === SHOW,
      `${NAME}: the next window says what ran while the user was away, one run that did not succeed and the task it was of, with Show Scheduled Tasks`, told || await k.notices());
    await shot('scheduled-summary-00-told', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: NOTICES,
      expect: `A notification at the bottom right: "[<time>] While you were away, scheduled tasks ran 1 time and 1 did not succeed (#<n> "${TASK}")." with a Show Scheduled Tasks button. Nothing is cut off.` });
    b = await w.openWindow({ name: 'sched-summary-b' });
    const kb = kit(b, T, prof);
    const fb = await kb.view();
    const listedB = fb ? await kb.until(fb, (r) => !!kb.row(r, task.id), 45000) : null;
    check(!!listedB, `${NAME}: another window of the profile lists the task`, listedB || (fb && await kb.read(fb)));
    await sleep(5000);
    const quiet = await kb.allNotices();
    check(!quiet.some((n) => n.text.includes(AWAY)), `${NAME}: and says nothing of the same run, which a window of the profile told already`, quiet);
    await b.close();
    b = null;

    // S4. Show Scheduled Tasks.
    check(await k.pressNotice(AWAY, SHOW), `${NAME}: Show Scheduled Tasks can be pressed`, await k.notices());
    const f = await k.frame(20000);
    const opened = f ? await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && x.open && x.runs.length === 1; }, 30000) : null;
    const row = opened ? k.row(opened, task.id) : null;
    check(!!row && row.runs[0].what === 'Failed' && /^the turn ended in an error/.test(row.runs[0].why) && row.status === 'Ran once; finished',
      `${NAME}: it opens the view with the task's runs shown, the failed run with its reason`, row || (f && await k.read(f)));
    check(!!row && row.statusTone === 'bad', `${NAME}: its state is in the colour of how its one run ended, red as the failed run, not green`, row && { status: row.status, tone: row.statusTone });
    const seen = f ? await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && !x.unseen && !x.attention; }, 30000) : null;
    check(!!seen && store.runs(task.id).every((r) => r.seen === true), `${NAME}: and marks the run seen, so the task's count and its warning edge go`,
      seen ? k.row(seen, task.id) : store.runs(task.id));
    await k.toastsAway();
    await k.away();
    const rough = f ? await k.look(f) : ['no view'];
    check(rough.length === 0, `${NAME}: nothing of the row and its failed run is cut off, overlaps or reaches past its edge`, rough);
    await shot('scheduled-summary-01-shown', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANEL,
      expect: 'The bottom panel on its Scheduled tasks tab, the view across it: under "ws" (this window) the task "Away check" with its arrow open, "Ran once; finished" in red, as its failed run is, and its one run '
        + 'behind a thin line: its time, "Failed" in red and "the turn ended in an error" with the backend\'s words. The words wrap inside the view; nothing is cut off or overlaps.' });
  } finally {
    if (b) await b.close().catch(() => {});
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
