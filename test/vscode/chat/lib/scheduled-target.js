// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-target of test/vscode/chat/run.js: scheduled tasks a model asks for that send elsewhere than its own
 * conversation, in a window of its own (lib/scheduled-kit.js) with agentTower.chat.scheduledTasks on, on the run's fake
 * backend, whose agent is OpenCode, with agentTower.chat.opencode.askPermissions on: with it off, as by default,
 * OpenCode's new conversations run every tool without asking, which a model's task may not start.
 *
 * Two conversations, B and then A, whose tab stays open. A's model asks, with the plugin's schedule_create tool (which
 * the fake backend plays as a call and answers with the plugin's own script, chat/test/vscode/fake-backend.js), for
 * three tasks that each run once a few minutes ahead: one that sends to B (`to`, B's key), one that starts a new
 * conversation in the window's folder each time (`new_in`), and one that starts a new temporary one there.
 *
 * - Each is submitted and waits for approval in the view; the host keeps A as the conversation that asked.
 * - A's chat page shows a card for each of the three, though none sends to A: Sends to names B by its title and agent,
 *   or the folder and agent of the new conversation, temporary for the third, and the two that start new conversations
 *   say what those run with and may run without asking. Pictures of the cards at the page's width and about a side
 *   bar wide.
 * - Approve… of each shows the dialog with the same Sends to, Runs with and Allowed without asking, and Asked for by
 *   naming A; approved, each is active.
 * - At its time each run goes where it sends: B gets the prompt under the scheduled task's first line and A does not;
 *   each of the other two starts a new conversation in the folder that gets it.
 */
const fs = require('fs');
const path = require('path');
const { windowFor, storeOf, kit, EDITOR } = require('./scheduled-kit');
const { widthTo } = require('./editor-room');
const { scheduledPrefix } = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'timer-line'));

const NAME = 'scheduled-target';
const REPLY = 'Checked as asked.';
const PROMPT = `Look at what changed since yesterday.\nPlay: ${JSON.stringify([{ type: 'text', delta: REPLY }])}`;
/* About a side bar's width, for the narrow pictures. */
const NARROW = 300;

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until } = T;
  const prof = windowFor(T, 'sched-target', { settings: { 'agentTower.chat.opencode.askPermissions': true } });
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
    const toB = await ask({ name: 'Notes for B', ...base, to: `opencode:${b.id}` }, 1);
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

    // T1. A's page shows the three cards.
    const cards = () => a.f.evaluate(() => [...document.querySelectorAll('#dock > .task-ask-wrap')].map((c) => ({ id: c.dataset.id,
      title: (c.querySelector('.task-ask-title') || {}).textContent || '',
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
    await k.toastsAway();
    await shot('scheduled-target-00-cards', { on: w.page, features: ['scheduled-target'], part: EDITOR,
      expect: 'An OpenCode chat tab; over its message box three cards like permission requests, each "Approve the scheduled task #<n> "<name>"?", "This conversation\'s agent made it. It runs only once you approve it.", '
        + `its prompt and its facts. On the first, Sends to reads "${bTitle}" (OpenCode). On the second, Sends to reads "A new conversation in <the folder> each time (OpenCode)", then Runs with and Allowed without asking. `
        + 'On the third, Sends to reads "A new temporary conversation in <the folder> each time (OpenCode)". Each card has Approve (filled) and Reject. Nothing cut off or overlapping; a long folder path wraps inside its card.' });
    const laid = await widthTo({ ...T, page: w.page, call: w.call }, () => a.f, NARROW);
    check(!!laid.width, `${NAME}: A's page is laid out about a side bar wide`, laid);
    await shot('scheduled-target-01-cards-narrow', { on: w.page, features: ['scheduled-target'], part: EDITOR,
      expect: 'The same chat page about as narrow as a side bar, its cards narrower: each fact\'s words wrap inside the card, the folder path of Sends to on more than one line where it must; '
        + 'no words cut off, nothing running past the card\'s edge, Approve and Reject still side by side or one under the other, whole.' });
    await w.call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});

    // T2. Approve each from the view.
    const f = await k.again();
    const listed = f ? await k.until(f, (r) => [toB, fresh, temp].every((x) => !!k.row(r, x.id)), 45000) : null;
    if (!check(!!listed, `${NAME}: the view lists the three tasks`, listed || (f && await k.read(f)))) return;
    const lines = {};
    for (const x of [toB, fresh, temp]) {
      await k.act(f, x.id, 'approve');
      const d = await until(() => k.dialog(), 10000);
      lines[x.id] = d ? String(d.detail || '').split('\n') : [];
      if (x === fresh && d) {
        await shot('scheduled-target-02-dialog', { on: w.page, features: ['scheduled-target'],
          expect: 'A modal dialog over the window: "Approve the scheduled task #<n> "Fresh look"?", then the lines "Sends to: A new conversation in <the folder> each time (OpenCode)", '
            + '"Runs with: OpenCode\'s own default model, effort and permission mode", "Allowed without asking: ...", When, Ends, "Asked for by: the model of "<A\'s title>" (OpenCode)", Revision and the prompt, with Approve and Cancel. Nothing cut off.' });
      }
      if (d) await k.pressDialog('Approve');
      await k.until(f, (r) => { const row = k.row(r, x.id); return !!row && !row.decide.length; }, 30000);
    }
    const aTitle = String((tasks[0].createdBy && tasks[0].createdBy.title) || '').replace(/\s+/g, ' ');
    const asked = `Asked for by: the model of "${aTitle}" (OpenCode)`;
    check(lines[toB.id][0] === `Sends to: "${bTitle}" (OpenCode)` && lines[toB.id].includes(asked)
      && lines[fresh.id][0] === `Sends to: A new conversation in ${cwd} each time (OpenCode)` && lines[fresh.id][1] === 'Runs with: OpenCode\'s own default model, effort and permission mode'
      && /^Allowed without asking: /.test(lines[fresh.id][2] || '') && lines[fresh.id].includes(asked)
      && lines[temp.id][0] === `Sends to: A new temporary conversation in ${cwd} each time (OpenCode)`,
    `${NAME}: each dialog names where the task sends and the conversation that asked`, lines);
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
