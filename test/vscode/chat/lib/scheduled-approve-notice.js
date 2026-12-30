// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-approve-notice of test/vscode/chat/run.js: a task that a conversation with no tab of its own asked for
 * reaches the user in the window that has the focus, in a window of its own (lib/scheduled-kit.js) with
 * agentTower.chat.scheduledTasks on. The window test's agents play recorded turns and call no tools, so the step puts
 * the task in the host's files as a model's request leaves them (made by the model of an OpenCode conversation of the
 * window, pending, at revision 1, with no number yet), after ten tasks of the user's in the same folder, which push it
 * below the fold of the Scheduled tasks view. The conversation's tab is closed and the bottom panel with the view is
 * hidden, so nothing else on the screen says the task waits.
 *
 * - The host numbers the task and tells the window, which shows one notification: the conversation that asked, the task
 *   by its number and name, that it does not run until approved, and Show Task.
 * - The activity bar's Agent Tower - Conversations entry counts it, and its hover says a scheduled task waits for
 *   approval.
 * - Show Task opens the view on the task: its arrow open, the view scrolled so that the task's row is in sight.
 * - Approve… there approves it; the activity bar's count goes, and the list read again tells it no more: Show Task closed
 *   the notification, and no other comes.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { windowFor, storeOf, kit, NOTICES, PANEL, ACTIVITYBAR, ROOT } = require('./scheduled-kit');
const { front } = require('./window-front');

const NAME = 'scheduled-approve-notice';
const ASKED = 'asked for the scheduled task';
const BAR = '^Agent Tower - Conversations';
const SHOW_TASK = 'Show Task';

