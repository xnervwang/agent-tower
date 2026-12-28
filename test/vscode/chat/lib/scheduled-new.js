// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-new of test/vscode/chat/run.js: a scheduled task that starts a new conversation each time, in a window
 * of its own (lib/scheduled-kit.js) with agentTower.chat.scheduledTasks on and agentTower.chat.scheduledNewConversations
 * not set, as it is on by default, on the run's fake backend, whose agent is OpenCode.
 *
 * - The window tells the host the second setting (enabled.json newConversations).
 * - New Scheduled Task's list of conversations ends with Start a new conversation and Start a new temporary
 *   conversation (lib/scheduled-temp.js has the second); choosing the first shows the new
 *   conversation's fields: the folder, this window's first and chosen, the agent, and its model, effort and mode, blank
 *   for the agent's defaults. OpenCode's conversations run every tool without asking while
 *   agentTower.chat.opencode.askPermissions is off, as it is by default, so Create asks to confirm that; Create Anyway
 *   makes a task that starts a new OpenCode conversation in this window's folder, with the confirmation in it.
 * - Run now: the conversation host starts a conversation in the folder and sends it the prompt, whose fake backend
 *   answers; the run's record ends done with the reply as its summary and names that conversation, which is not the one
 *   the step opened. No tab opens for it, and the session list lists it.
 * - The run's Open Conversation, under the task's arrow, opens that conversation in a tab.
 * - Delete says that the conversations the task started are archived; confirmed, the task goes, and the conversation
 *   it started moves to Archived in the session list.
 */
const { windowFor, storeOf, kit, PANEL, EDITOR, FORM_LOOK, UNASKED } = require('./scheduled-kit');
const sessionList = require('./session-list');

