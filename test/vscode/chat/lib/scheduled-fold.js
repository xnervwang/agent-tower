// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-fold of test/vscode/chat/run.js: each folder's group in the Scheduled tasks view folds, in a window of
 * its own (lib/scheduled-kit.js) whose host's files hold eight tasks the step puts there once the window has started, in
 * four groups: this window's folder (three tasks), "alpha" (one with two failed runs nobody has seen, one waiting for
 * approval, one the scheduler paused by itself), "beta" (one) and the tasks whose conversation has no folder (one).
 * Every task is paused or waits for approval, so that none runs while the step looks at it. Two of this window's name
 * its folder as VS Code gives it (on Windows with a lower-case drive letter), as a task made from the form does; the
 * third as the machine running the test names it (on Windows with an upper-case drive letter, as a conversation can
 * record it), which still makes one group with the other two, this window's and first.
 *
 * - Every group starts open, its head a button whose arrow points down, with its count; every task is listed.
 * - A click on alpha's head folds it: no task under it, its arrow pointing right, its head saying "3 tasks" and, in a
 *   badge, the 4 things that wait to be looked at, named in the badge's hover text; the head keeps the focus. Enter on
 *   the head of the tasks with no folder folds that one too, saying "1 task" with no badge. The others stay open.
 * - Reloaded, the window draws alpha and the tasks with no folder folded from its first list, and the others open.
 * - Narrow, and in the light theme narrow and wide, the heads fit and nothing is cut off or overlaps.
 * - A click on alpha's head opens it again with its three tasks, and Space on the other folded head opens that one:
 *   all eight tasks are listed again.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { windowFor, kit, PANEL, ROOT } = require('./scheduled-kit');

