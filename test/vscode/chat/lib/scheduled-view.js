// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-view of test/vscode/chat/run.js: agentTower.chat.scheduledTasks, on by default, shows and hides the
 * bottom panel's Scheduled tasks tab, where the Scheduled tasks view is alone, and its three commands, in a window of its
 * own (lib/scheduled-kit.js) whose user settings never set it.
 *
 * - Not set: the bottom panel has a Scheduled tasks tab, after the Conversations tab, which keeps its views: Conversations
 *   and Answer, and Resources too while some conversation on the machine has registered something (src/resources-view.js;
 *   nothing has in this window's home, so it is not there); the Agent Tower - Conversations container in the side bar
 *   has the session list alone; the command palette lists none of New Scheduled Task, Show Scheduled Tasks and Pause
 *   All Scheduled Tasks, which the view's own buttons run; and the window writes schedules/enabled.json with enabled and runInBackground true, with
 *   newConversations true as agentTower.chat.scheduledNewConversations is on by default, and deleteAfterMinutes 10,
 *   agentTower.temporaryConversations.deleteAfterMinutes's default.
 * - Off: the tab goes, the palette lists none of the three, enabled.json says enabled false, and Show Scheduled Tasks
 *   run through the API says the tasks are off.
 * - On: the tab comes back, the palette still lists none of the three, and enabled.json says enabled true.
 * - No host: the window starts with a file where the folder of the host's copies goes (scheduled-kit.js blockHost), so
 *   that each start of a host fails and none runs; the user did not stop the background conversations. This stands for
 *   a host that went away without that stop (one that crashed, or was ended from outside), which a window with a
 *   session list starts again only at that list's next reading of the conversations, up to a minute or so later, and
 *   for one that cannot start. The window starts a host as soon as its session list first lists the conversations, as
 *   the extension activates, so with nothing in the way the view never sees this. The view says the host is not
 *   running, with Try Again, and Pause All greyed out.
 * - The file goes. Once a conversation has started the host, Try Again reads the list, and the view says it has no task
 *   yet, New Task to make one, Pause All greyed out, and the toggle button Run While Closed, not pressed while the user
 *   has not allowed it, on the same row. Its first answer already says that a task can also start a new conversation
 *   or run a command, as enabled.json has both on, though the host's scheduler made its first pass before the window
 *   reached it. Nothing in it is cut off or overlaps.
 * - Another window turns the tasks off: enabled.json is written with enabled false, as a window whose
 *   agentTower.chat.scheduledTasks is off writes it as it starts. The host then runs no task, and once the view reads
 *   the list again (the host's next pass tells it, or its own next reading) a box over the list says that no task runs
 *   and why, with nothing cut off or overlapping. The file written back, the box goes the same way. The host's other
 *   reason for running none, Agent Tower taken for uninstalled, is not there while a window asks: a window's request
 *   reaches it (src/agent-host/schedules.js blocked), so test/parts/66d-scheduled-view-idle.js covers that box.
 * - Off again: the tab and the commands go, and enabled.json says enabled false.
 *
 * Its two pictures take the whole bottom panel, its tabs over the view, to show where the view is.
 */
const fs = require('fs');
const path = require('path');
const { windowFor, storeOf, blockHost, kit, PANEL, ROOT } = require('./scheduled-kit');

const NAME = 'scheduled-view';
const SETTING = 'agentTower.chat.scheduledTasks';
const OFF_WORDS = 'Scheduled tasks are off. Turn on agentTower.chat.scheduledTasks to use them.';
const GONE_WORDS = 'The background process is not running, so no task runs and the list cannot be read.';
const IDLE_WORDS = 'Scheduled tasks do not run.';
const SWITCHED_WORDS = 'Another window turned them off, as agentTower.chat.scheduledTasks or agentTower.chat.runInBackground is off in it: turn it on there, or reload this window.';
const scheduled = (x) => /^scheduled tasks$/i.test(x);
const tabbed = (x) => /^scheduled tasks\b/i.test(x);

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until } = T;
  const prof = windowFor(T, 'sched-view', { settings: { [SETTING]: undefined } });
  const store = storeOf(prof.base);
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const hostUp = async () => (await askHost('conversations', { d: dirs(prof.base) }).catch(() => null)) !== null;
  const blocked = blockHost(prof.base);
  let w = null;
  try {
    w = await prof.start();
    const k = kit(w, T, prof);

    // V0. Not set: on, as package.json has it.
    let own = null;
    try { own = JSON.parse(fs.readFileSync(path.join(prof.user, 'User', 'settings.json'), 'utf8')); } catch (_) { /* not written */ }
    check(!!own && !(SETTING in own), `${NAME}: the window's user settings do not set ${SETTING}`, own && Object.keys(own));
    const tabs = (await until(async () => { const p = await k.panelTabs(); return p.some(tabbed) ? p : null; }, 15000)) || await k.panelTabs();
    const talks = tabs.findIndex((x) => /^conversations\b/i.test(x));
    check(talks >= 0 && tabs.findIndex(tabbed) > talks,
      `${NAME}: with ${SETTING} not set, the bottom panel has a Scheduled tasks tab of its own, after the Conversations tab`, tabs);
    /* Resources is in the panel only while a registration is on the machine (src/resources.js anyRegistered()). */
    const { createResources } = require(path.join(ROOT, 'src', 'resources.js'));
    const registered = createResources({ home: () => prof.env.AGENT_TOWER_CHAT_HOME }).anyRegistered();
    const views = registered ? 'conversations,answer,resources' : 'conversations,answer';
    const panes = (await until(async () => { const p = await k.panes(); return p.map((x) => x.toLowerCase()).join() === views ? p : null; }, 10000)) || await k.panes();
    check(panes.map((x) => x.toLowerCase()).join() === views,
      registered ? `${NAME}: and the Conversations tab keeps its three views, Conversations, Answer and Resources, as a conversation has registered something`
        : `${NAME}: and the Conversations tab keeps its views, Conversations and Answer, without Resources while no conversation has registered anything`,
      { panes, registered });
    const side = await k.sidePanes();
    check(!side.some(scheduled), `${NAME}: and the Agent Tower - Conversations container in the side bar has no Scheduled tasks view`, side);
    const setRows = await k.palette('Scheduled Task');
    check(!!setRows && k.listed(setRows).length === 0, `${NAME}: and the command palette lists none of New Scheduled Task, Show Scheduled Tasks and Pause All Scheduled Tasks, which the view's buttons run`, setRows);
    const first = await until(() => { const e = store.enabled(); return e && e.enabled === true ? e : null; }, 10000);
    check(!!first && first.runInBackground === true && Number.isInteger(first.format) && !!first.writer,
      `${NAME}: and the window writes schedules/enabled.json with enabled and runInBackground true, its format and its writer`, store.enabled());
    check(!!first && first.newConversations === true && first.deleteAfterMinutes === 10,
      `${NAME}: with newConversations true, agentTower.chat.scheduledNewConversations being on by default, and deleteAfterMinutes 10`, store.enabled());

    // V1. Off.
    await k.setting(SETTING, false);
    const hidden = await until(async () => (!(await k.hasTab()) ? true : null), 15000);
    check(!!hidden, `${NAME}: turned off, the Scheduled tasks tab goes from the bottom panel`, await k.panelTabs());
    const offRows = await k.palette('Scheduled Task');
    check(!!offRows && k.listed(offRows).length === 0, `${NAME}: and the command palette lists none of its three commands`, offRows);
    const offFile = await until(() => { const e = store.enabled(); return e && e.enabled === false ? e : null; }, 10000);
    check(!!offFile, `${NAME}: and schedules/enabled.json says enabled false`, store.enabled());
    /* With the setting off the command answers with its notification's promise (window.js offNotice), which VS Code
       settles only once the notification closes: it is started here and waited for after Clear All closes it. */
    const offShow = k.exec('agentTower.showScheduledTasks').then(() => true, () => false);
    const told = await k.notice(OFF_WORDS, 10000);
    check(!!told, `${NAME}: Show Scheduled Tasks run while the setting is off says the tasks are off`, await k.notices());
    await k.exec('notifications.clearAll');
    check(await offShow, `${NAME}: and the command is done once its notification is closed`);

    // V2. On.
    await k.setting(SETTING, true);
    const shown = await until(async () => ((await k.hasTab()) ? true : null), 15000);
    check(!!shown, `${NAME}: turned on, the bottom panel has the Scheduled tasks tab again`, await k.panelTabs());
    const onRows = await k.palette('Scheduled Task');
    check(!!onRows && k.listed(onRows).length === 0, `${NAME}: and the command palette still lists none of the three commands`, onRows);
    const written = await until(() => { const e = store.enabled(); return e && e.enabled === true ? e : null; }, 10000);
    check(!!written && written.runInBackground === true, `${NAME}: and schedules/enabled.json says enabled true`, store.enabled());

    // V3. No host: none can start while the file is in the way.
    check(blocked.ok, `${NAME}: a file stands where the folder of the host's copies goes, so that no window starts a host`, blocked.why || blocked.at);
    check(!await hostUp(), `${NAME}: and no conversation host runs, though the session list asked for one as the extension activated`);
    const f = await k.view();
    if (!check(!!f, `${NAME}: Show Scheduled Tasks shows the view's page`)) return;
    const gone = await k.until(f, (r) => r.banners.some((b) => b.text.includes(GONE_WORDS)), 45000);
    const b = gone && gone.banners.find((x) => x.text.includes(GONE_WORDS));
    check(!!b && b.tone === 'warn' && b.buttons.map((x) => x.text).join() === 'Try Again' && !gone.groups.length,
      `${NAME}: with no host running, and none stopped by the user, the view says the host is not running, with Try Again`, gone || await k.read(f));
    check(!!gone && gone.top.find((x) => x.act === 'pauseAll').disabled && gone.top.find((x) => x.act === 'resumeAll').disabled, `${NAME}: and Pause All and Resume All are greyed out`, gone && gone.top);
    await k.toastsAway();
    await k.away();
    check((await k.look(f)).length === 0, `${NAME}: nothing of the view's page is cut off, overlaps or reaches past its edge while no host answers`, await k.look(f));
    await shot('scheduled-view-00-no-host', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANEL,
      expect: 'The bottom panel on its Scheduled tasks tab, after Conversations among its tabs, the view across it: New Task '
        + '(filled), a greyed Pause All, a greyed Resume All and Run While Closed at the right end of the row, then a yellow-edged box "The background process is not running, so no task runs and the list cannot be read. It starts when a '
        + 'conversation opens." with a Try Again button. Nothing is cut off or overlaps.' });
    check(blocked.release(), `${NAME}: the file goes, so that the next request that needs a host starts one`, blocked.at);

    // V4. A conversation starts the host; Try Again reads the list.
    const c = await k.conversation();
    if (!c) return;
    let g = await k.view();
    const tried = await until(async () => {
      const r = await k.read(g);
      if (r && !r.banners.length && /^No scheduled tasks yet\./.test(r.empty)) return r;
      if (r && r.banners.some((x) => x.buttons.some((y) => y.act === 'retry'))) await g.locator('.banner button[data-act="retry"]').first().click({ timeout: 3000 }).catch(() => {});
      g = (await k.frame(3000)) || g;
      return null;
    }, 60000, 1000);
    check(!!tried, `${NAME}: once a conversation runs in the host, Try Again reads the list, and the view says there is no task yet`, tried || await k.read(g));
    const top = tried ? tried.top : [];
    check(top.map((x) => x.text).join() === 'New Task,Pause All,Resume All,Run While Closed' && !top[0].disabled && top[1].disabled && top[1].title === 'No task is active'
      && top[2].disabled && top[2].title === 'No task the last Pause All paused is still paused',
    `${NAME}: with New Task to make one, Pause All greyed out with no task active, Resume All greyed out with none that Pause All paused, and Run While Closed`, top);
    const tg = tried ? tried.toggle : null;
    check(!!tg && tg.pressed === 'false' && tg.act === 'allowClosed' && !tg.disabled && tg.sameLine && tg.words && !tg.icon
      && /^Runs scheduled tasks even while VS Code is closed.*Off now: tasks run only while VS Code is open\.$/.test(tg.title),
    `${NAME}: Run While Closed is not pressed while the user has not allowed it, on the row with its words, its hover text saying how the system starts the background process`, tg);
    check(!!tried && /^No scheduled tasks yet\. At the times you choose, a task sends a prompt to one of your conversations\b[^.]*\.$/.test(tried.empty) && !/VS Code/.test(tried.empty),
      `${NAME}: the empty view says what a task does, and with Run While Closed not pressed nothing of running while VS Code is closed`, tried && tried.empty);
    /* The host that came back answers with the switches enabled.json has now, not with those of its last pass: its
       scheduler's lines of the host's log say what it knew when. */
    const hostSaid = () => { try { return fs.readFileSync(path.join(dirs(prof.base).run, 'host.log'), 'utf8').split('\n').filter((l) => /scheduled tasks/.test(l)).slice(-20); } catch (e) { return [e.message]; } };
    const sw = store.enabled();
    check(!!tried && sw.newConversations === true && sw.commands === true
      && tried.empty === 'No scheduled tasks yet. At the times you choose, a task sends a prompt to one of your conversations, starts a new conversation with it, or runs a command.',
    `${NAME}: with enabled.json saying tasks that start a new conversation and tasks that run a command are on, the empty view's first answer from the host that came back says a task can do those too`,
    { empty: tried && tried.empty, enabled: sw, host: hostSaid() });
    await k.toastsAway();
    await k.away();
    const rough = await k.look(g);
    check(rough.length === 0, `${NAME}: nothing of the empty view is cut off, overlaps or reaches past its edge`, rough);
    await shot('scheduled-view-01-empty', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANEL,
      expect: 'The bottom panel on its Scheduled tasks tab, after Conversations among its tabs, the view across it: New Task '
        + '(filled), a greyed Pause All, a greyed Resume All and, at the right end of the same row, a button "Run While Closed" drawn as an ordinary button (not pressed, no check mark), then "No scheduled tasks yet. At the times you choose, a task sends a prompt to one of your conversations, '
        + 'starts a new conversation with it, or runs a command." in grey, with nothing said of VS Code being closed. No box above the list. Nothing is cut off or overlaps.' });

    // V4a. Another window turns the tasks off: the host runs none, and the view says so over the list until they run again.
    const enabledAt = path.join(store.root, 'enabled.json');
    const kept = fs.readFileSync(enabledAt, 'utf8');
    /* As a window writes it (src/scheduled-tasks/enabled.js): a new file renamed over the old one. */
    const put = (text) => { const t = `${enabledAt}.${process.pid}.tmp`; fs.writeFileSync(t, text, { mode: 0o600 }); fs.renameSync(t, enabledAt); };
    /* What a window whose agentTower.chat.scheduledTasks is off writes as it starts. */
    put(`${JSON.stringify({ ...JSON.parse(kept), enabled: false })}\n`);
    const idleLine = (r) => r && r.banners.find((x) => x.text.startsWith(IDLE_WORDS));
    const idle = await until(async () => { const r = await k.read(g); return idleLine(r) ? r : null; }, 75000, 1000);
    const ib = idle && idleLine(idle);
    check(!!ib && ib.tone === 'warn' && ib.text === `${IDLE_WORDS} ${SWITCHED_WORDS}` && !ib.buttons.length && /^No scheduled tasks yet\./.test(idle.empty),
      `${NAME}: with enabled.json turned off as another window turns it off, the host runs no task, and a box over the list says so and why`, { read: idle || await k.read(g), enabled: store.enabled(), host: hostSaid() });
    await k.toastsAway();
    await k.away();
    check((await k.look(g)).length === 0, `${NAME}: nothing of the box or the empty view is cut off, overlaps or reaches past its edge`, await k.look(g));
    await shot('scheduled-view-03-turned-off', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANEL,
      expect: 'The bottom panel on its Scheduled tasks tab, the view across it: New Task (filled), a greyed Pause All, a greyed Resume All and Run While Closed at the right end of the row, '
        + 'then a yellow-edged box "Scheduled tasks do not run. Another window turned them off, as agentTower.chat.scheduledTasks or agentTower.chat.runInBackground is off in it: turn it on there, '
        + 'or reload this window." with "Scheduled tasks do not run." in bold and the two settings\' names in the editor\'s font, then "No scheduled tasks yet. …" in grey. '
        + 'The box\'s words wrap inside it; nothing is cut off or overlaps.' });
    put(kept);
    const running = await until(async () => { const r = await k.read(g); return r && !r.banners.length && /^No scheduled tasks yet\./.test(r.empty) ? r : null; }, 75000, 1000);
    check(!!running, `${NAME}: turned on again in enabled.json, the host runs the tasks, and the box goes`, { read: running || await k.read(g), enabled: store.enabled(), host: hostSaid() });

    // V4b. The tab's own icon, which VS Code draws when the panel's tabs show no words.
    await k.setting('workbench.panel.showLabels', false);
    const tabIcon = await until(() => w.page.evaluate(() => {
      const a = [...document.querySelectorAll('.part.panel .composite-bar .action-label')].find((x) => /^scheduled tasks\b/i.test(x.getAttribute('aria-label') || ''));
      if (!a) return null;
      const st = getComputedStyle(a);
      return { label: a.getAttribute('aria-label'), classes: a.className, mask: st.maskImage || st.webkitMaskImage || '' };
    }).catch(() => null), 10000, 300);
    check(!!tabIcon && /scheduled-tasks\.svg/.test(tabIcon.mask) && !/\bcodicon-calendar\b/.test(tabIcon.classes),
      `${NAME}: with the panel's tabs drawn as icons, the Scheduled tasks tab is its own calendar icon, images/scheduled-tasks.svg`, tabIcon);
    await k.toastsAway();
    await shot('scheduled-view-02-tab-icon', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANEL,
      expect: 'The bottom panel with its tabs drawn as icons, no words. The Scheduled tasks tab, in front, is a calendar: a box with a bar across its top, two rings over its top edge '
        + 'and two rows of short dashes, drawn with lines as thick as those of the icons beside it and as large as they are, not smaller. The Scheduled tasks view below it.' });
    await k.setting('workbench.panel.showLabels', true);
    await c.close();

    // V5. Off again.
    await k.setting(SETTING, false);
    const off = await until(async () => (!(await k.hasTab()) ? true : null), 15000);
    check(!!off, `${NAME}: turned off again, the Scheduled tasks tab goes`, await k.panelTabs());
    const againRows = await k.palette('Scheduled Task');
    check(!!againRows && k.listed(againRows).length === 0, `${NAME}: and the command palette lists none of its commands`, againRows);
    const offAgain = await until(() => { const e = store.enabled(); return e && e.enabled === false ? e : null; }, 10000);
    check(!!offAgain, `${NAME}: and schedules/enabled.json says enabled false`, store.enabled());
  } finally {
    blocked.release();
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