const NAME = 'scheduled-new';
const TASK = 'Fresh triage';
const REPLY = 'A fresh look: all green.';
const PROMPT = `Look at the build with fresh eyes.\nPlay: ${JSON.stringify([{ type: 'text', delta: REPLY }])}`;

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until, sleep } = T;
  const prof = windowFor(T, 'sched-new', { settings: { 'agentTower.chat.scheduledNewConversations': undefined } });
  const store = storeOf(prof.base);
  let w = null;
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    /* A conversation of its own starts the conversation host, which the window configures. */
    const c = await k.conversation();
    if (!c) return;
    const folder = await w.call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;');
    const sw = await until(() => { const e = store.enabled(); return e && e.newConversations === true ? e : null; }, 15000);
    check(!!sw && sw.enabled === true, `${NAME}: with the setting not set, the window tells the host that tasks may start a new conversation`, store.enabled());

    // N1. The form.
    await k.exec('agentTower.newScheduledTask');
    const f = await k.form('New Scheduled Task');
    if (!check(!!f, `${NAME}: New Scheduled Task opens its form`, await k.tabs())) return;
    const offered = await f.evaluate(() => [...document.querySelectorAll('#target optgroup')].map((g) => ({ label: g.label, values: [...g.querySelectorAll('option')].map((o) => o.value) }))).catch(() => []);
    check(offered.some((g) => g.label === 'Each time' && g.values.join() === 'new,new-temp'),
      `${NAME}: the form's list of conversations ends with Start a new conversation and Start a new temporary conversation`, offered);
    await f.evaluate(() => { const s = document.getElementById('target'); s.value = 'new'; s.dispatchEvent(new Event('change', { bubbles: true })); });
    await f.selectOption('#engine', 'opencode').catch(() => {});
    await k.fill(f, { name: TASK, prompt: PROMPT, preset: 'daily', time: '06:00', tz: 'UTC', whenClosed: false });
    const fields = await f.evaluate(() => {
      const shown = (id) => { const e = document.getElementById(id); return !!e && e.getClientRects().length > 0; };
      const v = (id) => (document.getElementById(id) || {}).value;
      return { target: document.getElementById('form').dataset.target, folder: v('folder'), engine: v('engine'), model: v('model'), effort: v('effort'), mode: v('mode'),
        shown: ['folder', 'engine', 'model', 'effort', 'mode'].every(shown), folders: [...document.querySelectorAll('#folder option')].map((o) => o.textContent) };
    }).catch(() => null);
    check(!!fields && fields.target === 'new' && fields.shown && fields.folder === folder && fields.engine === 'opencode' && !fields.model && !fields.effort && !fields.mode
      && /\(this window\)/.test(fields.folders[0] || ''), `${NAME}: choosing it shows the folder, this window's first and chosen, the agent, and blank model, effort and mode`, fields);
    const rough = await k.look(f, FORM_LOOK);
    check(rough.length === 0, `${NAME}: nothing of the form is cut off, overlaps or reaches past its edge`, rough);
    /* Filling the form leaves it scrolled down to its last box: back to its heading, so that the picture has the name,
       the conversation and the new conversation's fields it is of. */
    const atTop = await f.evaluate(() => {
      document.querySelector('form#form > h1').scrollIntoView({ block: 'start' });
      const inView = (id) => { const e = document.getElementById(id); if (!e) return false; const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; };
      return ['name', 'target', 'folder', 'engine'].filter((id) => !inView(id));
    }).catch((e) => [`the form could not be read: ${e.message}`]);
    check(atTop.length === 0, `${NAME}: the form is back at its top, with the name, the conversation, the folder and the agent in sight`, atTop);
    await shot('scheduled-new-00-form', { on: w.page, features: ['scheduled-tasks', 'scheduled-new-conversations'], part: EDITOR,
      expect: 'The New Scheduled Task tab: Name "Fresh triage"; Conversation set to "Start a new conversation"; under it Folder (this window\'s folder, marked "this window"), '
        + 'Agent "OpenCode", and empty Model, Effort and Mode boxes saying "The agent\'s default"; then Prompt, When and the rest. Nothing cut off or overlapping.' });
    const { asked: unasked, closed } = await k.saveAsked(f, 'New Scheduled Task');
    check(!!unasked && UNASKED.message.test(unasked.message) && UNASKED.detail.test(unasked.detail),
      `${NAME}: Create asks to confirm that the new OpenCode conversations run every tool without asking, as OpenCode's do by default`, unasked);
    const task = closed ? await until(() => store.named(TASK), 15000) : null;
    check(!!task && task.target.kind === 'new' && task.target.engine === 'opencode' && task.target.cwd === folder && task.whenClosed === false
      && !!task.permission && task.permission.unasked === true,
    `${NAME}: Create Anyway makes a task that starts a new OpenCode conversation in this window's folder, the confirmation kept in it`, task || await k.readForm(f));
    if (!task) return;

    // N2. Run now.
    const tabsBefore = await k.tabs();
    let v = await k.view();
    await k.until(v, (r) => !!k.row(r, task.id), 30000);
    await k.act(v, task.id, 'run');
    const ran = await until(() => store.runs(task.id).find((x) => x.outcome !== 'dispatched') || null, 90000, 500);
    const key = (ran && ran.conversationKey) || '';
    const id = key.startsWith('opencode:') ? key.slice('opencode:'.length) : '';
    check(!!ran && ran.outcome === 'done' && ran.summary === REPLY && !!id && id !== c.id,
      `${NAME}: Run now starts a new conversation and sends it the prompt; the run ends done with its reply and names it`, ran || store.runs(task.id));
    const tabsAfter = await k.tabs();
    check(tabsAfter.length === tabsBefore.length, `${NAME}: no tab opens for the new conversation`, { tabsBefore, tabsAfter });
    const h = sessionList.create({ page: w.page, call: w.call, until, sleep });
    const listed = id && (await h.show()) ? await h.wait((rows) => rows.some((r) => r.id === id), 30000) : null;
    check(!!listed, `${NAME}: the session list lists the new conversation`, listed || (h.sl ? await h.rows().catch(() => null) : null));

    // N3. Open Conversation.
    v = (await k.view()) || v;
    await k.toggle(v, task.id);
    const link = await until(() => v.evaluate((runId) => !!document.querySelector(`a.open-run[data-run="${runId}"]`), ran.runId).catch(() => false), 15000);
    check(!!link, `${NAME}: under the task's arrow the run has Open Conversation`, await k.read(v));
    await k.toastsAway();
    await k.away();
    await shot('scheduled-new-01-run', { on: w.page, features: ['scheduled-tasks', 'scheduled-new-conversations'], part: PANEL,
      expect: 'The bottom panel on its Scheduled tasks tab, the view across it: under "ws" (this window) the task "Fresh triage", its target "New conversation in ws — OpenCode", "Done" in green; its arrow '
        + 'open, one run with its time, "Done", an "Open Conversation" link and "A fresh look: all green." below. Nothing cut off or overlapping.' });
    if (link) await v.click(`a.open-run[data-run="${ran.runId}"]`).catch(() => v.evaluate((runId) => { const a = document.querySelector(`a.open-run[data-run="${runId}"]`); if (a) a.click(); }, ran.runId));
    const opened = await until(async () => { const now = await k.tabs(); return now.length === tabsAfter.length + 1 ? now : null; }, 20000);
    check(!!opened, `${NAME}: Open Conversation opens the conversation the run started in a tab`, { tabsAfter, now: await k.tabs() });

    // N4. Delete, and the conversation archived.
    v = (await k.view()) || v;
    await k.act(v, task.id, 'remove');
    const asked = await until(() => k.dialog(), 10000);
    check(!!asked && /Each conversation it started is archived once nothing is running in it\./.test(asked.detail) && asked.buttons.includes('Delete'),
      `${NAME}: Delete says that the conversations the task started are archived`, asked);
    if (asked) await k.pressDialog('Delete');
    const gone = await until(() => (!store.task(task.id) ? true : null), 15000);
    check(!!gone, `${NAME}: confirmed, the task goes`, store.task(task.id));
    const archived = id && (await h.show()) ? await h.wait((rows) => !!h.find(rows, id, 'archived'), 90000) : null;
    check(!!archived, `${NAME}: and the conversation it started moves to Archived in the session list`, archived || (h.sl ? await h.rows().catch(() => null) : null));
    await c.close();
  } finally {
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
