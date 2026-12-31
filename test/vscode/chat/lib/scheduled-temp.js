// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-temp of test/vscode/chat/run.js: scheduled tasks that start a new temporary conversation each time, in
 * a window of its own (lib/scheduled-kit.js) whose user settings leave agentTower.chat.scheduledNewConversations unset,
 * as it is on by default, with agentTower.temporaryConversations.deleteAfterMinutes 1, and stand-ins of Claude Code
 * (helper/claude-stand-in.js), Codex (test/fake-codex-app-server.js) and Antigravity (test/fake-agy.js) beside OpenCode
 * on the run's fake backend.
 *
 * - The window writes enabled.json with newConversations true and deleteAfterMinutes 1.
 * - New Scheduled Task's Each time offers Start a new conversation and Start a new temporary conversation; with the
 *   temporary one chosen and Antigravity as the agent, whose agy deletes conversations from 1.5.19 on, the form says
 *   nothing under the agent and Create makes the task (a run of it says whether the agy there can). With OpenCode, whose conversations run every tool
 *   without asking while agentTower.chat.opencode.askPermissions is off, as it is by default, Create asks to confirm
 *   that, and Create Anyway makes a task whose target is temporary; Claude Code's and Codex's forms make theirs with no
 *   such question.
 * - Run now on each of the three: the run ends done; no tab opens; the session list does not list the conversation;
 *   under the task's arrow the run says how long its conversation has left beside Open Conversation.
 * - A minute after its turn ended, each conversation is deleted: the run says so in place of Open Conversation and
 *   keeps its summary, and the session list's record of it is gone.
 * - The OpenCode task's next run: Open Conversation opens its conversation in a tab whose title starts with the
 *   hourglass, and the run's countdown goes; closing the tab shows the notice with Keep, Delete Now and Open, and Keep
 *   puts the conversation in the session list as an ordinary one.
 * - Delete of the Claude Code task says that its temporary conversations are deleted; confirmed, the task goes.
 * - The Codex task's next run, then VS Code quit: with no window open the background process deletes its conversation
 *   once its minute is up.
 */
const fs = require('fs');
const path = require('path');
const { windowFor, storeOf, kit, quit, PANEL, EDITOR, FORM_LOOK, UNASKED, ROOT } = require('./scheduled-kit');
const sessionList = require('./session-list');
const agy = require('./agy');

const NAME = 'scheduled-temp';
const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const CODEX_STAND_IN = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const REPLY = 'A quick look: nothing new.';
const OC_PROMPT = `Take a quick look.\nPlay: ${JSON.stringify([{ type: 'text', delta: REPLY }])}`;
const PONG = 'Reply with the single word PONG.';
const COUNTING = /^Temporary conversation: deleted in 1 minute$/;
const GONE = 'The temporary conversation was deleted';
const SOURCE = { opencode: 'opencode', claude: 'claude-code', codex: 'codex' };

/* In the view's page: what each run of task `id` shows, in order: its result, its words on its temporary conversation,
   whether it has Open Conversation, and its summary. */
