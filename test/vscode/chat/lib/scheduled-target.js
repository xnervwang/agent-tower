// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-target of test/vscode/chat/run.js: scheduled tasks a model asks for that send elsewhere than its own
 * conversation, in a window of its own (lib/scheduled-kit.js) with agentTower.chat.scheduledTasks on, on the run's fake
 * backend, whose agent is OpenCode, with agentTower.chat.opencode.askPermissions left off, as by default: OpenCode's new
 * conversations then run every tool without asking, which the approval of a task that starts them says.
 *
 * Two conversations, B and then A, whose tab stays open. A's model asks, with the plugin's schedule_create tool (which
 * the fake backend plays as a call and answers with the plugin's own script, chat/test/vscode/fake-backend.js), for
 * three tasks that each run once a few minutes ahead: one that sends to B (`to`, B's key), one that starts a new
 * conversation in the window's folder each time (`new_in`), and one that starts a new temporary one there. The one for
 * B ends 45 days after it is asked for (`expires_in_days`); the other two name no end and have none.
 *
 * - Each is submitted and waits for approval in the view; the host keeps A as the conversation that asked, and the two
 *   that start new conversations as running every tool without asking (permission.unasked).
 * - A's chat page shows a card for each of the three, though none sends to A: Sends to names B by its title and agent,
 *   or the folder and agent of the new conversation, temporary for the third, and the two that start new conversations
 *   say what those run with, that they may run every tool, and, in a warning apart from the facts, that they run every
 *   tool without asking; B's has no warning. When is the one time each runs, which names its zone, UTC, once; the
 *   dialogs below write it alike. Expires gives B's end in its zone and says Never on the other two. Only
 *   the first card shows, saying that two more wait, its question and its Approve both in sight; pictures of it at the
 *   page's width and about a side bar wide.
 * - Approve… of each shows the dialog with the same Sends to, Runs with and Allowed without asking, and Asked for by
 *   naming A; for the two that start new conversations it is a warning's dialog whose first paragraph is the warning,
 *   for B's an information dialog without it. Ends gives B's end in UTC and says never for the other two; a picture
 *   of each kind of dialog. Approved, each is active.
 * - At its time each run goes where it sends: B gets the prompt under the scheduled task's first line and A does not;
 *   each of the other two starts a new conversation in the folder that gets it, as approved, though it runs every tool
 *   without asking.
 */
const fs = require('fs');
const path = require('path');
const { windowFor, storeOf, kit, EDITOR } = require('./scheduled-kit');
const { widthTo } = require('./editor-room');
const { scheduledPrefix } = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'timer-line'));
const { UNASKED_APPROVE } = require(path.join(__dirname, '..', '..', '..', '..', 'src', 'scheduled-tasks', 'view'));