const NAME = 'scheduled-fold';
const LOOK_TITLE = '4 to look at: 2 run results not seen yet, 1 task waiting for your approval, 1 task the scheduler paused';
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* In the view's page: each group as its head shows it, and the ids of the tasks listed under it. */
function readHeads() {
  const t = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  /* An element's hover text, which the page moves from its title to data-tip as it draws a body. */
  const tip = (n) => (n ? n.getAttribute('data-tip') || n.getAttribute('title') || '' : '');
  return [...document.querySelectorAll('#body .group')].map((g) => {
    const h = g.querySelector('button.ghead');
    const badge = h && h.querySelector('.new');
    const arrow = h && h.querySelector('svg');
    return { name: t(g.querySelector('.gname')), here: !!g.querySelector('.here'), button: !!h, key: h ? h.getAttribute('data-fold') : null,
      expanded: h ? h.getAttribute('aria-expanded') : null, folded: g.classList.contains('folded'), count: t(h && h.querySelector('.count')),
      look: t(badge), lookTitle: tip(badge), label: h ? h.getAttribute('aria-label') : '', title: tip(h),
      turned: arrow ? getComputedStyle(arrow).transform !== 'none' : null, focused: !!h && document.activeElement === h,
      rows: [...g.querySelectorAll('li.task')].map((r) => r.dataset.task) };
  });
}

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until } = T;
  const prof = windowFor(T, 'sched-fold');
  const { machineId, machineLabel } = require(path.join(ROOT, 'src', 'schedules', 'machine.js'));
  const { writerStamp, formatOf } = require(path.join(ROOT, 'src', 'schedules', 'format.js'));
  const tasks = path.join(prof.base, 'schedules', 'tasks');
  const at = Date.now();
  const made = {};
  /* A task of folder `cwd` ('' for none) as the host keeps it, with its state, and run records `runs` beside it. */
  const put = (key, name, cwd, { state = { status: 'paused', pausedReason: 'user' }, model = false, runs = [] } = {}) => {
    const id = crypto.randomBytes(6).toString('hex');
    made[key] = id;
    const task = { id, revision: 1, name, machine: machineId(), machineLabel: machineLabel(),
      target: { kind: 'conversation', key: `opencode:ses_fold_${key}`, engine: 'opencode', sessionId: `ses_fold_${key}`, ...(cwd ? { cwd } : {}), title: `${name} talk` },
      prompt: 'Look at the folder.', schedule: { type: 'cron', cron: '0 8 * * *' }, tz: 'UTC', catchUp: true, expiresAt: null, whenClosed: false,
      permission: { recorded: '' }, maxRunMinutes: 120, createdBy: model ? { kind: 'model', key: 'opencode:ses_fold_asker', title: 'Asker' } : { kind: 'user' },
      approval: model ? { state: 'pending', revision: 1, at } : { state: 'approved', revision: 1, at },
      trust: cwd ? { trusted: true, realPath: fs.realpathSync(cwd), at } : null, createdAt: at, updatedAt: at };
    for (const d of [prof.base, path.join(prof.base, 'schedules'), tasks]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
    const write = (f, doc) => fs.writeFileSync(f, `${JSON.stringify({ ...doc, format: formatOf(task), writer: writerStamp() }, null, 1)}\n`, { mode: 0o600 });
    write(path.join(tasks, `${id}.json`), task);
    write(path.join(tasks, `${id}.state.json`), { nextDueAt: 0, offsetMs: 0, lastRun: null, failures: { class: null, count: 0 }, ...state });
    if (runs.length) {
      const dir = path.join(tasks, `${id}.runs`);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      for (const slot of runs) {
        fs.writeFileSync(path.join(dir, `${slot}-1.json`), `${JSON.stringify({ runId: `${id}-${slot}`, slot, catchUp: false, claimedAt: slot + 1000, dispatchedAt: slot + 2000, endedAt: slot + 60e3,
          outcome: 'failed', reason: 'turn-failed: the turn ended in an error', conversationKey: null, summary: '', seen: false, format: formatOf(task), writer: writerStamp() }, null, 1)}\n`, { mode: 0o600 });
      }
    }
  };
  const alpha = path.join(T.root, 'sched-fold', 'alpha'), beta = path.join(T.root, 'sched-fold', 'beta');
  for (const d of [alpha, beta]) fs.mkdirSync(d, { recursive: true });
  const ra = fs.realpathSync(alpha), rb = fs.realpathSync(beta);

  let w = null;
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    const here = await w.call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;').catch(() => '');
    if (!check(!!here, `${NAME}: the window has a folder`, here)) return;
    put('here1', 'Here first', here);
    put('here2', 'Here second', here);
    /* A short name, which a 260 px view shows whole beside the task's number. */
    put('here3', 'Here third', prof.folder);
    put('a1', 'Alpha unseen', ra, { runs: [at - 7200e3, at - 3600e3] });
    put('a2', 'Alpha asked', ra, { state: { status: 'pending' }, model: true });
    put('a3', 'Alpha stopped', ra, { state: { status: 'paused', pausedReason: 'failures: credentials', failures: { class: 'credentials', count: 3 } } });
    put('b1', 'Beta only', rb);
    put('n1', 'Nowhere', '');
    const ALL = Object.values(made).sort();
    const theme = (id, cls) => w.call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id)
      .then(() => until(() => w.page.evaluate((c) => { const wb = document.querySelector('.monaco-workbench'); return !!wb && wb.classList.contains(c); }, cls), 20000)).catch(() => false);
    const heads = (f) => f.evaluate(readHeads).catch(() => null);
    const byName = (hs, n) => (hs || []).find((g) => g.name === n) || null;
    const headOf = (f, n) => f.locator('#body .group').filter({ has: f.locator('.gname', { hasText: new RegExp(`^${esc(n)}$`) }) }).locator('button.ghead').first();
    const waitHeads = (f, test, ms = 15000) => until(async () => { const hs = await heads(f); return hs && test(hs) ? hs : null; }, ms, 250);
    const HERE = path.basename(here);
    const listed = (hs) => hs.length === 4 && hs.flatMap((g) => g.rows).length === 8;

    // P0. Every group starts open.
    let f = await k.hostReady(90000);
    if (!check(!!f, `${NAME}: the view reads the list from the conversation host`)) return;
    /* The tasks went into the host's files after the window first read the list: the view reads it again when it is shown again. */
    const first = await until(async () => {
      const hs = await heads(f);
      if (hs && listed(hs)) return hs;
      f = (await k.again()) || f;
      return null;
    }, 60000, 1000);
    check(!!first && first.every((g) => g.button && g.expanded === 'true' && !g.folded && g.turned === true && /^\d+$/.test(g.count) && !g.look),
      `${NAME}: every group starts open, its head a button with aria-expanded true and the arrow turned down, its count a bare number and no badge`, first || await heads(f));
    check(!!first && first[0].here && first[0].rows.length === 3 && [made.here1, made.here2, made.here3].every((id) => first[0].rows.includes(id)),
      `${NAME}: the task whose folder is named as the machine running the test names it (${prof.folder}) is in this window's group with the two named as VS Code names it (${here}), marked this window and first`,
      first && first[0]);
    check(!!first && first[0].name === HERE && first[0].here && ['alpha', 'beta', 'No folder'].every((n) => byName(first, n))
      && byName(first, 'alpha').count === '3' && byName(first, 'No folder').title === 'Tasks whose conversation has no folder',
    `${NAME}: this window's folder first, then alpha with its three tasks, beta and the tasks with no folder`, first);
    check(!!first && JSON.stringify(first.flatMap((g) => g.rows).sort()) === JSON.stringify(ALL), `${NAME}: and every task is listed`, first);
    await k.toastsAway();
    await k.away();
    const rough0 = await k.look(f);
    check(rough0.length === 0, `${NAME}: nothing of the view is cut off, overlaps or reaches past its edge with every group open`, rough0);
    await shot('scheduled-fold-00-open', { on: w.page, features: ['scheduled-fold'], part: PANEL,
      expect: `The bottom panel on its Scheduled tasks tab, the view across it, every group open: "${HERE}" marked "this window" with 3, then "alpha" with 3, "beta" with 1 and "No folder" with 1, `
        + 'each head a row of its own with a small arrow before the name pointing down and the count at the right end, the head as plain text with no button frame; under each head its tasks, '
        + '"Alpha unseen" with a badge 2 and a yellow bar at its left. Nothing cut off or overlapping.' });

    // P1. A click folds alpha; Enter folds the tasks with no folder.
    await headOf(f, 'alpha').click({ timeout: 5000 }).catch(() => {});
    const foldedA = await waitHeads(f, (hs) => { const a = byName(hs, 'alpha'); return !!a && a.expanded === 'false' && a.turned === false; });
    const a = byName(foldedA, 'alpha');
    check(!!a && a.folded && a.rows.length === 0 && a.count === '3 tasks' && a.look === '4' && a.lookTitle === LOOK_TITLE,
      `${NAME}: a click on alpha's head folds it: no task under it, the arrow pointing right, "3 tasks" and a badge 4 whose hover names the unseen results, the approval and the pause`, a || await heads(f));
    check(!!a && a.label === 'alpha: 3 tasks, 4 to look at', `${NAME}: its head's accessible name says the same in words`, a);
    check(!!a && a.focused, `${NAME}: and the head keeps the focus once the view is drawn again`, a);
    check(!!foldedA && ['beta', 'No folder', HERE].every((n) => { const g = byName(foldedA, n); return g && g.expanded === 'true' && g.rows.length > 0; }),
      `${NAME}: the other groups stay open`, foldedA);
    await headOf(f, 'No folder').press('Enter', { timeout: 5000 }).catch(() => {});
    const foldedN = await waitHeads(f, (hs) => { const n = byName(hs, 'No folder'); return !!n && n.expanded === 'false'; });
    const n = byName(foldedN, 'No folder');
    check(!!n && n.folded && n.rows.length === 0 && n.count === '1 task' && !n.look && n.focused,
      `${NAME}: Enter on the head of the tasks with no folder folds it too: "1 task" and no badge, as nothing there waits, the focus still on its head`, n || await heads(f));
    await k.toastsAway();
    await k.away();
    const rough1 = await k.look(f);
    check(rough1.length === 0, `${NAME}: nothing of the view is cut off, overlaps or reaches past its edge with two groups folded`, rough1);
    await shot('scheduled-fold-01-folded', { on: w.page, features: ['scheduled-fold'], part: PANEL,
      expect: `The Scheduled tasks view with "${HERE}" and "beta" open, each with its tasks, and "alpha" and "No folder" folded, no task under them: their arrows point right; `
        + 'alpha\'s head ends in "3 tasks" and a round badge 4 in the badge colours, No folder\'s in "1 task" alone. A folded head takes one line and the next group follows close under it. '
        + 'Nothing cut off or overlapping.' });

    // P2. Reloaded, the folds are kept.
    check(!!await w.reload(), `${NAME}: the window reloads`);
    f = await k.hostReady(90000);
    const kept = f ? await waitHeads(f, (hs) => hs.length === 4, 45000) : null;
    check(!!kept && byName(kept, 'alpha').expanded === 'false' && byName(kept, 'alpha').rows.length === 0 && byName(kept, 'No folder').expanded === 'false'
      && byName(kept, 'beta').expanded === 'true' && byName(kept, HERE).expanded === 'true' && byName(kept, 'beta').rows.length === 1 && byName(kept, HERE).rows.length === 3,
    `${NAME}: after a reload, the first list the view draws has alpha and the tasks with no folder folded and the others open`, kept || (f && await heads(f)));
    check(!!kept && byName(kept, 'alpha').count === '3 tasks' && byName(kept, 'alpha').look === '4', `${NAME}: alpha's head still says 3 tasks and 4 to look at`, kept && byName(kept, 'alpha'));

    // P3. Narrow, then the light theme narrow and wide.
    const narrowAt = await k.panelWidth(260);
    check(narrowAt > 0 && narrowAt <= 300, `${NAME}: the bottom panel, moved to the right, is about 260 px wide`, narrowAt);
    f = (await k.frame()) || f;
    const narrow = await waitHeads(f, (hs) => hs.length === 4 && byName(hs, 'alpha').expanded === 'false');
    check(!!narrow && byName(narrow, 'alpha').count === '3 tasks' && byName(narrow, 'alpha').look === '4', `${NAME}: narrow, alpha is still folded with its counts`, narrow);
    await k.toastsAway();
    await k.away();
    const rough2 = await k.look(f);
    check(rough2.length === 0, `${NAME}: nothing of the narrow view is cut off, overlaps or reaches past its edge`, rough2);
    await shot('scheduled-fold-02-narrow', { on: w.page, features: ['scheduled-fold'], part: PANEL,
      expect: 'The Scheduled tasks view about 260 px wide at the right of the editor: each group head on one line, its arrow, the folder\'s name and at the right end its count; '
        + 'alpha\'s folded head with "3 tasks" and the badge 4 side by side, No folder\'s with "1 task", the open groups\' tasks under them. Nothing cut off or overlapping.' });
    if (check(!!await theme('Default Light Modern', 'vs'), `${NAME}: the window switches to the light theme`)) {
      f = (await k.frame()) || f;
      const lit = await until(async () => { const r = await k.read(f); return r && r.light ? r : null; }, 15000, 300);
      check(!!lit, `${NAME}: the view's page takes the light theme`, lit);
      await k.toastsAway();
      await k.away();
      const rough3 = await k.look(f);
      check(rough3.length === 0, `${NAME}: nothing of the narrow view in the light theme is cut off, overlaps or reaches past its edge`, rough3);
      await shot('scheduled-fold-03-light-narrow', { on: w.page, features: ['scheduled-fold'], part: PANEL,
        expect: 'The same narrow view in the light theme: dark text on a light background, the arrows drawn in the text\'s colour, alpha\'s badge 4 still in the badge colours. Nothing cut off or overlapping.' });
      await k.panelBottom();
      f = (await k.frame()) || f;
      await waitHeads(f, (hs) => hs.length === 4);
      await k.toastsAway();
      await k.away();
      const rough4 = await k.look(f);
      check(rough4.length === 0, `${NAME}: nothing of the wide view in the light theme is cut off, overlaps or reaches past its edge`, rough4);
      await shot('scheduled-fold-04-light', { on: w.page, features: ['scheduled-fold'], part: PANEL,
        expect: `The Scheduled tasks view across the bottom panel in the light theme: "${HERE}" and "beta" open with their tasks, "alpha" folded with "3 tasks" and a badge 4 at the right end, "No folder" folded with "1 task". Nothing cut off or overlapping.` });
    } else {
      await k.panelBottom();
      f = (await k.frame()) || f;
    }

    // P4. Opened again, every task is back.
    await headOf(f, 'alpha').click({ timeout: 5000 }).catch(() => {});
    const openA = await waitHeads(f, (hs) => { const g = byName(hs, 'alpha'); return !!g && g.expanded === 'true' && g.turned === true; });
    const oa = byName(openA, 'alpha');
    check(!!oa && !oa.folded && oa.count === '3' && !oa.look && JSON.stringify([...oa.rows].sort()) === JSON.stringify([made.a1, made.a2, made.a3].sort()),
      `${NAME}: a click on alpha's head opens it again: its three tasks under it, its count a bare 3 and no badge`, oa || await heads(f));
    await headOf(f, 'No folder').press('Space', { timeout: 5000 }).catch(() => {});
    const all = await waitHeads(f, (hs) => hs.every((g) => g.expanded === 'true') && listed(hs));
    check(!!all && JSON.stringify(all.flatMap((g) => g.rows).sort()) === JSON.stringify(ALL),
      `${NAME}: Space on the head of the tasks with no folder opens it, and every task is listed again`, all || await heads(f));
  } finally {
    for (const id of Object.values(made)) {
      for (const x of [`${id}.json`, `${id}.state.json`]) { try { fs.rmSync(path.join(tasks, x), { force: true }); } catch (_) { /* not there */ } }
      try { fs.rmSync(path.join(tasks, `${id}.runs`), { recursive: true, force: true }); } catch (_) { /* not there */ }
    }
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
