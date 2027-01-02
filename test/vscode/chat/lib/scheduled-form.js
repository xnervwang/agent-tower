// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-form of test/vscode/chat/run.js: New Scheduled Task's form makes a task for a conversation that is
 * there, in a window of its own (lib/scheduled-kit.js) with agentTower.chat.scheduledTasks on.
 *
 * - The form opens in a tab of the editor area, the conversation offered under this window's folder, Run while VS Code
 *   is closed ticked; with agentTower.chat.scheduledNewConversations not set, as it is on by default, the list ends
 *   with the two choices under Each time. Create with no name says what is missing and makes nothing; once the fields
 *   lack nothing, it says so no more.
 * - Weekdays at 09:03 in Asia/Tokyo: under the fields the next three runs, each a weekday at 09:03 in that zone, and, when
 *   the reader's zone reads those times otherwise, the same three in it. Nothing of the form is cut off or overlaps; each
 *   tick box stands in a row with its words, and the line under it starts where they do.
 * - Create closes the tab, and the host keeps the task as the form gave it: its conversation, its cron line and zone,
 *   made by the user and approved.
 * - The view lists the tasks by folder, this window's folder first even though another sorts before it (a task the step
 *   puts in the host's files for a folder no window has open), each with its conversation and, for the active one, the
 *   next run in the task's zone with the zone named in its hover.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { windowFor, storeOf, kit, PANEL, EDITOR, FORM_LOOK, ROOT } = require('./scheduled-kit');

const NAME = 'scheduled-form';
const ZONE = 'Asia/Tokyo';
const TASK = 'Weekday check';
const PROMPT = 'Look at the build log.\nSay what broke, if anything did.';
/* A run's time as words.js timeText writes it for 09:03 in Asia/Tokyo, a weekday. */
const TOKYO_0903 = /^(Mon|Tue|Wed|Thu|Fri), [A-Z][a-z]{2} \d{1,2}(, \d{4})?, 09:03 (GMT\+9|JST)$/;
const WHEN = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), [A-Z][a-z]{2} \d{1,2}(, \d{4})?, \d\d:\d\d \S+$/;

/* In the form's page: each tick box's row, its box against its words: the room between them, how far the middle of the
   box is from the middle of the words, and how far the line under them starts from where the words do. */