/* In the window: the activity bar's Agent Tower - Conversations entry, its count and its accessible name. */
function barEntry(re) {
  const a = [...document.querySelectorAll('.activitybar .action-item')].find((x) => { const l = x.querySelector('.action-label'); return !!l && new RegExp(re).test(l.getAttribute('aria-label') || ''); });
  if (!a) return null;
  const b = a.querySelector('.badge-content');
  return { value: b && b.offsetParent ? Number(b.innerText.trim()) || 0 : 0, label: (a.querySelector('.action-label') || {}).getAttribute('aria-label') || '' };
}

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until, sleep } = T;
  const prof = windowFor(T, 'sched-approve-notice');
  const store = storeOf(prof.base);
  let w = null;
  const ids = [];
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    const c = await k.conversation();
    if (!c) return;
    const cwd = await w.call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;');
    const { machineId, machineLabel } = require(path.join(ROOT, 'src', 'schedules', 'machine.js'));
    const real = fs.realpathSync(cwd);
    const key = `opencode:${c.id}`;
    const at = Date.now();
    const put = (name, fields) => {
      const id = crypto.randomBytes(6).toString('hex');
      ids.push(id);
      store.put({ id, revision: 1, name, machine: machineId(), machineLabel: machineLabel(),
        target: { kind: 'conversation', key, engine: 'opencode', sessionId: c.id, cwd, title: 'Kept title' }, prompt: 'Sum up what came in overnight.',
        schedule: { type: 'cron', cron: '3 9 1 1 *' }, tz: 'UTC', catchUp: true, expiresAt: at + 7 * 86400e3, whenClosed: false, permission: { recorded: '' },
        maxRunMinutes: 120, trust: { trusted: true, realPath: real, at }, createdAt: at, updatedAt: at, ...fields });
      return id;
    };
    const fillers = Array.from({ length: 10 }, (_, i) => put(`Report ${String(i + 1).padStart(2, '0')}`, { createdBy: { kind: 'user' }, approval: { state: 'approved', revision: 1, at } }));
    const f0 = await k.hostReady();
    const listed = f0 ? await k.until(f0, (r) => fillers.every((id) => !!(k.row(r, id) || {}).number), 45000) : null;
    if (!check(!!listed, `${NAME}: the view lists the user's ten tasks, numbered`, listed || (f0 && await k.read(f0)))) return;

    /* Nothing on the screen says what waits: the conversation's tab closed, the view's panel hidden, no toast. */
    await c.close();
    await k.exec('workbench.action.closePanel');
    await w.call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    const focused = () => w.call('return vscode.window.state.focused === true;');
    const fronted = await front(w.page, w.proc, focused);
    const has = await until(async () => ((await focused().catch(() => null)) === true ? true : null), 10000, 200);
    if (!check(!!has, `${NAME}: the window has the focus`, { fronted })) return;
    const before = await w.page.evaluate(barEntry, BAR).catch(() => null);

    // N1. The conversation asks for a task.
    const id = put('Daily digest', { createdBy: { kind: 'model', key, title: 'Digest asker' }, approval: { state: 'pending', revision: 1, at: 0 } });
    const note = await k.notice(ASKED, 120000);
    const num = (store.task(id) || {}).number;
    check(!!note && Number.isInteger(num) && new RegExp(`The conversation ".+" asked for the scheduled task #${num} "Daily digest"\\. It does not run until you approve it\\.$`).test(note.text)
      && note.buttons.join() === SHOW_TASK,
    `${NAME}: one notification names the conversation that asked and the task by its number and name, says it does not run until approved, with Show Task`, { note, num });
    const bar = await until(async () => { const b = await w.page.evaluate(barEntry, BAR).catch(() => null); return b && b.value === ((before && before.value) || 0) + 1 ? b : null; }, 30000, 300);
    check(!!bar, `${NAME}: the activity bar's Agent Tower - Conversations entry counts the task that waits`, { before, now: await w.page.evaluate(barEntry, BAR).catch(() => null) });
    check(!!bar && /1 scheduled task waits for your approval/.test(bar.label), `${NAME}: and its hover says a scheduled task waits for approval`, bar);
    await shot('scheduled-approve-notice-00-notice', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: NOTICES,
      expect: `A notification at the bottom right with an information icon: "[<time>] The conversation "<its title>" asked for the scheduled task #${num || '<n>'} "Daily digest". It does not run until you approve it." with the button Show Task. Nothing is cut off.` });
    await shot('scheduled-approve-notice-01-bar', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: ACTIVITYBAR,
      expect: `The activity bar on the left; the Agent Tower - Conversations icon (a speech bubble) carries a round badge with the number ${bar ? bar.value : '<n>'}. Nothing is cut off.` });

    // N2. Show Task.
    check(await k.pressNotice(ASKED, SHOW_TASK), `${NAME}: Show Task can be pressed`, await k.notices());
    const f = await k.frame();
    const opened = f ? await k.until(f, (r) => { const x = k.row(r, id); return !!x && x.open && /^Waiting for your approval/.test(x.status); }, 30000) : null;
    check(!!opened, `${NAME}: it opens the Scheduled tasks view on the task, its arrow open, waiting for approval`, opened ? k.row(opened, id) : f && await k.read(f));
    const sight = f ? await until(() => f.evaluate((i) => {
      const e = document.querySelector(`li.task[data-task="${i}"]`);
      if (!e) return null;
      const r = e.getBoundingClientRect();
      const s = document.scrollingElement || document.documentElement;
      return r.top >= 0 && r.bottom <= window.innerHeight && !e.hasAttribute('data-reveal') ? { top: Math.round(r.top), bottom: Math.round(r.bottom), view: window.innerHeight, scrolled: Math.round(s.scrollTop) } : null;
    }, id).catch(() => null), 15000, 300) : null;
    check(!!sight && sight.scrolled > 0, `${NAME}: the view is scrolled so that the task's row, below its fold, is in sight`, sight);
    await k.away();
    await k.toastsAway();
    await shot('scheduled-approve-notice-02-shown', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANEL,
      expect: 'The bottom panel on its Scheduled tasks tab, the view scrolled down its list of "Report" tasks so that "Daily digest", with its arrow open and "No runs yet." under it, is in sight, with "Waiting for your approval" in yellow and Approve… (filled) and Reject under it. Nothing cut off or overlapping.' });

    // N3. Approve.
    await k.act(f, id, 'approve');
    const sure = await until(() => k.dialog(), 10000);
    check(!!sure && /^Approve the scheduled task #\d+ "Daily digest"\?$/.test(sure.message), `${NAME}: Approve… asks, naming the task`, sure);
    if (sure) await k.pressDialog('Approve');
    const done = await k.until(f, (r) => { const x = k.row(r, id); return !!x && !x.status && !x.decide.length; }, 30000);
    check(!!done && (store.task(id) || { approval: {} }).approval.state === 'approved', `${NAME}: approved, the task waits no more`, store.task(id) && store.task(id).approval);
    const after = await until(async () => { const b = await w.page.evaluate(barEntry, BAR).catch(() => null); return b && b.value === ((before && before.value) || 0) ? b : null; }, 30000, 300);
    check(!!after, `${NAME}: the activity bar's count goes back`, { before, now: await w.page.evaluate(barEntry, BAR).catch(() => null) });

    // N4. Told once. Show Task closed the notification, as a notification's button does, so none is left in the list.
    await k.again();
    await sleep(1500);
    const all = (await k.allNotices()).filter((n) => n.text.includes(ASKED));
    check(all.length === 0, `${NAME}: the list read again tells it no more: no such notification since the one Show Task closed`, all);
  } finally {
    for (const id of ids) store.drop(id);
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