const NAME = 'scheduled-target';
const REPLY = 'Checked as asked.';
const PROMPT = `Look at what changed since yesterday.\nPlay: ${JSON.stringify([{ type: 'text', delta: REPLY }])}`;
/* About a side bar's width, for the narrow pictures. */
const NARROW = 300;

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until } = T;
  const prof = windowFor(T, 'sched-target');
  const store = storeOf(prof.base);
  let w = null;
  const ids = [];
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    const b = await k.conversation();
    if (!b) return;
    const a = await k.conversation();
    if (!a) return;
    const cwd = await w.call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;');
    const sw = await until(() => { const e = store.enabled(); return e && e.newConversations === true ? e : null; }, 15000);
    if (!check(!!sw, `${NAME}: the window tells the host that tasks may start new conversations`, store.enabled())) return;

    /* A time a few minutes ahead, in UTC, for runs that come while the step waits. */
    const due = new Date(Date.now() + 3 * 60e3);
    const at = due.toISOString().slice(0, 16);
    const db = path.join(prof.env.AGENT_TOWER_CHAT_HOME, 'fake-backend.json');
    const sessions = () => { try { return JSON.parse(fs.readFileSync(db, 'utf8')).sessions || {}; } catch (_) { return {}; } };
    const answers = () => ((sessions()[a.id] || {}).events || []).filter((e) => e && e.type === 'toolResult' && /^(Submitted|Not done|Unclear)/.test(String(e.content || ''))).map((e) => String(e.content));
    const idle = () => until(async () => { const s = await a.state().catch(() => null); return s && s.status === 'idle' ? s : null; }, 30000, 300);
    const ask = async (call, n) => {
      await a.send(`Use the schedule_create tool with ${JSON.stringify(call)}.`);
      const said = await until(() => { const l = answers(); return l.length >= n ? l[n - 1] : null; }, 70000, 300);
      await idle();
      const m = /\(id ([0-9a-f]{12})\)/.exec(String(said || ''));
      if (m) ids.push(m[1]);
      return { said, id: m ? m[1] : '' };
    };
    const base = { prompt: PROMPT, at, tz: 'UTC' };
    const asking = Date.now();
    const toB = await ask({ name: 'Notes for B', ...base, to: `opencode:${b.id}`, expires_in_days: 45 }, 1);
    const asked45 = [asking + 45 * 86400e3, Date.now() + 45 * 86400e3];
    const fresh = await ask({ name: 'Fresh look', ...base, new_in: cwd }, 2);
    const temp = await ask({ name: 'Quick look', ...base, new_in: cwd, temporary: true }, 3);
    check(!!toB.id && !!fresh.id && !!temp.id && [toB, fresh, temp].every((x) => /^Submitted: /.test(x.said)),
      `${NAME}: A's three requests are submitted: one for B, one that starts a new conversation each time, one a new temporary one`, [toB.said, fresh.said, temp.said]);
    if (!toB.id || !fresh.id || !temp.id) return;
    const tasks = [toB, fresh, temp].map((x) => store.task(x.id) || {});
    check(tasks.every((x) => x.createdBy && x.createdBy.key === `opencode:${a.id}` && x.approval && x.approval.state === 'pending')
      && tasks[0].target.kind === 'conversation' && tasks[0].target.key === `opencode:${b.id}`
      && tasks[1].target.kind === 'new' && tasks[1].target.cwd === cwd && tasks[1].target.temporary !== true && tasks[2].target.temporary === true,
    `${NAME}: the host keeps A as the conversation that asked, each waiting for approval, with the targets asked for`, tasks.map((x) => ({ target: x.target, createdBy: x.createdBy })));
    check(JSON.stringify([tasks[1].permission, tasks[2].permission]) === JSON.stringify([{ recorded: '', unasked: true }, { recorded: '', unasked: true }]) && !(tasks[0].permission || {}).unasked,
      `${NAME}: the two whose new OpenCode conversations run every tool without asking are kept as such, and B's is not`, tasks.map((x) => x.permission));
    const ends = Number(tasks[0].expiresAt) || 0;
    check(ends >= asked45[0] && ends <= asked45[1] && tasks[1].expiresAt === null && tasks[2].expiresAt === null,
      `${NAME}: B's task ends 45 days after it was asked for; the two that name no end have none`, { ends: tasks.map((x) => x.expiresAt), asked45 });
    /* B's end as the approval dialog and the card write it, in the task's zone. */
    const { timeText } = require(path.join(__dirname, '..', '..', '..', '..', 'src', 'scheduled-tasks', 'words'));
    const endsUtc = ends ? timeText(ends, String(tasks[0].tz || 'UTC'), Date.now()) : '';
    /* When of the three, which run once: their time names its zone, UTC, and nothing after it names the zone again. */
    const once = `Once, ${timeText(Date.parse(`${at}:00Z`), 'UTC', Date.now())}`;

    // T1. A's page shows the three cards.
    const cards = () => a.f.evaluate(() => [...document.querySelectorAll('#dock > .task-ask-wrap')].map((c) => ({ id: c.dataset.id,
      title: (c.querySelector('.task-ask-title') || {}).textContent || '', warn: (c.querySelector('.task-ask-warn') || {}).textContent || '',
      facts: Object.fromEntries([...c.querySelectorAll('.task-ask-fact')].map((f) => [(f.querySelector('.task-ask-key') || {}).textContent || '', (f.querySelector('.task-ask-val') || {}).textContent || '']))
    }))).catch(() => null);
    const shown = await until(async () => { const l = await cards(); return l && [toB, fresh, temp].every((x) => l.some((c) => c.id === x.id)) ? l : null; }, 45000, 500);
    const card = (id) => (shown || []).find((c) => c.id === id) || { facts: {} };
    /* A title over several lines is named on one line (view.js targetText). */
    const bTitle = String(tasks[0].target.title || '').replace(/\s+/g, ' ');
    check(!!shown && card(toB.id).facts['Sends to'] === `"${bTitle}" (OpenCode)` && !card(toB.id).facts['Runs with']
      && card(fresh.id).facts['Sends to'] === `A new conversation in ${cwd} each time (OpenCode)` && /^OpenCode's own default model, effort and permission mode$/.test(card(fresh.id).facts['Runs with'] || '')
      && !!card(fresh.id).facts['Allowed without asking'] && card(temp.id).facts['Sends to'] === `A new temporary conversation in ${cwd} each time (OpenCode)`,
    `${NAME}: A's page shows a card for each: B by its title and agent, the new conversations by folder and agent, with what they run with and may run unasked`, shown);
    check(!!shown && card(fresh.id).warn === UNASKED_APPROVE && card(temp.id).warn === UNASKED_APPROVE && !card(toB.id).warn && card(fresh.id).facts['Allowed without asking'] === 'Every tool',
      `${NAME}: the cards of the two whose new conversations run every tool without asking say so in a warning, and allow every tool; B's has no warning`, shown);
    /* The card writes B's end in the task's zone, UTC here, with its year only when that is not this year's. */
    const bEnds = card(toB.id).facts.Expires || '';
    check(!!shown && !!ends && bEnds !== 'Never' && new RegExp(`\\b${new Date(ends).getUTCDate()}\\b`).test(bEnds) && card(fresh.id).facts.Expires === 'Never' && card(temp.id).facts.Expires === 'Never',
      `${NAME}: Expires on B's card gives the day it ends; on the other two it says Never`, shown && shown.map((c) => c.facts.Expires));
    check(!!shown && [toB, fresh, temp].every((x) => card(x.id).facts.When === once),
      `${NAME}: When on each card is the one time it runs, whose zone it names once: ${once}`, shown && shown.map((c) => c.facts.When));
    /* What of the cards shows: how many, the one shown, whether its question and its Approve are both inside its card
       and inside the page, and how many it says wait after it. */
    const inSight = () => a.f.evaluate(() => {
      const shownNow = [...document.querySelectorAll('#dock > .task-ask-wrap')].filter((c) => getComputedStyle(c).display !== 'none');
      const c = shownNow[0];
      if (!c) return { shown: 0 };
      const rect = (x) => { const b = x ? x.getBoundingClientRect() : null; return b && b.height > 0 ? { top: b.top, bottom: b.bottom } : null; };
      const box = rect(c.querySelector('.task-ask')), title = rect(c.querySelector('.task-ask-title')), approve = rect(c.querySelector('.task-ask-approve'));
      const within = (x) => !!x && !!box && x.top >= box.top - 1 && x.bottom <= box.bottom + 1 && x.top >= -1 && x.bottom <= innerHeight + 1;
      return { shown: shownNow.length, id: c.dataset.id, asks: (c.querySelector('.task-ask-title') || {}).textContent || '', title: within(title), approve: within(approve),
        more: (c.querySelector('.task-ask-more') || {}).textContent || '' };
    }).catch(() => null);
    const MORE = '2 more scheduled tasks wait for your approval after this one.';
    /* Which of the three is first depends on the order the page got them in; the one shown is one of them, and its
       question names that task. */
    const names = { [toB.id]: 'Notes for B', [fresh.id]: 'Fresh look', [temp.id]: 'Quick look' };
    const sight = await inSight();
    check(!!sight && sight.shown === 1 && !!names[sight.id] && sight.asks.includes(`"${names[sight.id]}"`) && sight.title && sight.approve && sight.more === MORE,
      `${NAME}: of the three waiting cards only the first shows, naming its own task and saying two more wait, its question and its Approve both in sight`, sight);
    await k.toastsAway();
    await shot('scheduled-target-00-cards', { on: w.page, features: ['scheduled-target'], part: EDITOR,
      expect: 'An OpenCode chat tab; over its message box one card like a permission request, "Approve the scheduled task #<n> "<Notes for B, Fresh look or Quick look>"?", "This conversation\'s agent made it. It runs only once you approve it." and '
        + `"${MORE}" under it, then its prompt and its facts; for Fresh look or Quick look a box tinted with the theme's warning colour between who made it and the prompt. `
        + 'At the card\'s bottom, Approve (filled) and Reject, in sight together with its question; what lies between them scrolls inside the card if it does not fit. Nothing cut off or overlapping; a long folder path wraps inside the card.' });
    const laid = await widthTo({ ...T, page: w.page, call: w.call }, () => a.f, NARROW);
    check(!!laid.width, `${NAME}: A's page is laid out about a side bar wide`, laid);
    const narrowSight = await inSight();
    check(!!narrowSight && narrowSight.shown === 1 && narrowSight.title && narrowSight.approve,
      `${NAME}: about a side bar wide, one card still shows, its question and its Approve both in sight`, narrowSight);
    await shot('scheduled-target-01-cards-narrow', { on: w.page, features: ['scheduled-target'], part: EDITOR,
      expect: 'The same chat page about as narrow as a side bar, its one card narrower: its question and "2 more scheduled tasks wait..." wrap inside it, each fact\'s words wrap inside the card, the folder path of Sends to on more than one line where it must; '
        + 'no words cut off, nothing running past the card\'s edge, Approve and Reject at its bottom, whole and in sight.' });
    await w.call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});

    // T2. Approve each from the view.
    const f = await k.again();
    const listed = f ? await k.until(f, (r) => [toB, fresh, temp].every((x) => !!k.row(r, x.id)), 45000) : null;
    if (!check(!!listed, `${NAME}: the view lists the three tasks`, listed || (f && await k.read(f)))) return;
    const lines = {}, icons = {};
    /* The icon of the dialog shown: a warning's or an information's. */
    const icon = () => w.page.evaluate(() => { const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); const i = b && b.querySelector('.dialog-icon');
      return i ? (i.classList.contains('codicon-dialog-warning') ? 'warning' : i.classList.contains('codicon-dialog-info') ? 'info' : i.className) : ''; }).catch(() => '');
    for (const x of [toB, fresh, temp]) {
      await k.act(f, x.id, 'approve');
      const d = await until(() => k.dialog(), 10000);
      lines[x.id] = d ? String(d.detail || '').split('\n') : [];
      icons[x.id] = d ? await icon() : '';
      if (x === fresh && d) {
        await shot('scheduled-target-02-dialog', { on: w.page, features: ['scheduled-target'],
          expect: 'A modal dialog over the window with a warning icon: "Approve the scheduled task #<n> "Fresh look"?", then first, as a paragraph of its own, "Its new conversations run every tool without asking: ... Approve it only if that is what you want.", '
            + 'then the lines "Sends to: A new conversation in <the folder> each time (OpenCode)", "Runs with: OpenCode\'s own default model, effort and permission mode", "Allowed without asking: Every tool", When, "Expires: Never", '
            + '"Asked for by: the model of "<A\'s title>" (OpenCode)" and the prompt, with Approve and Cancel. Nothing cut off.' });
      }
      if (x === toB && d) {
        await shot('scheduled-target-03-dialog-ends', { on: w.page, features: ['scheduled-target'],
          expect: `A modal dialog over the window with an information icon: "Approve the scheduled task #<n> "Notes for B"?", then the lines "Sends to: "${bTitle}" (OpenCode)", When, "Expires: ${endsUtc}", `
            + '"Asked for by: the model of "<A\'s title>" (OpenCode)" and the prompt, with Approve and Cancel; no warning paragraph. Nothing cut off.' });
      }
      if (d) await k.pressDialog('Approve');
      await k.until(f, (r) => { const row = k.row(r, x.id); return !!row && !row.decide.length; }, 30000);
    }
    const aTitle = String((tasks[0].createdBy && tasks[0].createdBy.title) || '').replace(/\s+/g, ' ');
    const asked = `Asked for by: the model of "${aTitle}" (OpenCode)`;
    /* The two whose new conversations run every tool without asking start with the warning and a blank line. */
    const rest = (id) => (lines[id][0] === UNASKED_APPROVE && lines[id][1] === '' ? lines[id].slice(2) : lines[id]);
    check(lines[toB.id][0] === `Sends to: "${bTitle}" (OpenCode)` && lines[toB.id].includes(asked)
      && rest(fresh.id)[0] === `Sends to: A new conversation in ${cwd} each time (OpenCode)` && rest(fresh.id)[1] === 'Runs with: OpenCode\'s own default model, effort and permission mode'
      && rest(fresh.id)[2] === 'Allowed without asking: Every tool' && lines[fresh.id].includes(asked)
      && rest(temp.id)[0] === `Sends to: A new temporary conversation in ${cwd} each time (OpenCode)`,
    `${NAME}: each dialog names where the task sends and the conversation that asked`, lines);
    check(lines[fresh.id][0] === UNASKED_APPROVE && lines[temp.id][0] === UNASKED_APPROVE && !lines[toB.id].includes(UNASKED_APPROVE)
      && icons[fresh.id] === 'warning' && icons[temp.id] === 'warning' && icons[toB.id] === 'info',
    `${NAME}: the dialogs of the two whose new conversations run every tool without asking are a warning's, the warning first; B's is an information's without it`, { icons, first: [lines[fresh.id][0], lines[temp.id][0]] });
    const endLine = (id) => lines[id].find((l) => l.startsWith('Expires: ')) || '';
    check(!!endsUtc && endLine(toB.id) === `Expires: ${endsUtc}` && endLine(fresh.id) === 'Expires: Never' && endLine(temp.id) === 'Expires: Never' && ![toB, fresh, temp].some((x) => lines[x.id].some((l) => /^(Ends|Revision): /.test(l))),
      `${NAME}: Expires in B's dialog gives its end in the task's zone, as its card does; in the other two it says Never; no dialog has Ends or Revision`, { toB: endLine(toB.id), fresh: endLine(fresh.id), temp: endLine(temp.id), endsUtc });
    const whenLine = (id) => lines[id].find((l) => l.startsWith('When: ')) || '';
    check([toB, fresh, temp].every((x) => whenLine(x.id) === `When: ${once}`),
      `${NAME}: When in each dialog is as on its card, the zone named once`, [toB, fresh, temp].map((x) => whenLine(x.id)));
    check([toB, fresh, temp].every((x) => (store.state(x.id) || {}).status === 'active'), `${NAME}: approved, each is active`, [toB, fresh, temp].map((x) => store.state(x.id)));

    // T3. At their time the runs go where they send.
    const ran = await until(() => {
      const r = [toB, fresh, temp].map((x) => store.runs(x.id).find((d) => d && d.outcome !== 'dispatched'));
      return r.every(Boolean) ? r : null;
    }, Math.max(60e3, due.getTime() - Date.now() + 150e3), 2000);
    check(!!ran && ran.every((x) => x.outcome === 'done' && x.summary === REPLY), `${NAME}: at their time the three runs end done with the reply`, ran || [toB, fresh, temp].map((x) => store.runs(x.id)));
    if (!ran) return;
    const all = sessions();
    /* A run's message, under the scheduled task's first line: A's own requests hold the prompt too, as a parameter. */
    const got = (id, names = ['Notes for B', 'Fresh look', 'Quick look']) => ((all[id] || {}).events || []).some((e) => e && e.type === 'userMessage'
      && names.some((n) => String(e.text || '').replace(/\r\n/g, '\n').startsWith(scheduledPrefix(n))));
    check(ran[0].conversationKey === `opencode:${b.id}` && got(b.id, ['Notes for B']) && !got(a.id), `${NAME}: the first went to B, and A got nothing`, { run: ran[0].conversationKey, b: got(b.id), a: got(a.id) });
    const newId = (r) => String(r.conversationKey || '').slice('opencode:'.length);
    const made = [ran[1], ran[2]].map(newId);
    check(made.every((id, i) => !!id && id !== a.id && id !== b.id && got(id, [['Fresh look', 'Quick look'][i]]) && (all[id] || {}).cwd === cwd) && made[0] !== made[1],
      `${NAME}: each of the other two started a new conversation in the folder that got the prompt`, { made, cwd: made.map((id) => (all[id] || {}).cwd) });
    await a.close();
  } finally {
    for (const id of ids) store.drop(id);
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
