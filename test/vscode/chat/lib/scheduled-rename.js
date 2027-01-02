// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-rename of test/vscode/chat/run.js: the name a scheduled task shows for its conversation follows the
 * conversation's rename, in a window of its own (lib/scheduled-kit.js) with agentTower.chat.scheduledTasks on, on an
 * OpenCode conversation on the run's fake backend.
 *
 * - A task the form makes for the conversation, and one a model asked for that sends to it and waits for the user's
 *   approval, written as the host leaves one.
 * - Before the rename, the view's rows, the card of the task waiting for approval on the conversation's chat page (what
 *   the core hands the page, scheduledTasks.of), the task's history tab and its form opened for Edit name the
 *   conversation by the title the session list gives it.
 * - The conversation renamed (agentTower.chat.renameConversation): within 12 seconds, less than the view's 30 seconds
 *   between readings of the list, and with nothing else done, the row, the card, the history tab and the open form name
 *   it by its new title, and both tasks keep the new title in the host's files, at the revision each had.
 * - Save in the form opened before the rename saves the change, with no word of a conflict, and the task still keeps
 *   the new title.
 */
const { windowFor, storeOf, kit, PANEL } = require('./scheduled-kit');

const NAME = 'scheduled-rename';
const TASK = 'Rename check';
const MODEL = 'abcabcabc0e1';
const NEW = 'Nightly build watch';
const CORE_ID = 'xnervwang.agent-tower';

