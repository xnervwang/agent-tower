// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-view of test/vscode/chat/run.js: agentTower.chat.scheduledTasks shows and hides the Scheduled tasks view
 * and its three commands, in a window of its own (lib/scheduled-kit.js) that starts with the setting off.
 *
 * - Off: the Agent Tower - Conversations container has the session list alone, the command palette lists none of New
 *   Scheduled Task, Show Scheduled Tasks and Pause All Scheduled Tasks, no schedules/enabled.json is written, and Show
 *   Scheduled Tasks run through the API says the tasks are off.
 * - On: the container shows the Scheduled tasks view, the palette lists the three, and the window writes enabled.json
 *   with enabled and runInBackground true.
 * - No host: the window starts with a file where the folder of the host's copies goes (scheduled-kit.js blockHost), so
 *   that each start of a host fails and none runs; the user did not stop the background conversations. This stands for
 *   a host that went away without that stop (one that crashed, or was ended from outside), which a window with a
 *   session list starts again only at that list's next reading of the conversations, up to a minute or so later, and
 *   for one that cannot start. The window starts a host as soon as its session list first lists the conversations, as
 *   the extension activates, so with nothing in the way the view never sees this. The view says the host is not
 *   running, with Try Again, and Pause All greyed out; the picture's words name the session list's notes as it shows
 *   them then (an agent that did not list its conversations in time, as no host answers its listing).
 * - The file goes. Once a conversation has started the host, Try Again reads the list, and the view says it has no task
 *   yet, New Task to make one and Pause All greyed out. Nothing in it is cut off or overlaps.
 * - Off again: the view and the commands go, and enabled.json says enabled false.
 */
const path = require('path');
const { windowFor, storeOf, blockHost, kit, SIDEBAR, ROOT } = require('./scheduled-kit');
const sessionList = require('./session-list');