function checkRows() {
  /* The tick boxes, not Type's radio buttons, which sit in a row of their own. */
  return [...document.querySelectorAll('label.check:not(.radio)')].map((l) => {
    const b = l.querySelector('input').getBoundingClientRect(), w = l.querySelector('span').getBoundingClientRect();
    const hint = l.nextElementSibling && l.nextElementSibling.classList.contains('hint') ? l.nextElementSibling.getBoundingClientRect() : null;
    return { name: l.querySelector('input').name, gap: Math.round(w.left - b.right), dy: Math.round((b.top + b.bottom) / 2 - (w.top + w.bottom) / 2),
      indent: hint ? Math.round(hint.left - w.left) : null };
  });
}

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until } = T;
  const prof = windowFor(T, 'sched-form');
  const store = storeOf(prof.base);
  let w = null;
  let other = '';
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    const c = await k.conversation();
    if (!c) return;
    const folder = await w.call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;');

    // F1. The form, as it opens.
    await k.exec('agentTower.newScheduledTask');
    const f = await k.form('New Scheduled Task');
    if (!check(!!f && (await k.tabs()).includes('New Scheduled Task'), `${NAME}: New Scheduled Task opens its form in a tab of the editor area`, await k.tabs())) return;
    const first = await k.readForm(f);
    const group = first && first.groups.find((g) => g.label === `${path.basename(folder)} (this window)`);
    check(!!group && group.options.length >= 1 && first.whenClosed === true && first.catchUp === true && first.save === 'Create',
      `${NAME}: it offers the conversation under this window's folder, with Catch up and Run while VS Code is closed ticked`, first);
    const each = first && first.groups.find((g) => g.label === 'Each time');
    check(!!each && each.options.join() === 'Start a new conversation,Start a new temporary conversation',
      `${NAME}: with agentTower.chat.scheduledNewConversations not set, the list ends with Start a new conversation and Start a new temporary conversation under Each time`, first && first.groups);
    await f.click('#save');
    const nameless = await until(async () => { const r = await k.readForm(f); return r && r.error ? r : null; }, 10000);
    check(!!nameless && nameless.error === 'Give the task a name.' && (await k.tabs()).includes('New Scheduled Task') && store.tasks().length === 0,
      `${NAME}: Create with no name says what is missing, and makes nothing`, nameless);

    // F2. Weekdays at 09:03 in Asia/Tokyo, and the next three runs.
    await k.fill(f, { name: TASK, target: c.id, prompt: PROMPT, preset: 'weekdays', time: '09:03', tz: ZONE, whenClosed: false });
    const named = await until(async () => { const r = await k.readForm(f); return r && !r.error ? r : null; }, 10000);
    check(!!named, `${NAME}: once the fields lack nothing, the form no longer says the name is missing`, await k.readForm(f));
    const shownForm = await until(async () => { const r = await k.readForm(f); return r && r.lists[0] && r.lists[0].length === 3 && r.lists[0].every((l) => TOKYO_0903.test(l)) ? r : null; }, 15000);
    check(!!shownForm && shownForm.labels[0] === 'Next runs', `${NAME}: under the fields, the next three runs, each a weekday at 09:03 in Asia/Tokyo`, shownForm || await k.readForm(f));
    /* The reader's zone is the one the window's pages report, this machine's (src/scheduled-tasks/form.js). */
    const reader = await f.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone || '').catch(() => '');
    const { wallOf, upcoming } = require(path.join(ROOT, 'src', 'schedules', 'time.js'));
    const times = upcoming({ id: '', schedule: { type: 'cron', cron: '3 9 * * 1-5' }, tz: ZONE, createdAt: Date.now() }, Date.now(), 3).map((x) => x.at);
    const differs = !!reader && reader !== ZONE && times.some((x) => JSON.stringify(wallOf(x, ZONE)) !== JSON.stringify(wallOf(x, reader)));
    const local = shownForm ? shownForm.labels[1] || '' : '';
    if (differs) {
      check(local === `In your time zone (${reader})` && shownForm.lists[1].length === 3 && shownForm.lists[1].every((l) => WHEN.test(l)),
        `${NAME}: and, the reader's zone reading those times otherwise, the same three in it`, shownForm);
    } else check(!local, `${NAME}: and, the reader's zone reading them alike, no second list`, shownForm);
    const rough = await k.look(f, FORM_LOOK);
    check(rough.length === 0, `${NAME}: nothing of the form is cut off, overlaps or reaches past its edge`, rough);
    const boxes = await f.evaluate(checkRows).catch(() => []);
    check(boxes.length === 2 && boxes.every((x) => x.gap >= 6 && Math.abs(x.dy) <= 2 && x.indent === 0),
      `${NAME}: each tick box stands in a row with its words, apart from them and level with them, the line under it starting where they do`, boxes);
    /* The form is a little taller than the editor area of the test's window: scrolled to its end, the picture has the
       ticks, the next runs and the buttons, which the step is about; what does not fit is above the top edge. */
    await f.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)).catch(() => {});
    await T.sleep(300);
    const end = await f.evaluate(() => {
      const r = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom) }; };
      return { save: r('save'), cancel: r('cancel'), view: document.documentElement.clientHeight, scrolled: Math.round(window.scrollY), content: document.documentElement.scrollHeight };
    }).catch((e) => ({ error: e.message }));
    check(!!end.save && [end.save, end.cancel].every((b) => b.top >= 0 && b.bottom <= end.view), `${NAME}: scrolled to its end, the form shows Create and Cancel`, end);
    await shot('scheduled-form-00-new', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: EDITOR,
      expect: 'A tab "New Scheduled Task" scrolled to its end, what does not fit above the top edge: a large heading, Name ("Weekday check"), '
        + 'Conversation (a drop-down with the conversation), a two-line Prompt, When (Weekdays, at 09:03), Time zone (Asia/Tokyo), two ticks, each box in a '
        + 'row with its bold words a little apart from them and level with them, the grey line under each starting where the words do (Catch up ticked, Run '
        + 'while VS Code is closed not); a grey-edged box "Next runs" with three weekday times at 09:03 GMT+9, then the same in your time zone where it '
        + 'differs; no red line under it; Create (filled) and Cancel at the bottom, whole. Each label over its field, nothing cut off or overlapping but '
        + 'what is at the top edge.' });

    // F3. Create.
    const closed = await k.save(f, 'New Scheduled Task');
    const made = closed ? await until(() => store.named(TASK), 15000) : null;
    const tk = made || {};
    check(!!made && tk.target && tk.target.kind === 'conversation' && tk.target.sessionId === c.id && tk.target.engine === 'opencode' && tk.prompt === PROMPT
      && tk.schedule && tk.schedule.type === 'cron' && tk.schedule.cron === '3 9 * * 1-5' && tk.tz === ZONE && tk.whenClosed === false && tk.catchUp === true
      && tk.createdBy && tk.createdBy.kind === 'user' && tk.approval && tk.approval.state === 'approved' && tk.approval.revision === tk.revision,
    `${NAME}: Create closes the form, and the host keeps the task as the form gave it, made by the user and approved`, made || { closed, tabs: await k.tabs() });
    if (!made) return;

    // F4. A task of another folder, which sorts first, in the host's files; the view lists this window's folder first.
    const elsewhere = path.join(T.root, 'aaa-other');
    fs.mkdirSync(elsewhere, { recursive: true });
    other = crypto.randomBytes(6).toString('hex');
    const { machineId, machineLabel } = require(path.join(ROOT, 'src', 'schedules', 'machine.js'));
    const at = Date.now();
    store.put({ id: other, revision: 1, name: 'Other check', machine: machineId(), machineLabel: machineLabel(),
      target: { kind: 'conversation', key: 'opencode:ses_other_folder', engine: 'opencode', sessionId: 'ses_other_folder', cwd: fs.realpathSync(elsewhere), title: 'Elsewhere' },
      prompt: 'Look at the other folder.', schedule: { type: 'cron', cron: '0 8 * * *' }, tz: 'UTC', catchUp: true, expiresAt: null, whenClosed: false,
      permission: { recorded: '' }, maxRunMinutes: 120, createdBy: { kind: 'user' }, approval: { state: 'approved', revision: 1, at },
      trust: { trusted: true, realPath: fs.realpathSync(elsewhere), at }, createdAt: at, updatedAt: at },
    { status: 'paused', pausedReason: 'user', nextDueAt: 0, offsetMs: 0, lastRun: null, failures: { class: null, count: 0 } });
    const v = await k.again();
    if (!check(!!v, `${NAME}: the view's page is shown`)) return;
    const listed = await k.until(v, (r) => r.groups.length === 2 && r.rows.length === 2, 45000);
    const [g1, g2] = listed ? listed.groups : [];
    check(!!g1 && g1.name === path.basename(folder) && g1.here && g1.count === '1' && g2.name === 'aaa-other' && !g2.here,
      `${NAME}: the view lists the tasks by folder, this window's folder first, named as this window's`, listed && listed.groups);
    const row = listed ? k.row(listed, made.id) : null;
    check(!!row && row.name === TASK && row.link && TOKYO_0903.test(row.next) && row.nextTitle === `Next run, in ${ZONE}` && !row.status && row.last === 'Not run yet',
      `${NAME}: the task's row has its name, its conversation as a link, and its next run in its own zone, named in the hover`, row);
    const paused = listed ? k.row(listed, other) : null;
    check(!!paused && paused.status === 'Paused' && !paused.next && paused.target === 'Elsewhere',
      `${NAME}: the other folder's task, paused, has no next run, and its conversation by the title it was made with`, paused);
    await k.toastsAway();
    await k.away();
    const viewRough = await k.look(v);
    check(viewRough.length === 0, `${NAME}: nothing of the list is cut off, overlaps or reaches past its edge`, viewRough);
    await shot('scheduled-form-01-list', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANEL,
      expect: 'The bottom panel on its Scheduled tasks tab, the view across it: New Task, Pause All and Resume All on top, then the group "ws" marked "this window" with the count 1 and the task "Weekday check" '
        + '(bold), under it its conversation as a link · the next run "<weekday>, <month> <day>, 09:03 GMT+9", under that "Not run yet"; then the group "aaa-other" with '
        + '"Other check", "Elsewhere" and "Paused" in yellow. Each row\'s lines indented under its name; nothing cut off or overlapping.' });
    await c.close();
  } finally {
    if (other) store.drop(other);
    const made = store.named(TASK);
    if (made) store.drop(made.id);
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
