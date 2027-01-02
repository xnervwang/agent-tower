// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-model-delete of test/vscode/chat/run.js: a model's delete of a scheduled task, in a window of its own
 * (lib/scheduled-kit.js) with agentTower.chat.scheduledTasks on. The step puts two tasks for an OpenCode conversation on
 * the run's fake backend in the host's files, approved and active: one its model made, and one the user made. The
 * conversation then deletes each with the plugin's schedule_delete tool, which the fake backend plays as a call and
 * answers with the plugin's own script (chat/test/vscode/fake-backend.js), so the host confirms the request from the
 * conversation's own events as it does a real model's.
 *
 * - The task its model made goes: the tool says so, its row leaves the view and its files the host's folder, and no
 *   notification comes.
 * - The task the user made is paused: the tool says the user decides, its row says "Paused: its conversation asked to
 *   stop it", and one notification names the conversation as the view's row does and the task by its number and name,
 *   with Delete and Keep. Keep puts the task back: its row has its next run again, and the host's state is active.
 * - Deleted again, it is paused again with a new notification, and its Delete removes it, with no dialog after it.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { windowFor, storeOf, kit, NOTICES, PANEL, ROOT } = require('./scheduled-kit');

const NAME = 'scheduled-model-delete';
const ASKED = 'asked to delete the scheduled task';
const PAUSED = 'Paused: its conversation asked to stop it';

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until } = T;
  const prof = windowFor(T, 'sched-model-delete');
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
    const put = (name, createdBy) => {
      const id = crypto.randomBytes(6).toString('hex');
      ids.push(id);
      store.put({ id, revision: 1, name, machine: machineId(), machineLabel: machineLabel(),
        target: { kind: 'conversation', key, engine: 'opencode', sessionId: c.id, cwd, title: 'Kept title' }, prompt: 'Look at the queue.',
        schedule: { type: 'cron', cron: '3 9 1 1 *' }, tz: 'UTC', catchUp: true, expiresAt: at + 7 * 86400e3, whenClosed: false, permission: { recorded: '' },
        maxRunMinutes: 120, createdBy, approval: { state: 'approved', revision: 1, at }, trust: { trusted: true, realPath: real, at }, createdAt: at, updatedAt: at });
      return id;
    };
    const own = put('Own check', { kind: 'model', key });
    const users = put('Inbox sweep', { kind: 'user' });
    const f = await k.again();
    const listed = f ? await k.until(f, (r) => { const a = k.row(r, own), b = k.row(r, users); return !!a && !!b && !!a.number && !!b.number && !!b.next; }, 45000) : null;
    if (!check(!!listed, `${NAME}: the view lists both tasks, numbered and active`, listed || (f && await k.read(f)))) return;

    /* What the tool answered, from the fake backend's record of the conversation. */
    const db = path.join(prof.env.AGENT_TOWER_CHAT_HOME, 'fake-backend.json');
    const answers = () => {
      try {
        const s = JSON.parse(fs.readFileSync(db, 'utf8')).sessions[c.id] || {};
        return (s.events || []).filter((e) => e && e.type === 'toolResult' && /^(Deleted|Paused|Not changed|Stopped|Not done|Unclear)/.test(String(e.content || ''))).map((e) => String(e.content));
      } catch (_) { return null; }
    };
    const idle = () => until(async () => { const s = await c.state().catch(() => null); return s && s.status === 'idle' ? s : null; }, 30000, 300);
    const remove = async (id, n) => {
      await c.send(`Use the schedule_delete tool to delete the scheduled task ${id}.`);
      const said = await until(() => { const a = answers(); return a && a.length >= n ? a[n - 1] : null; }, 70000, 300);
      await idle();
      return said;
    };

    // M1. The task its model made goes.
    await k.toastsAway();
    const gone = await remove(own, 1);
    check(!!gone && gone.startsWith(`Deleted: the task (id ${own})`), `${NAME}: the tool says the task the conversation made was deleted`, gone);
    const left = await k.until(f, (r) => !k.row(r, own) && !!k.row(r, users), 30000);
    check(!!left && !store.task(own) && !store.state(own), `${NAME}: its row leaves the view, and its files the host's folder`, left ? null : { task: store.task(own), state: store.state(own) });
    check(!(await k.notices()).some((n) => n.text.includes(ASKED)), `${NAME}: and no notification asks about it`, await k.notices());

    // M2. The task the user made is paused, and the user asked; Keep.
    const paused = await remove(users, 2);
    check(!!paused && paused.startsWith(`Paused: the task (id ${users})`) && /notification/.test(paused), `${NAME}: the tool says the user's task is paused for the user to decide`, paused);
    const stopped = await k.until(f, (r) => (k.row(r, users) || {}).status === PAUSED, 30000);
    const row = stopped ? k.row(stopped, users) : null;
    check(!!row && (store.state(users) || {}).pausedReason === 'model', `${NAME}: its row says "${PAUSED}"`, row || await k.read(f));
    const note = await k.notice(ASKED, 30000);
    const want = row ? `The conversation "${row.target}" asked to delete the scheduled task ${row.number} "Inbox sweep". It did not make that task, so the task is paused until you choose. `
      + 'Delete removes it; its conversation stays as it is. Keep lets it run on its schedule again.' : '';
    check(!!note && !!want && note.text.endsWith(want) && note.buttons.join() === 'Delete,Keep',
      `${NAME}: one notification names the conversation as the row does and the task by its number and name, with Delete and Keep`, { note, want });
    /* The picture first, while the toast shows: opening the list of notifications below hides it. */
    await shot('scheduled-model-delete-00-notice', { on: w.page, features: ['scheduled-tasks'], part: NOTICES,
      expect: `A notification at the bottom right with a warning icon: "[<time>] The conversation "<its title>" asked to delete the scheduled task ${row ? row.number : '#<n>'} "Inbox sweep". It did not make that task, so the task is paused until you choose. Delete removes it; its conversation stays as it is. Keep lets it run on its schedule again." with the buttons Delete and Keep. Nothing is cut off.` });
    const all = (await k.allNotices()).filter((n) => n.text.includes(ASKED));
    check(all.length === 1, `${NAME}: only one such notification`, all);
    check(await k.pressNotice(ASKED, 'Keep'), `${NAME}: Keep can be pressed`, await k.notices());
    const kept = await k.until(f, (r) => { const x = k.row(r, users); return !!x && x.status !== PAUSED && !!x.next; }, 30000);
    check(!!kept && (store.state(users) || {}).status === 'active' && !(store.state(users) || {}).pausedReason, `${NAME}: Keep puts it back running, with its next run`,
      { row: kept && k.row(kept, users), state: store.state(users) });

    // M3. Deleted again, and Delete in the notification.
    await w.call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    const again = await remove(users, 3);
    check(!!again && again.startsWith('Paused: '), `${NAME}: a second delete pauses it again`, again);
    const second = await k.notice(ASKED, 30000);
    check(!!second, `${NAME}: with a new notification`, await k.allNotices());
    check(await k.pressNotice(ASKED, 'Delete'), `${NAME}: Delete can be pressed`, await k.notices());
    const removed = await k.until(f, (r) => !k.row(r, users), 30000);
    check(!!removed && !store.task(users), `${NAME}: Delete in the notification removes the task, its row gone`, removed ? store.task(users) : await k.read(f));
    check(!(await k.dialog()), `${NAME}: with no dialog after it`, await k.dialog());
    await k.toastsAway();
    await shot('scheduled-model-delete-01-gone', { on: w.page, features: ['scheduled-tasks'], part: PANEL,
      expect: 'The bottom panel on its Scheduled tasks tab, the view across it: New Task (filled), a greyed Pause All, Resume All and the Run While Closed button on the top row, then '
        + '"No scheduled tasks yet. ..." in grey, with no task left. Nothing is cut off or overlaps.' });
    await c.close();
  } finally {
    for (const id of ids) store.drop(id);
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