const NAME = 'scheduled-view';
const OFF_WORDS = 'Scheduled tasks are off. Turn on agentTower.chat.scheduledTasks to use them.';
const GONE_WORDS = 'The background host is not running, so no task runs and the list cannot be read.';
/* The session list's note for a source that gave no list (src/session-list.js listOne). */
const UNLISTED = /did not list its conversations in time$/;

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until } = T;
  const prof = windowFor(T, 'sched-view', { settings: { 'agentTower.chat.scheduledTasks': false } });
  const store = storeOf(prof.base);
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const hostUp = async () => (await askHost('conversations', { d: dirs(prof.base) }).catch(() => null)) !== null;
  /* The session list's warning notes, for the picture's words: once one of them says a source gave no list, or what
     there is after 15 s. */
  const listNotes = async (win) => {
    const fr = await sessionList.create({ page: win.page, call: win.call, until, sleep: t.sleep }).frame();
    if (!fr) return [];
    const read = () => fr.evaluate(() => [...document.querySelectorAll('.sl-notes .sl-note.sl-warn')].map((n) => n.textContent.trim())).catch(() => []);
    return (await until(async () => { const got = await read(); return got.some((x) => UNLISTED.test(x)) ? got : null; }, 15000, 500)) || read();
  };
  const blocked = blockHost(prof.base);
  let w = null;
  try {
    w = await prof.start();
    const k = kit(w, T, prof);

    // V1. Off.
    const offPanes = await k.panes();
    check(!offPanes.some((x) => /^scheduled tasks$/i.test(x)), `${NAME}: with agentTower.chat.scheduledTasks off, the Agent Tower - Conversations container has no Scheduled tasks view`, offPanes);
    const offRows = await k.palette('Scheduled Task');
    check(!!offRows && k.listed(offRows).length === 0, `${NAME}: and the command palette lists none of its three commands`, offRows);
    check(store.enabled() === null, `${NAME}: and no schedules/enabled.json is written for a setting that was never on`, store.enabled());
    /* With the setting off the command answers with its notification's promise (window.js offNotice), which VS Code
       settles only once the notification closes: it is started here and waited for after Clear All closes it. */
    const offShow = k.exec('agentTower.showScheduledTasks').then(() => true, () => false);
    const told = await k.notice(OFF_WORDS, 10000);
    check(!!told, `${NAME}: Show Scheduled Tasks run while the setting is off says the tasks are off`, await k.notices());
    await k.exec('notifications.clearAll');
    check(await offShow, `${NAME}: and the command is done once its notification is closed`);

    // V2. On.
    await k.setting('agentTower.chat.scheduledTasks', true);
    const shown = await until(async () => ((await k.hasPane()) ? true : null), 15000);
    check(!!shown, `${NAME}: turned on, the container shows the Scheduled tasks view`, await k.panes());
    const onRows = await k.palette('Scheduled Task');
    check(!!onRows && k.listed(onRows).length === 3, `${NAME}: and the command palette lists New Scheduled Task, Show Scheduled Tasks and Pause All Scheduled Tasks`, onRows);
    const written = await until(() => { const e = store.enabled(); return e && e.enabled === true ? e : null; }, 10000);
    check(!!written && written.runInBackground === true && Number.isInteger(written.format) && !!written.writer,
      `${NAME}: and the window writes schedules/enabled.json with enabled and runInBackground true, its format and its writer`, store.enabled());

    // V3. No host: none can start while the file is in the way.
    check(blocked.ok, `${NAME}: a file stands where the folder of the host's copies goes, so that no window starts a host`, blocked.why || blocked.at);
    check(!await hostUp(), `${NAME}: and no conversation host runs, though the session list asked for one as the extension activated`);
    const f = await k.view();
    if (!check(!!f, `${NAME}: Show Scheduled Tasks shows the view's page`)) return;
    const gone = await k.until(f, (r) => r.banners.some((b) => b.text.includes(GONE_WORDS)), 45000);
    const b = gone && gone.banners.find((x) => x.text.includes(GONE_WORDS));
    check(!!b && b.tone === 'warn' && b.buttons.map((x) => x.text).join() === 'Try Again' && !gone.groups.length,
      `${NAME}: with no host running, and none stopped by the user, the view says the host is not running, with Try Again`, gone || await k.read(f));
    check(!!gone && gone.top.find((x) => x.act === 'pauseAll').disabled, `${NAME}: and Pause All is greyed out`, gone && gone.top);
    const notes = await listNotes(w);
    await k.away();
    check((await k.look(f)).length === 0, `${NAME}: nothing of the view's page is cut off, overlaps or reaches past its edge while no host answers`, await k.look(f));
    const said = notes.length ? ` and the yellow note${notes.length === 1 ? '' : 's'} ${notes.map((x) => `"${x}"`).join(', ')}` : '';
    await shot('scheduled-view-00-no-host', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: SIDEBAR,
      expect: `The side bar with the Agent Tower - Conversations container: the session list with no conversation${said}, `
        + 'and under it a SCHEDULED TASKS view with New Task (filled) and a greyed '
        + 'Pause All, then a yellow-edged box "The background host is not running, so no task runs and the list cannot be read. It starts when a conversation opens." '
        + 'with a Try Again button. Nothing is cut off or overlaps.' });
    check(blocked.release(), `${NAME}: the file goes, so that the next request that needs a host starts one`, blocked.at);

    // V4. A conversation starts the host; Try Again reads the list.
    const c = await k.conversation();
    if (!c) return;
    let g = await k.view();
    const tried = await until(async () => {
      const r = await k.read(g);
      if (r && !r.banners.length && /^No scheduled tasks yet\./.test(r.empty)) return r;
      if (r && r.banners.some((b) => b.buttons.some((x) => x.act === 'retry'))) await g.locator('.banner button[data-act="retry"]').first().click({ timeout: 3000 }).catch(() => {});
      g = (await k.frame(3000)) || g;
      return null;
    }, 60000, 1000);
    check(!!tried, `${NAME}: once a conversation runs in the host, Try Again reads the list, and the view says there is no task yet`, tried || await k.read(g));
    const top = tried ? tried.top : [];
    check(top.map((x) => x.text).join() === 'New Task,Pause All' && !top[0].disabled && top[1].disabled && top[1].title === 'No task is active',
      `${NAME}: with New Task to make one, and Pause All greyed out with no task active`, top);
    await k.away();
    const rough = await k.look(g);
    check(rough.length === 0, `${NAME}: nothing of the empty view is cut off, overlaps or reaches past its edge`, rough);
    await shot('scheduled-view-01-empty', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: SIDEBAR,
      expect: 'The side bar with the session list listing one OpenCode conversation, and under it a SCHEDULED TASKS view with New Task (filled), a greyed Pause All and '
        + '"No scheduled tasks yet. A task sends a prompt to one of your conversations at the times you choose, also while no VS Code window is open." in grey. No box above '
        + 'the list. Nothing is cut off or overlaps.' });
    await c.close();

    // V5. Off again.
    await k.setting('agentTower.chat.scheduledTasks', false);
    const hidden = await until(async () => (!(await k.hasPane()) ? true : null), 15000);
    check(!!hidden, `${NAME}: turned off again, the Scheduled tasks view goes`, await k.panes());
    const againRows = await k.palette('Scheduled Task');
    check(!!againRows && k.listed(againRows).length === 0, `${NAME}: and the command palette lists none of its commands`, againRows);
    const off = await until(() => { const e = store.enabled(); return e && e.enabled === false ? e : null; }, 10000);
    check(!!off, `${NAME}: and schedules/enabled.json says enabled false`, store.enabled());
  } finally {
    blocked.release();
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
