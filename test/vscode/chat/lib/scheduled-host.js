// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-host of test/vscode/chat/run.js: what the Scheduled tasks view says while its tasks cannot run, in a
 * window of its own (lib/scheduled-kit.js) with agentTower.chat.scheduledTasks on and a task made through the form.
 *
 * - agentTower.chat.runInBackground off: a box over the list says no task runs, as only the background host runs them,
 *   with Open the Setting, which opens the Settings editor on that setting; enabled.json says runInBackground false.
 *   Turned on again, the box goes.
 * - Stop Background Conversations: the host stops, and the view says the background conversations are stopped and that
 *   the list is as it was last read; the task it listed last stays, its buttons greyed out, giving the banner's reason
 *   in their hover: the task cannot be changed now, and on Show All Runs, which changes nothing, the runs cannot be read
 *   now. With the pointer on the greyed-out Edit, which
 *   takes no pointer events, the page shows that hover text. The banner has Restart Background Process, as the banner of
 *   a host of an earlier build has.
 * - Restart Background Process on the banner starts the host again (the user's stop is let go, as by opening a
 *   conversation) and says so, and the view is as before.
 */
const path = require('path');
const { windowFor, storeOf, kit, PANEL, ROOT } = require('./scheduled-kit');

const NAME = 'scheduled-host';
const TASK = 'Host check';
const OFF_WORDS = 'Scheduled tasks do not run. Background running is off (agentTower.chat.runInBackground), and only the background process runs them.';
/* The view keeps the list it read before the stop, and the banner and the greyed buttons say why in the same words. */
const STOPPED_WORDS = 'The background conversations are stopped (Stop Background Conversations), so no task runs, and the list below is as it was last read.';
const LOCKED = 'The background conversations are stopped, so the task cannot be changed now';
/* Show All Runs changes nothing, so its hover says what it cannot do instead (src/scheduled-tasks/view.js historyOff). */
const RUNS_LOCKED = 'The background conversations are stopped, so the runs cannot be read now';
/* The why a greyed-out button of a task's row ends its hover with while the host does not answer. */
const lockedWhy = (act) => (act === 'history' ? RUNS_LOCKED : LOCKED);

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until } = T;
  const prof = windowFor(T, 'sched-host');
  const store = storeOf(prof.base);
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const hostUp = async () => (await askHost('conversations', { d: dirs(prof.base) }).catch(() => null)) !== null;
  let w = null;
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    const c = await k.conversation();
    if (!c) return;
    const task = await k.makeTask({ name: TASK, target: c.id, prompt: 'Look at the queue.', preset: 'daily', time: '07:30', tz: 'UTC', whenClosed: false });
    if (!task) return;
    let f = await k.view();
    if (!check(!!f && !!await k.until(f, (r) => !!k.row(r, task.id) && !r.banners.length, 30000), `${NAME}: the view lists the task, with no box over it`, f && await k.read(f))) return;

    // H1. Background running off.
    await k.setting('agentTower.chat.runInBackground', false);
    const off = await k.until(f, (r) => r.banners.some((b) => b.text.startsWith(OFF_WORDS)), 15000);
    const box = off && off.banners.find((b) => b.text.startsWith(OFF_WORDS));
    check(!!box && box.tone === 'warn' && box.buttons.map((b) => b.text).join() === 'Open the Setting' && !!k.row(off, task.id),
      `${NAME}: with agentTower.chat.runInBackground off, a box over the list says no task runs, with Open the Setting`, off || await k.read(f));
    const en = await until(() => { const e = store.enabled(); return e && e.runInBackground === false ? e : null; }, 10000);
    check(!!en && en.enabled === true, `${NAME}: and schedules/enabled.json says runInBackground false`, store.enabled());
    await k.toastsAway();
    await k.away();
    const rough = await k.look(f);
    check(rough.length === 0, `${NAME}: nothing of the box or the list is cut off, overlaps or reaches past its edge`, rough);
    await shot('scheduled-host-00-background-off', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANEL,
      expect: 'The bottom panel on its Scheduled tasks tab, the view across it: New Task, Pause All and Resume All, then a yellow-edged box "Scheduled tasks do not run. Background running is off '
        + '(agentTower.chat.runInBackground), and only the background process runs them." with an Open the Setting button, the setting\'s name in the editor\'s font, then '
        + 'the task "Host check" under "ws". The box\'s words wrap inside it; nothing is cut off or overlaps.' });
    await f.locator('.banner button[data-act="openBackground"]').first().click({ timeout: 5000 }).catch(() => {});
    const settingsTab = await until(async () => ((await k.tabs()).includes('Settings') ? true : null), 15000);
    check(!!settingsTab, `${NAME}: Open the Setting opens the Settings editor`, await k.tabs());
    await w.call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;').catch(() => {});
    await k.setting('agentTower.chat.runInBackground', true);
    f = (await k.view()) || f;
    const back = await k.until(f, (r) => !r.banners.length && !!k.row(r, task.id), 15000);
    check(!!back, `${NAME}: turned on again, the box goes`, back || await k.read(f));

    // H2. Stop Background Conversations.
    w.call('return vscode.commands.executeCommand("agentTower.chat.stopBackgroundConversations");', undefined, 60000).catch(() => {});
    if (await until(async () => { const d = await k.dialog(); return d && /background/i.test(`${d.message} ${d.detail}`) ? d : null; }, 15000)) await k.pressDialog('Stop');
    const stopped = await until(async () => (!(await hostUp()) ? true : null), 30000);
    check(!!stopped, `${NAME}: Stop Background Conversations stops the host`);
    const said = await k.until(f, (r) => r.banners.some((b) => b.text.startsWith(STOPPED_WORDS)), 60000);
    const kept = said ? k.row(said, task.id) : null;
    check(!!kept && kept.acts.every((b) => b.disabled && b.title.endsWith(lockedWhy(b.act))) && said.top.find((b) => b.act === 'pauseAll').disabled,
      `${NAME}: the view says the background conversations are stopped, and keeps the task, its buttons greyed out with why in their hover`, said || await k.read(f));
    const banner = said ? said.banners.find((b) => b.text.startsWith(STOPPED_WORDS)) : null;
    check(!!banner && banner.buttons.map((b) => `${b.act}:${b.text}:${b.disabled}`).join() === 'restartHost:Restart Background Process:false',
      `${NAME}: and the banner has Restart Background Process, as the banner of a host of an earlier build has`, banner);
    await k.toastsAway();
    const greyTip = await k.tip(f, task.id, 'edit');
    check(!!greyTip && greyTip.text === `Edit: ${LOCKED}` && greyTip.inside && greyTip.off,
      `${NAME}: with the pointer on the greyed-out Edit, the page shows why it cannot be used, inside the view and off the button`, greyTip);
    await shot('scheduled-host-02-tip-greyed', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANEL,
      expect: 'The bottom panel on its Scheduled tasks tab: the task "Host check" with its greyed-out buttons shown at its right, and by the pencil (Edit) a small box in VS Code\'s '
        + `hover colours with a thin border that says "Edit: ${LOCKED}", wrapped if it needs to, inside the view and not covering the button.` });
    await k.away();
    await k.toastsAway();
    await shot('scheduled-host-01-stopped', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANEL,
      expect: 'The bottom panel on its Scheduled tasks tab, the view across it: a yellow-edged box "The background conversations are stopped (Stop Background Conversations), so no task runs, '
        + 'and the list below is as it was last read. The background process starts again when you open a conversation." and a Restart Background Process button in it, over the task '
        + '"Host check", Pause All greyed out. Nothing is cut off or overlaps.' });

    // H3. Restart Background Process on the banner starts the host again.
    await k.exec('notifications.clearAll');
    await f.locator('.banner button[data-act="restartHost"]').first().click({ timeout: 5000 })
      .catch(() => f.evaluate(() => { const x = document.querySelector('.banner button[data-act="restartHost"]'); if (x) x.click(); }).catch(() => {}));
    const up = await until(async () => ((await hostUp()) ? true : null), 60000);
    const told = await k.notice('Started the background process.', 30000);
    check(!!up && !!told, `${NAME}: Restart Background Process on the banner starts the background process again and says so`, { up, notices: await k.notices() });
    f = (await k.view()) || f;
    const live = await k.until(f, (r) => !r.banners.length && (() => { const x = k.row(r, task.id); return !!x && x.acts.every((b) => !b.disabled); })(), 60000);
    check(!!live, `${NAME}: and the view is as before, the task's buttons live`, live || await k.read(f));
    await c.close();
  } finally {
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