function runsOf(id) {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  return [...document.querySelectorAll(`li.task[data-task="${id}"] .runs li.run`)].map((x) => ({ what: text(x.querySelector('.what')), temp: text(x.querySelector('.temp')),
    gone: !!x.querySelector('.temp.gone'), open: !!x.querySelector('a.open-run'), run: (x.querySelector('a.open-run') || { dataset: {} }).dataset.run || '', summary: text(x.querySelector('.summary')) }));
}

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until, sleep, root } = T;
  const settings = {
    'agentTower.chat.scheduledNewConversations': undefined,
    'agentTower.temporaryConversations.deleteAfterMinutes': 1,
    'agentTower.chat.claude.channels': [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: path.join(root, `${NAME}-claude.jsonl`), CLAUDE_STAND_IN_TRANSCRIPT: '1', CLAUDE_STAND_IN_CHAIN: '1' } }],
    'agentTower.chat.codex.channels': [{ name: 'Stand-in', program: process.execPath, args: [CODEX_STAND_IN], env: { FAKE_CODEX_LOG: path.join(root, `${NAME}-codex.jsonl`), FAKE_CODEX_MODE: 'auto' } }],
    [agy.SETTING]: [{ name: 'Stand-in agy', program: process.execPath, args: [agy.FAKE_AGY], env: { FAKE_AGY_LOG: path.join(root, `${NAME}-agy.jsonl`), FAKE_AGY_STATE: path.join(root, `${NAME}-agy-state.json`) } }],
    'agentTower.chat.hideOnboarding': true,
  };
  const prof = windowFor(T, 'sched-temp', { settings });
  const store = storeOf(prof.base);
  const S = require(path.join(ROOT, 'src', 'session-store.js'));
  const sharedDir = path.join(prof.home, '.agent-work-plan', S.STORE_DIR);
  const tempsOf = (id) => { try { return JSON.parse(fs.readFileSync(path.join(store.root, 'temps', `${id}.json`), 'utf8')).items || []; } catch (_) { return []; } };
  let w = null;
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    const c = await k.conversation();
    if (!c) return;
    const folder = await w.call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;');
    const sw = await until(() => { const e = store.enabled(); return e && e.newConversations === true && e.deleteAfterMinutes === 1 ? e : null; }, 15000);
    check(!!sw, `${NAME}: with agentTower.chat.scheduledNewConversations not set, the window tells the host that tasks may start a new conversation, kept a minute once temporary`, store.enabled());

    // P1. The form, Antigravity taken.
    await k.exec('agentTower.newScheduledTask');
    let f = await k.form('New Scheduled Task');
    if (!check(!!f, `${NAME}: New Scheduled Task opens its form`, await k.tabs())) return;
    const each = await f.evaluate(() => [...document.querySelectorAll('#target optgroup')].filter((g) => g.label === 'Each time')
      .map((g) => [...g.querySelectorAll('option')].map((o) => [o.value, o.textContent]))[0] || []).catch(() => []);
    check(JSON.stringify(each) === JSON.stringify([['new', 'Start a new conversation'], ['new-temp', 'Start a new temporary conversation']]),
      `${NAME}: under Each time the form offers Start a new conversation and Start a new temporary conversation`, each);
    await f.evaluate(() => { const s = document.getElementById('target'); s.value = 'new-temp'; s.dispatchEvent(new Event('change', { bubbles: true })); });
    const engines = await f.evaluate(() => [...document.querySelectorAll('#engine option')].map((o) => o.value)).catch(() => []);
    if (check(engines.includes('antigravity'), `${NAME}: the form offers Antigravity as an agent`, engines)) {
      await f.selectOption('#engine', 'antigravity').catch(() => {});
      await k.fill(f, { name: 'Agy throwaway', prompt: 'Look.', preset: 'daily', time: '06:00', tz: 'UTC' });
      /* The page sets the line under the agent as the choice changes (form.js's page script), before fill() returns. */
      const why = await f.evaluate(() => { const e = document.getElementById('temp-why'); return e && !e.hidden && e.getClientRects().length ? e.textContent : ''; }).catch(() => null);
      check(why === '', `${NAME}: with the temporary choice and Antigravity, whose agy deletes conversations from 1.5.19 on, the form says nothing under the agent`, why);
      const hint = await f.evaluate(() => { const e = document.querySelector('.p-temp'); return e && e.getClientRects().length ? e.textContent : ''; }).catch(() => '');
      check(/^Each run starts a temporary conversation .* deleted 1 minute after its turn ends, unless you open it from the run\.$/.test(hint),
        `${NAME}: and under Conversation says what a temporary one is, with the minute the setting gives`, hint);
      await f.evaluate(() => document.querySelector('form#form > h1').scrollIntoView({ block: 'start' })).catch(() => {});
      const rough = await k.look(f, FORM_LOOK);
      check(rough.length === 0, `${NAME}: nothing of the form is cut off, overlaps or reaches past its edge`, rough);
      await shot('scheduled-temp-00-form', { on: w.page, features: ['scheduled-tasks', 'scheduled-temp-conversations'], part: EDITOR,
        expect: 'The New Scheduled Task tab: Name "Agy throwaway"; Conversation set to "Start a new temporary conversation", with the line "Each run starts a temporary conversation and sends '
          + 'it the prompt, marked as coming from this scheduled task. It stays out of the Conversations list and is deleted 1 minute after its turn ends, unless you open it from the run." under it; '
          + 'Folder (this window\'s folder), Agent "Antigravity" with nothing under it, empty Model, Effort and Mode. Nothing cut off or overlapping.' });
      const { closed } = await k.saveAsked(f, 'New Scheduled Task');
      const made = closed ? await until(() => store.named('Agy throwaway'), 15000) : null;
      check(!!made && made.target.engine === 'antigravity' && made.target.temporary === true,
        `${NAME}: Create makes a task that starts a new temporary Antigravity conversation; a run of it says whether the agy there can delete it`, made || (closed ? null : await k.readForm(f)));
      f = null;
    }

    // P2. A task of each agent.
    const tasks = {};
    for (const engine of ['opencode', 'claude', 'codex']) {
      if (!f) { await k.exec('agentTower.newScheduledTask'); f = await k.form('New Scheduled Task'); }
      if (!check(!!f, `${NAME}: New Scheduled Task opens its form for ${engine}`, await k.tabs())) return;
      await f.evaluate(() => { const s = document.getElementById('target'); s.value = 'new-temp'; s.dispatchEvent(new Event('change', { bubbles: true })); });
      await f.selectOption('#engine', engine).catch(() => {});
      const name = `Throwaway ${engine}`;
      await k.fill(f, { name, prompt: engine === 'opencode' ? OC_PROMPT : PONG, preset: 'daily', time: '06:00', tz: 'UTC', whenClosed: false });
      const { asked, closed } = await k.saveAsked(f, 'New Scheduled Task');
      /* OpenCode's conversations run every tool without asking while agentTower.chat.opencode.askPermissions is off, as
         it is by default; Claude Code's and Codex's in the modes they start in ask. */
      check(engine === 'opencode' ? !!asked && UNASKED.message.test(asked.message) && UNASKED.detail.test(asked.detail) : !asked,
        `${NAME}: Create ${engine === 'opencode' ? 'asks to confirm that the new OpenCode conversations run every tool without asking' : `asks nothing more for ${engine}`}`, asked);
      const task = closed ? await until(() => store.named(name), 15000) : null;
      check(!!task && task.target.kind === 'new' && task.target.temporary === true && task.target.engine === engine && task.target.cwd === folder,
        `${NAME}: Create makes a task that starts a new temporary ${engine} conversation in this window's folder`, task || (closed ? null : await k.readForm(f)));
      f = null;
      if (!task) return;
      tasks[engine] = task;
    }

    // P3. Run now on each.
    const tabsBefore = await k.tabs();
    let v = await k.view();
    await k.until(v, (r) => Object.values(tasks).every((x) => !!k.row(r, x.id)), 30000);
    for (const x of Object.values(tasks)) await k.act(v, x.id, 'run');
    const ran = {};
    for (const [engine, x] of Object.entries(tasks)) {
      const r = await until(() => store.runs(x.id).find((y) => y.outcome !== 'dispatched') || null, 120000, 500);
      ran[engine] = r;
      check(!!r && r.outcome === 'done' && String(r.conversationKey || '').startsWith(`${engine}:`) && !!r.summary && (engine !== 'opencode' || r.summary === REPLY),
        `${NAME}: Run now on the ${engine} task starts a conversation and the run ends done with its reply`, r || store.runs(x.id));
      const row = await until(() => { const rec = S.recordIn(sharedDir, S.projectOf([fs.realpathSync(folder)]).key, SOURCE[engine], String((r && r.conversationKey) || '').split(':').slice(1).join(':')); return rec.found ? rec : null; }, 10000);
      check(!!row && row.temp && row.temp.by === 'schedule', `${NAME}: the ${engine} conversation is registered as the schedule's temporary one`, row);
    }
    if (Object.values(ran).some((r) => !r)) return;
    const idOf = (engine) => String(ran[engine].conversationKey).split(':').slice(1).join(':');
    check((await k.tabs()).length === tabsBefore.length, `${NAME}: no tab opens for them`, { before: tabsBefore, now: await k.tabs() });
    const h = sessionList.create({ page: w.page, call: w.call, until, sleep });
    if (await h.show()) {
      await sleep(4000);
      const rows = await h.rows().catch(() => []);
      check(!Object.keys(ran).some((e) => (rows || []).some((x) => x.id === idOf(e))), `${NAME}: the session list does not list them`, rows);
    }
    v = (await k.view()) || v;
    for (const x of Object.values(tasks)) await k.toggle(v, x.id);
    const counting = await until(async () => {
      const all = await Promise.all(Object.values(tasks).map((x) => v.evaluate(runsOf, x.id).catch(() => [])));
      return all.every((l) => l[0] && COUNTING.test(l[0].temp) && l[0].open) ? all : null;
    }, 45000, 1000);
    check(!!counting, `${NAME}: under each task's arrow its run says its conversation is deleted in 1 minute, beside Open Conversation`,
      await Promise.all(Object.values(tasks).map((x) => v.evaluate(runsOf, x.id).catch(() => []))));
    await k.toastsAway();
    await k.away();
    const rough = await k.look(v);
    check(rough.length === 0, `${NAME}: nothing of the view is cut off, overlaps or reaches past its edge`, rough);
    await shot('scheduled-temp-01-countdown', { on: w.page, features: ['scheduled-tasks', 'scheduled-temp-conversations'], part: PANEL,
      expect: 'The bottom panel on its Scheduled tasks tab, the view across it: under "ws" (this window) the three "Throwaway" tasks of Claude Code, Codex and OpenCode, the panel tall '
        + 'enough for the first two and the name of the third at its bottom edge, which the view scrolls to; each "New temporary conversation in ws — <agent>", its arrow open, one run with '
        + 'its time, "Done", "Temporary conversation: deleted in 1 minute" and an "Open Conversation" link, its reply below. Nothing cut off or overlapping but the third row at the edge.' });

    // P4. Deleted a minute after the turn ended.
    const gone = await until(async () => {
      const all = await Promise.all(Object.values(tasks).map((x) => v.evaluate(runsOf, x.id).catch(() => [])));
      return all.every((l) => l[0] && l[0].temp === GONE && l[0].gone && !l[0].open) ? all : null;
    }, 150000, 2000);
    check(!!gone && gone.every((l) => !!l[0].summary), `${NAME}: a minute after its turn ended, each run says its temporary conversation was deleted, in place of Open Conversation, its summary kept`,
      gone || await Promise.all(Object.values(tasks).map((x) => v.evaluate(runsOf, x.id).catch(() => []))));
    const records = Object.keys(ran).map((e) => [e, S.recordIn(sharedDir, S.projectOf([fs.realpathSync(folder)]).key, SOURCE[e], idOf(e)).found]);
    check(records.every(([, found]) => !found), `${NAME}: and the session list's record of each is gone`, records);
    await k.toastsAway();
    await k.away();
    await shot('scheduled-temp-02-deleted', { on: w.page, features: ['scheduled-tasks', 'scheduled-temp-conversations'], part: PANEL,
      expect: 'The same view: each run shown now says "The temporary conversation was deleted" in italics where the countdown and Open Conversation were, "Done" and its reply '
        + 'kept. Nothing cut off or overlapping but the third row at the bottom edge.' });

    // P5. Opened from the run, closed, kept.
    v = (await k.view()) || v;
    await k.act(v, tasks.opencode.id, 'run');
    const again = await until(() => store.runs(tasks.opencode.id).filter((y) => y.outcome === 'done')[1] || null, 120000, 500);
    if (check(!!again, `${NAME}: the OpenCode task runs again, its last conversation deleted`, store.runs(tasks.opencode.id))) {
      const id2 = String(again.conversationKey).split(':').slice(1).join(':');
      const link = await until(async () => { const l = await v.evaluate(runsOf, tasks.opencode.id).catch(() => []); return l[0] && l[0].run === again.runId && COUNTING.test(l[0].temp) ? l[0] : null; }, 45000, 1000);
      check(!!link, `${NAME}: its new run counts down`, await v.evaluate(runsOf, tasks.opencode.id).catch(() => []));
      const tabsNow = await k.tabs();
      await v.click(`a.open-run[data-run="${again.runId}"]`).catch(() => v.evaluate((runId) => { const a = document.querySelector(`a.open-run[data-run="${runId}"]`); if (a) a.click(); }, again.runId));
      const fresh = await until(async () => { const now = await k.tabs(); return now.length === tabsNow.length + 1 ? now.find((x) => !tabsNow.includes(x)) : null; }, 30000);
      /* The tab can come before its hourglass, which the page draws once the window has the conversation as temporary. */
      const opened = fresh ? await until(async () => (await k.tabs()).find((x) => x.includes('Throwaway opencode') && x.startsWith('\u23F3')) || null, 30000) : null;
      check(!!opened, `${NAME}: Open Conversation opens it in a tab whose title starts with the hourglass and names the task`, { fresh, tabs: await k.tabs() });
      const cancelled = await until(async () => { const l = await v.evaluate(runsOf, tasks.opencode.id).catch(() => []); return l[0] && !l[0].temp && l[0].open ? l[0] : null; }, 45000, 1000);
      check(!!cancelled, `${NAME}: and its countdown goes from the run`, await v.evaluate(runsOf, tasks.opencode.id).catch(() => []));
      const rec = S.recordIn(sharedDir, S.projectOf([fs.realpathSync(folder)]).key, 'opencode', id2);
      check(rec.found && rec.temp && rec.temp.by === 'user' && !rec.temp.closedAt, `${NAME}: it is the user's temporary conversation now, its countdown cancelled`, rec);
      await w.call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.label.includes(arg)); if (t) await vscode.window.tabGroups.close(t); return !!t;`, 'Throwaway opencode').catch(() => false);
      const notice = await k.notice('Temporary conversation "', 30000);
      check(!!notice && /was closed\. It will be deleted in 1 minute\./.test(notice.text) && notice.buttons.join() === 'Keep,Delete Now,Open',
        `${NAME}: closing its tab shows the notice with Keep, Delete Now and Open`, notice || await k.notices());
      if (notice) await k.pressNotice('Temporary conversation "', 'Keep');
      const listed = (await h.show()) ? await h.wait((rows) => rows.some((x) => x.id === id2), 30000) : null;
      check(!!listed, `${NAME}: Keep puts it in the session list as an ordinary conversation`, listed || await h.rows().catch(() => null));
    }

    // P6. Delete a task.
    v = (await k.view()) || v;
    await k.act(v, tasks.claude.id, 'remove');
    const asked = await until(() => k.dialog(), 10000);
    check(!!asked && /^It stops running\. Its temporary conversations are deleted now, except one still in its turn, which is deleted when that turn ends\./.test(asked.detail),
      `${NAME}: Delete says that the task's temporary conversations are deleted`, asked);
    if (asked) await k.pressDialog('Delete');
    check(!!await until(() => (!store.task(tasks.claude.id) ? true : null), 15000), `${NAME}: confirmed, the task goes`, store.task(tasks.claude.id));

    // P7. With no window open.
    await k.act(v, tasks.codex.id, 'run');
    const third = await until(() => store.runs(tasks.codex.id).filter((y) => y.outcome === 'done')[1] || null, 120000, 500);
    const counted = third ? await until(() => { const it = tempsOf(tasks.codex.id).find((y) => y.runId === third.runId); return it && it.state === 'counting' ? it : null; }, 45000, 1000) : null;
    check(!!counted, `${NAME}: the Codex task's next run's conversation counts down`, tempsOf(tasks.codex.id));
    await c.close();
    const quitted = await quit(w, until);
    w = null;
    check(quitted, `${NAME}: VS Code quits, as when the user closes its window`);
    const deleted = counted ? await until(() => { const it = tempsOf(tasks.codex.id).find((y) => y.runId === third.runId); return it && it.state === 'deleted' ? it : null; }, 150000, 2000) : null;
    check(!!deleted && !S.recordIn(sharedDir, S.projectOf([fs.realpathSync(folder)]).key, 'codex', String(third.conversationKey).split(':').slice(1).join(':')).found,
      `${NAME}: with no window open, the background process deletes it once its minute is up`, tempsOf(tasks.codex.id));
  } finally {
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