/* In the history tab's page: the line under the task's name. */
const subOf = () => ((document.querySelector('.hist .sub') || {}).textContent || '').replace(/\s+/g, ' ').trim();

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until } = T;
  const prof = windowFor(T, 'sched-rename');
  const store = storeOf(prof.base);
  let w = null;
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    const core = (body, arg) => w.call(`const a = vscode.extensions.getExtension(${JSON.stringify(CORE_ID)}).exports.agentTower; ${body}`, arg);
    const c = await k.conversation();
    if (!c) return;
    const key = `opencode:${c.id}`;
    const task = await k.makeTask({ name: TASK, target: c.id, prompt: 'Look at the build.', preset: 'daily', time: '06:00', tz: 'UTC', whenClosed: false });
    if (!task) return;
    /* A model's task for the same conversation, waiting for approval. */
    const asked = Object.assign({}, task, { id: MODEL, name: 'Model asked', createdBy: { kind: 'model', key }, approval: { state: 'pending', revision: 1, at: 0 }, revision: 1 });
    /* Without the number the copy would carry: the host gives it one of its own (2). */
    delete asked.format; delete asked.writer; delete asked.number;
    store.put(asked, { status: 'pending', pausedReason: 'approval-needed', nextDueAt: 0, offsetMs: 0, lastRun: null, failures: { class: null, count: 0 } });
    /* The view reads the list again once shown again. */
    let f = await k.view();
    f = (await k.again()) || f;
    const both = f ? await k.until(f, (r) => !!k.row(r, task.id) && !!k.row(r, MODEL), 40000) : null;
    if (!check(!!both, `${NAME}: the view lists both tasks`, both || (f && await k.read(f)))) return;
    /* The conversation's title as the session list gives it before the rename. */
    const first = k.row(both, task.id).target;
    check(!!first && first !== NEW && k.row(both, MODEL).target === first, `${NAME}: before the rename both rows name the conversation by the title the session list gives it`,
      both.rows.map((r) => [r.name, r.target]));
    /* What the card says it sends to, its white space as the page draws it. */
    const asks = async () => { const p = await core('return a.scheduledTasks.of(arg);', key).catch(() => null); return p && Array.isArray(p.asks) ? p.asks.map((x) => String(x.target || '').replace(/\s+/g, ' ').trim()) : null; };
    check(JSON.stringify(await until(async () => { const a = await asks(); return a && a.length ? a : null; }, 20000)) === JSON.stringify([first]),
      `${NAME}: and the card of the task waiting for approval on the conversation's page says it sends to that title`, await asks());

    // N1. The history tab and the form, open before the rename.
    await k.act(f, task.id, 'history');
    const hist = await until(async () => {
      for (const fr of w.page.frames()) { try { if (await fr.$('.hist .pager')) return fr; } catch (_) { /* detached */ } }
      return null;
    }, 20000, 250);
    const sub = () => (hist ? hist.evaluate(subOf).catch(() => '') : Promise.resolve(''));
    check(!!hist && (await until(async () => ((await sub()).startsWith(`Sends to "${first}".`) ? true : null), 15000)), `${NAME}: the history tab says it sends to that title`, await sub());
    await k.act(f, task.id, 'edit');
    const ef = await k.form('Edit Scheduled Task');
    const options = async () => { const r = ef ? await k.readForm(ef) : null; return r ? r.groups.flatMap((g) => g.options) : []; };
    check(!!ef && (await options()).some((o) => o.startsWith(first)), `${NAME}: and the form's list names it so`, await options());

    // N2. The rename.
    const at = Date.now();
    const renamed = await w.call('return vscode.commands.executeCommand("agentTower.chat.renameConversation", arg[0], arg[1]);', [c.id, NEW]).then(() => true, (e) => String(e));
    check(renamed === true, `${NAME}: the conversation is renamed "${NEW}"`, renamed);
    const row = await k.until(f, (r) => { const x = k.row(r, task.id), y = k.row(r, MODEL); return !!x && !!y && x.target === NEW && y.target === NEW; }, 12000);
    check(!!row, `${NAME}: within 12 seconds, and with nothing else done, both rows name the conversation "${NEW}"`, row ? { seconds: (Date.now() - at) / 1000 } : (await k.read(f)).rows.map((r) => [r.name, r.target]));
    check(JSON.stringify(await until(async () => { const a = await asks(); return a && a[0] === NEW ? a : null; }, 12000)) === JSON.stringify([NEW]),
      `${NAME}: the card of the task waiting for approval says it sends to "${NEW}"`, await asks());
    check(!!(await until(async () => ((await sub()).startsWith(`Sends to "${NEW}".`) ? true : null), 12000)), `${NAME}: the history tab says it sends to "${NEW}"`, await sub());
    check(!!(await until(async () => ((await options()).some((o) => o.startsWith(NEW)) ? true : null), 12000)), `${NAME}: and the open form's list names it "${NEW}"`, await options());
    const kept = await until(() => { const a = store.task(task.id), b = store.task(MODEL); return a && b && a.target.title === NEW && b.target.title === NEW ? [a, b] : null; }, 15000);
    check(!!kept && kept[0].revision === task.revision && kept[1].revision === 1 && kept[1].approval.state === 'pending',
      `${NAME}: both tasks keep the new title in the host's files, each at its revision, the model's still waiting for approval`, kept || [store.task(task.id), store.task(MODEL)]);
    await k.toastsAway();
    await k.away();
    await shot('scheduled-rename-00-renamed', { on: w.page, features: ['scheduled-tasks', 'scheduled-rename'], part: PANEL,
      expect: `The bottom panel on its Scheduled tasks tab: the tasks "${TASK}" and "Model asked", each with "${NEW}" as the link to its conversation on the line under its name, `
        + '"Model asked" waiting for approval with Approve… and Reject. Nothing is cut off or overlaps.' });

    // N3. Save in the form opened before the rename.
    if (ef) {
      await k.fill(ef, { name: `${TASK}, saved` });
      const saved = await k.save(ef, `Edit #${task.number} "${TASK}"`);
      const after = saved ? await until(() => { const x = store.task(task.id); return x && x.name === `${TASK}, saved` ? x : null; }, 15000) : null;
      check(!!after && after.target.title === NEW, `${NAME}: Save in the form opened before the rename saves, with no word of a conflict, and the task keeps the new title`,
        after || (await k.readForm(ef)));
    }
    await c.close();
  } finally {
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
