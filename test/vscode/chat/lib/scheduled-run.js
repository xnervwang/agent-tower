// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-run of test/vscode/chat/run.js: what the buttons of a task in the Scheduled tasks view do, in a window
 * of its own (lib/scheduled-kit.js) with agentTower.chat.scheduledTasks on, on a task made through the form for an
 * OpenCode conversation on the run's fake backend.
 *
 * - The row's buttons (Run now, Pause, Show All Runs, Edit, Delete) show while the pointer is over it.
 * - Run now: the conversation host sends the prompt to the conversation, whose fake backend answers (the prompt's last
 *   line has it play a reply). Its record ends done with the reply as its summary; the row says Done with a count of one
 *   result not seen, and its arrow shows the run, which marks it seen. On the conversation's page the message is folded
 *   to its `Scheduled task "<its name>"` line, whose hover names the task, and the reply follows it.
 * - Pause pauses it (Paused, Resume in Pause's place) and Resume makes it active again.
 * - Edit opens the form with the task's fields; Save with a new name and prompt keeps them, the prompt as a new
 *   revision.
 * - Pause All Scheduled Tasks pauses every active task and says how many.
 * - Delete asks first, in a modal dialog, and then takes the task out of the list and the host's files.
 */
const { windowFor, storeOf, kit, PANEL } = require('./scheduled-kit');

const NAME = 'scheduled-run';
const TASK = 'Run check';
const EDITED = 'Run check, edited';
const REPLY = 'The build is green.';
const PROMPT = `Look at the build.\nPlay: ${JSON.stringify([{ type: 'text', delta: REPLY }])}`;
const PROMPT2 = `Look at the build again.\nPlay: ${JSON.stringify([{ type: 'text', delta: 'Still green.' }])}`;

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

    // R1. The buttons show while the pointer is over the row.
    await k.away();
    const still = k.row(await k.read(f), task.id);
    const over = await k.hovered(f, task.id);
    check(!!still && !still.actsShown && !!over && over.actsShown && over.acts.map((b) => b.act).join() === 'run,pause,history,edit,remove' && over.acts.every((b) => !b.disabled),
      `${NAME}: Run now, Pause, Show All Runs, Edit and Delete show while the pointer is over the task's row, and not otherwise`, { still, over });

    // R2. Run now.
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
    const label = `Edit "${TASK}"`;
    const ef = await k.form('Edit Scheduled Task');
    const was = ef ? await k.readForm(ef) : null;
    check(!!was && (await k.tabs()).includes(label) && was.name === TASK && was.prompt === PROMPT && was.preset === 'daily' && was.tz === 'UTC' && was.whenClosed === false && was.save === 'Save',
      `${NAME}: Edit opens the form in a tab with the task's fields, and Save`, { was, tabs: await k.tabs() });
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
    const said = await k.notice('Paused 1 scheduled task.', 15000);
    const all = await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && x.status === 'Paused'; }, 30000);
    check(!!said && !!all && all.top.find((b) => b.act === 'pauseAll').disabled, `${NAME}: Pause All Scheduled Tasks pauses the active task, says so, and greys Pause All out`,
      { said, notices: await k.notices(), row: all ? k.row(all, task.id) : null });
    await k.exec('notifications.clearAll');

    // R6. Delete, after a question.
    await k.act(f, task.id, 'remove');
    const asked = await until(() => k.dialog(), 10000);
    check(!!asked && asked.message === `Delete the scheduled task "${EDITED}"?` && /It stops running/.test(asked.detail) && asked.buttons.includes('Delete'),
      `${NAME}: Delete asks first, in a modal dialog`, asked);
    if (asked) await k.pressDialog('Delete');
    const gone = await k.until(f, (r) => !k.row(r, task.id) && /^No scheduled tasks yet\./.test(r.empty), 30000);
    check(!!gone && !store.task(task.id), `${NAME}: and then takes the task out of the list and the host's files`, gone || await k.read(f));
    await c.close();
  } finally {
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run, linesOnPage };
