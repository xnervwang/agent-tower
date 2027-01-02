// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-run of test/vscode/chat/run.js: what the buttons of a task in the Scheduled tasks view do, in a window
 * of its own (lib/scheduled-kit.js) with agentTower.chat.scheduledTasks on, on a task made through the form for an
 * OpenCode conversation on the run's fake backend.
 *
 * - The row says how often the task runs, "Every day at 06:00 · 0 6 * * *", its hover text the whole cron line and the
 *   zone; its buttons (Run now, Pause, Show All Runs, Edit, Delete) show while the pointer is over it, and the pointer
 *   resting on Run now has the page show its hover text, "Run now", off the button.
 * - Run now: the conversation host sends the prompt to the conversation, whose fake backend answers (the prompt's last
 *   line has it play a reply). Its record ends done with the reply as its summary; the row says Done with a count of one
 *   result not seen, and its arrow shows the run, which marks it seen. The task's next time is the one it had. On the
 *   conversation's page the message is folded to its `Scheduled task "<its name>"` line, whose hover names the task,
 *   and the reply follows it.
 * - A one-time task for tomorrow, run now: that run is its one run. The task is done ("Ran once; finished"), its time
 *   starts no run, and its row says "Once · <its time>" and that it is removed automatically in 3 days.
 * - One-time tasks that ended some days ago (written into the host's files with the time they ended, in place of a
 *   clock set ahead): one past its 3 days is removed by the host, its files with it; one ended 2 days ago says it goes in
 *   1 day, and goes once agentTower.chat.scheduledTasksRemoveOneTimeAfterDays is set to 1, which the window writes to
 *   enabled.json. The task run now is deleted from its row's Delete.
 * - Pause pauses it (Paused, Resume in Pause's place) and Resume makes it active again.
 * - Edit opens the form with the task's fields; Save with a new name and prompt keeps them, the prompt as a new
 *   revision.
 * - Pause All Scheduled Tasks pauses every active task and says how many, and that Resume All runs them again. Resume
 *   All, then, says in its hover text that it resumes the task the last Pause All paused; clicked, it resumes it, says
 *   so, and is greyed out, there being none left.
 * - Delete asks first, in a modal dialog, and then takes the task out of the list and the host's files. The task made
 *   first is number 1: the form's tab is Edit #1 "<name>" and the dialog names it so too.
 * - Numbers: with the list empty again, three tasks made through the form are numbered 1, 2 and 3, each row showing its
 *   number right before its name; in a view about 240 pixels wide a long name is cut short and the numbers stay whole.
 *   Deleting #2 frees its number: the next task made is #2, with an id of its own, and #1 and #3 keep theirs.
 */
const path = require('path');
const crypto = require('crypto');
const { windowFor, storeOf, kit, PANEL, ROOT } = require('./scheduled-kit');

const NAME = 'scheduled-run';
const TASK = 'Run check';
const EDITED = 'Run check, edited';
const REPLY = 'The build is green.';
const PROMPT = `Look at the build.\nPlay: ${JSON.stringify([{ type: 'text', delta: REPLY }])}`;
const PROMPT2 = `Look at the build again.\nPlay: ${JSON.stringify([{ type: 'text', delta: 'Still green.' }])}`;
const ONCE = 'Once check';
const ONCE_PROMPT = `Look at the release once.\nPlay: ${JSON.stringify([{ type: 'text', delta: 'Released.' }])}`;
const DAY = 86400e3;

/* In a chat page: the folded lines of the messages that did not come from the user. */
function linesOnPage() {
  return [...document.querySelectorAll('#log .line-head')].map((h) => ({ label: ((h.querySelector('.line-label') || {}).textContent || '').trim(), tip: h.title || '',
    preview: ((h.querySelector('.line-preview') || {}).textContent || '').trim() }));
}

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until } = T;
  const prof = windowFor(T, 'sched-run');
  const store = storeOf(prof.base);
  let w = null;
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    const c = await k.conversation();
    if (!c) return;
    const task = await k.makeTask({ name: TASK, target: c.id, prompt: PROMPT, preset: 'daily', time: '06:00', tz: 'UTC', whenClosed: false });
    if (!task) return;
    let f = await k.view();
    const listed = f ? await k.until(f, (r) => !!k.row(r, task.id), 30000) : null;
    if (!check(!!listed, `${NAME}: the view lists the task the form made`, listed)) return;
    const first = k.row(listed, task.id);
    check(first.freq === 'Every day at 06:00 · 0 6 * * *' && first.freqTitle === 'Cron: 0 6 * * * · Time zone: UTC',
      `${NAME}: the row says how often the task runs, the words then the cron line, its hover text the whole cron line and the zone`, first);

    // R1. The buttons show while the pointer is over the row.
    await k.away();
    const still = k.row(await k.read(f), task.id);
    const over = await k.hovered(f, task.id);
    check(!!still && !still.actsShown && !!over && over.actsShown && over.acts.map((b) => b.act).join() === 'run,pause,history,edit,remove' && over.acts.every((b) => !b.disabled),
      `${NAME}: Run now, Pause, Show All Runs, Edit and Delete show while the pointer is over the task's row, and not otherwise`, { still, over });
    await k.toastsAway();
    const tip = await k.tip(f, task.id, 'run');
    check(!!tip && tip.text === 'Run now' && tip.inside && tip.off, `${NAME}: with the pointer on Run now, the page shows its hover text "Run now", inside the view and off the button`, tip);
    await shot('scheduled-run-04-tip', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANEL,
      expect: 'The bottom panel on its Scheduled tasks tab: the task "Run check" with its row\'s buttons shown at its right, and next to the Run now button, a triangle, a small box '
        + 'in VS Code\'s hover colours with a thin border that says "Run now", on one line, inside the view and not covering the button. Nothing else covers the row.' });
    await k.away();

    // R2. Run now.
    const dueBefore = (store.state(task.id) || {}).nextDueAt;
    const nextBefore = first.next;
    await k.act(f, task.id, 'run');
    const ran = await until(() => { const r = store.runs(task.id).find((x) => x.outcome !== 'dispatched'); return r || null; }, 90000, 500);
    check(!!ran && ran.outcome === 'done' && ran.summary === REPLY && ran.conversationKey === `opencode:${c.id}` && ran.dispatchedAt > 0,
      `${NAME}: Run now sends the prompt, and the run's record ends done, with the conversation's reply as its summary`, ran || store.runs(task.id));
    const done = await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && x.last === 'Done' && x.lastTone === 'ok' && x.unseen === '1'; }, 45000);
    check(!!done, `${NAME}: the row says Done, with one result not seen yet`, done ? k.row(done, task.id) : k.row(await k.read(f), task.id));
    await k.toggle(f, task.id);
    const opened = await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && x.open && x.runs.length === 1; }, 15000);
    const run1 = opened ? k.row(opened, task.id).runs[0] : null;
    check(!!run1 && run1.what === 'Done' && run1.summary === REPLY, `${NAME}: its arrow shows the run, Done, with the reply's first words`, opened && k.row(opened, task.id));
    const seen = await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && !x.unseen; }, 30000);
    check(!!seen && store.runs(task.id).every((x) => x.seen === true), `${NAME}: shown, the run is marked seen, and the count goes`, seen ? k.row(seen, task.id) : store.runs(task.id));
    const afterRun = store.state(task.id) || {};
    check(afterRun.status === 'active' && afterRun.nextDueAt === dueBefore && !!seen && k.row(seen, task.id).next === nextBefore,
      `${NAME}: Run now on a repeating task leaves its next time as it was`, { before: dueBefore, after: afterRun, row: seen && k.row(seen, task.id) });
    await k.toastsAway();
    await k.away();
    const rough = await k.look(f);
    check(rough.length === 0, `${NAME}: nothing of the row and its runs is cut off, overlaps or reaches past its edge`, rough);
    await shot('scheduled-run-00-done', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANEL,
      expect: 'The bottom panel on its Scheduled tasks tab, the view across it: under "ws" (this window) the task "Run check" with its arrow open, its conversation and next run, "Done" in green '
        + 'and "just now"; under it, behind a thin line on the left, one run: its time, "Done" in green and "The build is green." on the line below. Nothing cut off or overlapping.' });
    const page = await c.again(15000);
    const lines = await until(async () => {
      const l = page ? await page.evaluate(linesOnPage).catch(() => null) : null;
      return l && l.some((x) => x.label === `Scheduled task "${TASK}"`) ? l : null;
    }, 30000);
    const line = lines ? lines.find((x) => x.label === `Scheduled task "${TASK}"`) : null;
    check(!!line && line.tip === `Sent by the scheduled task "${TASK}", not by you` && line.preview.startsWith('Look at the build.'),
      `${NAME}: on the conversation's page the message is folded to its Scheduled task line, whose hover names the task`, lines);
    check(!!await c.ended(REPLY, 15000), `${NAME}: and the conversation's reply follows it`, await c.state().catch(() => null));

    // R2b. A one-time task run now: its one run.
    f = (await k.view()) || f;
    const tomorrow = new Date(Date.now() + DAY).toISOString().slice(0, 10);
    const once = await k.makeTask({ name: ONCE, target: c.id, prompt: ONCE_PROMPT, preset: 'once', at: `${tomorrow}T23:00`, tz: 'UTC', whenClosed: false });
    if (!once) return;
    const onceListed = await k.until(f, (r) => { const x = k.row(r, once.id); return !!x && !!x.next; }, 30000);
    /* The row writes the year when tomorrow, in the task's zone (UTC), is in another year than now, as on December 31. */
    const onceYear = tomorrow.slice(0, 4) === String(new Date().getUTCFullYear()) ? '' : `${tomorrow.slice(0, 4)}, `;
    check(!!onceListed && new RegExp(`^Once · [A-Z][a-z]{2} \\d{1,2}, ${onceYear}23:00$`).test(k.row(onceListed, once.id).freq) && k.row(onceListed, once.id).freqTitle === `Once at ${tomorrow} 23:00 · Time zone: UTC`,
      `${NAME}: a one-time task's row says it runs once, and when`, onceListed && k.row(onceListed, once.id));
    await k.act(f, once.id, 'run');
    const onceRan = await until(() => { const r = store.runs(once.id).find((x) => x.outcome !== 'dispatched'); return r || null; }, 90000, 500);
    const finished = await k.until(f, (r) => { const x = k.row(r, once.id); return !!x && x.status === 'Ran once; finished' && x.removal === 'Removed automatically in 3 days' && !x.next; }, 45000);
    const onceState = store.state(once.id) || {};
    check(!!onceRan && onceRan.outcome === 'done' && onceState.status === 'done' && onceState.endedAt > 0 && onceState.runNowSlot > 0 && store.runs(once.id).length === 1 && !!finished,
      `${NAME}: Run now on a one-time task is its one run: the task is done, its time starts nothing, and its row says Ran once; finished and that it is removed automatically in 3 days`,
      { run: onceRan, state: onceState, row: finished ? k.row(finished, once.id) : k.row(await k.read(f), once.id) });
    check(!!finished && /^Removed around .+\. One-time tasks stay 3 days after they ran or were missed \(agentTower\.chat\.scheduledTasksRemoveOneTimeAfterDays\)\.$/.test(k.row(finished, once.id).removalTitle),
      `${NAME}: its hover text says when and why, naming the setting`, finished && k.row(finished, once.id));
    await k.toastsAway();
    await k.away();
    const onceRough = await k.look(f);
    check(onceRough.length === 0, `${NAME}: nothing of the two rows is cut off, overlaps or reaches past its edge`, onceRough);
    await shot('scheduled-run-01-once', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANEL,
      expect: `The bottom panel on its Scheduled tasks tab: under "ws" two tasks. "${TASK}": its conversation and next run, then a line "Every day at 06:00 · 0 6 * * *", then "Done". `
        + `"${ONCE}": its conversation, then a line "Once · <a date>, 23:00", then "Ran once; finished" in green, "· Done", "just now" and "· Removed automatically in 3 days". Nothing cut off or overlapping.` });

    // R2c. One-time tasks that ended days ago go after their days; the days follow the setting.
    const { machineId, machineLabel } = require(path.join(ROOT, 'src', 'schedules', 'machine.js'));
    const cwd = await w.call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;');
    const ended = (name, endedAt) => {
      const id = crypto.randomBytes(6).toString('hex');
      const at = Date.now();
      store.put({ id, revision: 1, name, machine: machineId(), machineLabel: machineLabel(), target: { kind: 'conversation', key: `opencode:${c.id}`, engine: 'opencode', sessionId: c.id, cwd },
        prompt: 'Look once.', schedule: { type: 'at', at: new Date(endedAt - 60e3).toISOString().slice(0, 16) }, tz: 'UTC', catchUp: true, expiresAt: null, whenClosed: false,
        permission: { recorded: '' }, maxRunMinutes: 120, createdBy: { kind: 'user' }, approval: { state: 'approved', revision: 1, at }, trust: null, createdAt: at, updatedAt: at },
      { status: 'done', pausedReason: null, nextDueAt: 0, offsetMs: 0, lastRun: null, failures: { class: null, count: 0 }, endedAt });
      return id;
    };
    const old = ended('Ended four days ago', Date.now() - 3 * DAY - 10 * 60e3);
    const two = ended('Ended two days ago', Date.now() - 2 * DAY);
    f = (await k.again()) || f;
    const swept = await until(() => (!store.task(old) && store.runs(old).length === 0 && !store.state(old) ? true : null), 90000, 500);
    const twoShown = await k.until(f, (r) => { const x = k.row(r, two); return !!x && !k.row(r, old) && x.removal === 'Removed automatically in 1 day'; }, 60000);
    check(!!swept && !!twoShown, `${NAME}: the host removes a one-time task past its 3 days, its files with it, and one that ended 2 days ago says it goes in 1 day`,
      { files: { task: store.task(old), state: store.state(old) }, view: twoShown || await k.read(f) });
    await k.setting('agentTower.chat.scheduledTasksRemoveOneTimeAfterDays', 1);
    const written = await until(() => { const e = store.enabled(); return e && e.removeOneTimeAfterDays === 1 ? e : null; }, 15000);
    const sweptTwo = await until(() => (!store.task(two) ? true : null), 90000, 500);
    const oneDay = await k.until(f, (r) => !k.row(r, two) && (k.row(r, once.id) || {}).removal === 'Removed automatically in 1 day', 60000);
    check(!!written && !!sweptTwo && !!oneDay, `${NAME}: with the setting at 1 day, written to enabled.json, the one that ended 2 days ago goes, and the task run now says it goes in 1 day`,
      { enabled: store.enabled(), view: oneDay || await k.read(f) });
    await k.setting('agentTower.chat.scheduledTasksRemoveOneTimeAfterDays', undefined);
    await k.act(f, once.id, 'remove');
    const askedOnce = await until(() => k.dialog(), 10000);
    check(!!askedOnce && /Its conversation stays as it is\./.test(askedOnce.detail), `${NAME}: Delete on the one-time task asks first, its conversation staying as it is`, askedOnce);
    if (askedOnce) await k.pressDialog('Delete');
    const onceGone = await k.until(f, (r) => !k.row(r, once.id), 30000);
    check(!!onceGone && !store.task(once.id), `${NAME}: and takes it out of the list and the host's files`, onceGone || await k.read(f));

    // R3. Pause and Resume.
    f = (await k.view()) || f;
    await k.act(f, task.id, 'pause');
    const paused = await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && x.status === 'Paused' && x.acts.some((b) => b.act === 'resume') && !x.next; }, 30000);
    check(!!paused && (store.state(task.id) || {}).status === 'paused', `${NAME}: Pause pauses the task, which offers Resume and has no next run`, paused ? k.row(paused, task.id) : store.state(task.id));
    await k.act(f, task.id, 'resume');
    const resumed = await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && !x.status && !!x.next && x.acts.some((b) => b.act === 'pause'); }, 30000);
    check(!!resumed && (store.state(task.id) || {}).status === 'active', `${NAME}: Resume makes it active again, with its next run`, resumed ? k.row(resumed, task.id) : store.state(task.id));

    // R4. Edit.
    await k.act(f, task.id, 'edit');
    check(task.number === 1, `${NAME}: the task the form made first is number 1`, task.number);
    const label = `Edit #${task.number} "${TASK}"`;
    const ef = await k.form('Edit Scheduled Task');
    const was = ef ? await k.readForm(ef) : null;
    check(!!was && (await k.tabs()).includes(label) && was.name === TASK && was.prompt === PROMPT && was.preset === 'daily' && was.tz === 'UTC' && was.whenClosed === false && was.save === 'Save',
      `${NAME}: Edit opens the form in a tab titled with the task's number and name, with its fields, and Save`, { was, tabs: await k.tabs() });
    if (ef) {
      await k.fill(ef, { name: EDITED, prompt: PROMPT2 });
      const saved = await k.save(ef, label);
      const after = saved ? await until(() => { const x = store.task(task.id); return x && x.name === EDITED ? x : null; }, 15000) : null;
      check(!!after && after.prompt === PROMPT2 && after.revision === task.revision + 1 && after.approval.revision === after.revision,
        `${NAME}: Save keeps the new name and prompt, the prompt as a new revision, approved as made`, after || store.task(task.id));
      const renamed = await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && x.name === EDITED; }, 30000);
      check(!!renamed, `${NAME}: and the row has the new name`, renamed ? k.row(renamed, task.id) : k.row(await k.read(f), task.id));
    }

    // R5. Pause All.
    await k.exec('notifications.clearAll');
    await k.exec('agentTower.pauseAllScheduledTasks');
    const said = await k.notice('Paused 1 scheduled task. Resume All at the top of the Scheduled tasks view runs it again.', 15000);
    const all = await k.until(f, (r) => { const x = k.row(r, task.id); const b = r.top.find((y) => y.act === 'resumeAll'); return !!x && x.status === 'Paused' && !!b && !b.disabled ? r : null; }, 30000);
    check(!!said && !!all && all.top.find((b) => b.act === 'pauseAll').disabled, `${NAME}: Pause All Scheduled Tasks pauses the active task, says so and that Resume All runs it again, and greys Pause All out`,
      { said, notices: await k.notices(), row: all ? k.row(all, task.id) : null });
    const rb = all ? all.top.find((b) => b.act === 'resumeAll') : null;
    check(!!rb && rb.title === 'Resume the task the last Pause All paused. Tasks paused on their own rows, or by the scheduler, stay paused.',
      `${NAME}: Resume All is there to be used, its hover text saying which task it resumes and which stay paused`, all && all.top);
    await k.exec('notifications.clearAll');
    await k.toastsAway();
    await k.away();
    await shot('scheduled-run-05-paused-all', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANEL,
      expect: `The bottom panel on its Scheduled tasks tab, the view across it: the top row with New Task (filled), Pause All greyed out, Resume All drawn as an ordinary button (not greyed out) `
        + `and Run While Closed at the right end of the row; then the task "${EDITED}" under "ws", its state Paused. Nothing is cut off or overlaps.` });

    // R5b. Resume All.
    await f.locator('#body > .top button[data-act="resumeAll"]').first().click({ timeout: 5000 }).catch(() => f.evaluate(() => { const x = document.querySelector('#body > .top button[data-act="resumeAll"]'); if (x) x.click(); }).catch(() => {}));
    const back = await k.notice('Resumed 1 scheduled task.', 15000);
    const again = await k.until(f, (r) => { const x = k.row(r, task.id); const b = r.top.find((y) => y.act === 'resumeAll'); return !!x && !x.status && !!x.next && !!b && b.disabled ? r : null; }, 30000);
    check(!!back && !!again && (store.state(task.id) || {}).status === 'active' && again.top.find((b) => b.act === 'resumeAll').title === 'No task the last Pause All paused is still paused',
      `${NAME}: Resume All resumes it and says so; the task is active again with its next run, and Resume All is greyed out, saying none is left`,
      { back, notices: await k.notices(), top: again ? again.top : null, state: store.state(task.id) });
    await k.exec('notifications.clearAll');

    // R6. Delete, after a question.
    await k.act(f, task.id, 'remove');
    const asked = await until(() => k.dialog(), 10000);
    check(!!asked && asked.message === `Delete the scheduled task #${task.number} "${EDITED}"?` && /It stops running/.test(asked.detail) && asked.buttons.includes('Delete'),
      `${NAME}: Delete asks first, in a modal dialog naming the task by its number and name`, asked);
    if (asked) await k.pressDialog('Delete');
    const gone = await k.until(f, (r) => !k.row(r, task.id) && /^No scheduled tasks yet\./.test(r.empty), 30000);
    check(!!gone && !store.task(task.id), `${NAME}: and then takes the task out of the list and the host's files`, gone || await k.read(f));

    // R7. Numbers: with the list empty, three new tasks are 1, 2 and 3; with 2 deleted, the next new one is 2.
    const NAMES = ['First of three', 'Second of three', 'Third of three, its name long enough to be cut short in a narrow view'];
    const made = [];
    for (const name of NAMES) {
      const x = await k.makeTask({ name, target: c.id, prompt: PROMPT, preset: 'daily', time: '07:00', tz: 'UTC', whenClosed: false });
      if (!x) return;
      made.push(x);
    }
    check(made.map((x) => x.number).join() === '1,2,3' && new Set(made.map((x) => x.id)).size === 3 && made.every((x) => /^[0-9a-f]{12}$/.test(x.id)),
      `${NAME}: three new tasks made one after another in the empty list are numbered 1, 2 and 3, each with an id of its own`, made.map((x) => [x.id, x.number]));
    f = (await k.view()) || f;
    const three = await k.until(f, (r) => made.every((x, i) => (k.row(r, x.id) || {}).number === `#${i + 1}`), 30000);
    check(!!three && made.every((x) => k.row(three, x.id).numberFirst), `${NAME}: each row shows its number, #1, #2 and #3, right before its name`,
      three ? made.map((x) => k.row(three, x.id)) : await k.read(f));
    await k.toastsAway();
    await k.away();
    const numRough = await k.look(f);
    check(numRough.length === 0, `${NAME}: nothing of the numbered rows is cut off, overlaps or reaches past its edge`, numRough);
    await shot('scheduled-run-02-numbers', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANEL,
      expect: `The bottom panel on its Scheduled tasks tab: under "ws" three tasks, in the order of their next runs rather than of their numbers, each with its number in a lighter colour `
        + `right before its bold name: "#1 ${NAMES[0]}", "#2 ${NAMES[1]}" and "#3 ${NAMES[2]}", each with its conversation and next run, "Every day at 07:00 · 0 7 * * *" and "Not run yet". `
        + 'Nothing cut off or overlapping; the panel may end below the last row.' });
    /* A narrow view: the long name gives way, the number does not. */
    const narrowAt = await k.panelWidth(240);
    f = (await k.frame(10000)) || f;
    const narrowRead = narrowAt > 0 ? await k.until(f, (r) => made.every((x, i) => (k.row(r, x.id) || {}).number === `#${i + 1}`), 30000) : null;
    await k.toastsAway();
    await k.away();
    const nameCut = await f.evaluate((id) => { const n = document.querySelector(`li.task[data-task="${id}"] .name`); return n ? n.scrollWidth > n.clientWidth + 1 : null; }, made[2].id).catch(() => null);
    const tightRough = (await k.look(f)).filter((x) => !x.startsWith('li.task .name '));
    check(narrowAt > 0 && narrowAt <= 300 && !!narrowRead && nameCut === true && tightRough.length === 0,
      `${NAME}: in a view about 240 pixels wide the long name is cut short and every number is whole; nothing else is cut off or overlaps`, { width: narrowAt, nameCut, rough: tightRough });
    await k.toastsAway();
    await shot('scheduled-run-03-numbers-narrow', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANEL,
      expect: `The panel at the right of the window, about 240 pixels wide, on its Scheduled tasks tab: the three tasks, each starting with its whole number "#1", "#2" and "#3" in a lighter colour, `
        + `the third's long name cut short with an ellipsis after the number; the lines under each name wrap inside the narrow view. No number is cut or overlaps its name.` });
    await k.panelBottom();
    f = (await k.frame(10000)) || f;
    await k.act(f, made[1].id, 'remove');
    const askedTwo = await until(() => k.dialog(), 10000);
    check(!!askedTwo && askedTwo.message === `Delete the scheduled task #2 "${NAMES[1]}"?`, `${NAME}: Delete on #2 names it by its number and name`, askedTwo);
    if (askedTwo) await k.pressDialog('Delete');
    const twoGone = await k.until(f, (r) => !k.row(r, made[1].id), 30000);
    check(!!twoGone && !store.task(made[1].id), `${NAME}: and takes #2 out of the list and the host's files`, twoGone || await k.read(f));
    const fourth = await k.makeTask({ name: 'Made after 2 went', target: c.id, prompt: PROMPT, preset: 'daily', time: '08:00', tz: 'UTC', whenClosed: false });
    check(!!fourth && fourth.number === 2 && fourth.id !== made[1].id && made.filter((x, i) => i !== 1).map((x) => (store.task(x.id) || {}).number).join() === '1,3',
      `${NAME}: the next new task takes number 2 again, with an id of its own, and #1 and #3 keep theirs`, fourth && { id: fourth.id, number: fourth.number, others: made.map((x) => (store.task(x.id) || {}).number) });
    const reused = fourth ? await k.until(f, (r) => (k.row(r, fourth.id) || {}).number === '#2', 30000) : null;
    check(!!reused, `${NAME}: and its row shows #2`, reused ? k.row(reused, fourth.id) : await k.read(f));
    await c.close();
  } finally {
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run, linesOnPage };
