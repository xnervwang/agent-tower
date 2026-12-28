// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-history of test/vscode/chat/run.js: a task's whole history of runs in a tab of the editor area
 * (src/scheduled-tasks/history.js), in a window of its own (lib/scheduled-kit.js) with agentTower.chat.scheduledTasks
 * on, the task made through the form for an OpenCode conversation on the run's fake backend.
 *
 * The task is given 320 runs before the tab opens, as the host keeps them (src/schedules/store.js): the latest 200 a
 * file each, and 120 older ones in the month files of September and October 2026.
 *
 * - The task's row has Show All Runs among the buttons that show while the pointer is over it, after Pause.
 * - It opens the tab Runs of #1 "<name>", the task being the first of the window's host: the task's number and name,
 *   Page 1 of 7, 320 runs, and the 50 newest runs, each as the view draws a run under a task's arrow. Nothing in it is
 *   cut off or overlaps.
 * - Next shows page 2, from the 51st newest; Last page 7, the 20 oldest, the last of them the first run; First page 1.
 * - On page 2, Run now's run, once it has ended, leaves the page as it was: page 2, the same runs. First then shows it
 *   at the top, of 321 runs.
 * - On page 1, the next Run now's run comes in at the top by itself, of 322 runs.
 * - Narrowed to a fifth of the editor area, the page's buttons wrap and nothing is cut off or overlaps.
 * - A task that starts a new conversation each time, whose run started the conversation: its run in the tab has Open
 *   Conversation, which opens that conversation's tab.
 */
const fs = require('fs');
const path = require('path');
const { windowFor, storeOf, kit, problems, PANEL, EDITOR, ROOT } = require('./scheduled-kit');

const NAME = 'scheduled-history';
const TASK = 'History check';
const REPLY = 'The build is green.';
const PROMPT = `Look at the build.\nPlay: ${JSON.stringify([{ type: 'text', delta: REPLY }])}`;
/* The tab's title for the task numbered `n`. */
const tabOf = (n) => `Runs of #${n} "${TASK}"`;
const HOUR = 3600e3;
/* What looks rough in the tab (scheduled-kit.js problems()). */
const LOOK = Object.freeze({
  cut: ['.hist h1', '.pager button', '.run .when', '.run .what'],
  inside: ['.hist h1', '.pager', '.pager button', '.pager .where', '.pager .count', 'li.run', '.run .summary', '.run .open-run'],
  apart: ['.pager', '.runs'],
});

/* In the tab's page: what it shows. */
function readHistory() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const pager = document.querySelector('.hist .pager');
  return {
    /* The heading's name without the number before it, and the number. */
    name: (() => { const h = document.querySelector('.hist h1'); if (!h) return ''; const c = h.cloneNode(true); const n = c.querySelector('.num'); if (n) n.remove(); return text(c); })(),
    number: text(document.querySelector('.hist h1 .num')), where: text(pager && pager.querySelector('.where')), count: text(pager && pager.querySelector('.count')),
    buttons: pager ? [...pager.querySelectorAll('button')].map((b) => ({ to: b.dataset.page, text: text(b), disabled: b.disabled })) : [],
    bottom: !!document.querySelector('.hist .pager.bottom'), banner: text(document.querySelector('.hist .banner')), empty: text(document.querySelector('.hist .runs.none')),
    rows: [...document.querySelectorAll('.hist .runs li.run')].map((x) => ({ when: text(x.querySelector('.when')), what: text(x.querySelector('.what')), why: text(x.querySelector('.why')),
      summary: text(x.querySelector('.summary')), open: !!x.querySelector('a.open-run') })),
    top: Math.round(window.scrollY), width: document.documentElement.clientWidth,
  };
}

/* Writes the 320 runs of task `id` under `base` as the host keeps them: 200 record files, hourly from 2026-11-01, and
   60 lines in each of the month files of September and October 2026, every twelve hours. Every seventh run was
   skipped and every eleventh failed; the summary names each run by its place, the oldest 1. */
function seed(base, id) {
  const tasks = path.join(base, 'schedules', 'tasks');
  const runs = path.join(tasks, `${id}.runs`), months = path.join(tasks, `${id}.history`);
  for (const d of [runs, months]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  const { FORMAT, writerStamp } = require(path.join(ROOT, 'src', 'schedules', 'format.js'));
  const rec = (slot, i) => {
    const outcome = i % 11 === 0 ? 'failed' : i % 7 === 0 ? 'skipped' : 'done';
    return { runId: `${id}-${slot}`, slot, catchUp: i % 50 === 3, claimedAt: outcome === 'skipped' ? 0 : slot + 1000, dispatchedAt: outcome === 'skipped' ? 0 : slot + 2000, endedAt: slot + 90e3,
      outcome, reason: outcome === 'failed' ? 'turn-failed: the turn ended in an error' : outcome === 'skipped' ? 'busy-slot: the run before it has not ended' : null,
      conversationKey: null, summary: outcome === 'done' ? `Run ${i} of the history: the build is green and nothing waits for you.` : '', seen: true };
  };
  let i = 0;
  for (const [month, start] of [['2026-09', Date.UTC(2026, 8, 1)], ['2026-10', Date.UTC(2026, 9, 1)]]) {
    const lines = [];
    for (let j = 0; j < 60; j++) {
      const slot = start + j * 12 * HOUR;
      const doc = rec(slot, ++i);
      const line = { k: `${slot}-1`, f: FORMAT, slot, n: 1 };
      for (const [key, v] of Object.entries(doc)) if (!['seen'].includes(key) && v !== null && v !== '' && v !== false && v !== 0) line[key] = v;
      lines.push(JSON.stringify(line));
    }
    fs.writeFileSync(path.join(months, `${month}.jsonl`), `${lines.join('\n')}\n`, { mode: 0o600 });
  }
  for (let j = 0; j < 200; j++) {
    const slot = Date.UTC(2026, 10, 1) + j * HOUR;
    fs.writeFileSync(path.join(runs, `${slot}-1.json`), `${JSON.stringify({ ...rec(slot, ++i), format: FORMAT, writer: writerStamp() }, null, 1)}\n`, { mode: 0o600 });
  }
  return i;
}

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until, sleep } = T;
  const prof = windowFor(T, 'sched-history');
  const store = storeOf(prof.base);
  let w = null;
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    const c = await k.conversation();
    if (!c) return;
    const task = await k.makeTask({ name: TASK, target: c.id, prompt: PROMPT, preset: 'daily', time: '06:00', tz: 'UTC', whenClosed: false });
    if (!task) return;
    /* The first task of this window's host: number 1. */
    const TAB = tabOf(task.number);
    check(task.number === 1, `${NAME}: the task is number 1, the first this window's host made`, task.number);
    check(seed(prof.base, task.id) === 320, `${NAME}: the task is given 320 runs, 200 in record files and 120 in the month files of September and October 2026`);
    const f = await k.view();
    const listed = f ? await k.until(f, (r) => !!k.row(r, task.id), 30000) : null;
    if (!check(!!listed, `${NAME}: the view lists the task`, listed)) return;

    // H1. The button.
    const over = await k.hovered(f, task.id);
    check(!!over && over.actsShown && over.acts.map((b) => b.act).join() === 'run,pause,history,edit,remove' && !over.acts.find((b) => b.act === 'history').disabled
      && over.acts.find((b) => b.act === 'history').title === 'Show All Runs',
    `${NAME}: Show All Runs shows with the row's other buttons while the pointer is over it, after Pause`, over);
    await k.toastsAway();
    await shot('scheduled-history-00-button', { on: w.page, features: ['scheduled-tasks', 'scheduled-history'], part: PANEL,
      expect: `The bottom panel on its Scheduled tasks tab, the task "${TASK}" under the pointer with five icon buttons at the right of its name: a triangle (Run now), two bars (Pause), `
        + 'a clock with an arrow curling round it (Show All Runs), a pencil (Edit) and a bin (Delete), the same size and colour, evenly apart. Nothing cut off or overlapping.' });

    // H2. The tab.
    await k.act(f, task.id, 'history');
    const tabbed = await until(async () => ((await k.tabs()).includes(TAB) ? true : null), 15000);
    check(!!tabbed, `${NAME}: it opens the tab ${TAB}`, await k.tabs());
    const frame = await until(async () => {
      for (const fr of w.page.frames()) { try { if (await fr.$('.hist .pager')) return fr; } catch (_) { /* detached */ } }
      return null;
    }, 20000, 250);
    if (!check(!!frame, `${NAME}: the tab shows the task's runs`)) return;
    const read = () => frame.evaluate(readHistory).catch(() => null);
    const wait = (test, ms = 20000) => until(async () => { const r = await read(); return r && test(r) ? r : null; }, ms, 250);
    const page1 = await wait((r) => r.where === 'Page 1 of 7' && r.rows.length === 50);
    check(!!page1 && page1.name === TASK && page1.number === `#${task.number}` && page1.count === '320 runs' && page1.bottom && page1.buttons.slice(0, 4).map((b) => `${b.text}${b.disabled ? '-' : ''}`).join() === 'First-,Previous-,Next,Last',
      `${NAME}: with the task's number and name, Page 1 of 7, 320 runs, First and Previous greyed, and the pager under the runs too`, page1 || await read());
    check(!!page1 && page1.rows[0].summary === 'Run 320 of the history: the build is green and nothing waits for you.' && page1.rows[0].what === 'Done'
      && page1.rows.some((r) => r.what === 'Skipped' && r.why.startsWith('the conversation was busy')) && page1.rows.some((r) => r.what === 'Failed'),
    `${NAME}: newest first, each run with its time, result, reason and summary`, page1 && page1.rows.slice(0, 12));
    await k.away();
    const rough = await frame.evaluate(problems, LOOK).catch((e) => [e.message]);
    check(rough.length === 0, `${NAME}: nothing of the first page is cut off, overlaps or reaches past its edge`, rough);
    await shot('scheduled-history-01-first', { on: w.page, features: ['scheduled-tasks', 'scheduled-history'], part: EDITOR,
      expect: `An editor tab "${TAB}": the heading "#${task.number} ${TASK}", its number lighter and not bold, "Every run of this task, newest first." in grey, then a row of buttons First and Previous (greyed), "Page 1 of 7 · 320 runs", Next and Last; `
        + 'under it a list of runs behind a thin line on the left, each a date and time, "Done" in green, "Skipped" in yellow or "Failed" in red, a reason after the last two, and for a Done run a grey line '
        + '"Run <n> of the history: the build is green and nothing waits for you." under it. The list goes on past the bottom of the tab. Nothing cut off or overlapping.' });

    // H3. Next, Last, First.
    const press = (to) => frame.click(`.hist .pager button[data-page="${to}"]`, { timeout: 5000 }).catch(() => frame.evaluate((x) => { const b = document.querySelector(`.hist .pager button[data-page="${x}"]`); if (b) b.click(); }, to));
    await press('next');
    const page2 = await wait((r) => r.where === 'Page 2 of 7');
    check(!!page2 && page2.rows.length === 50 && page2.rows[0].summary.startsWith('Run 270 ') && page2.top === 0, `${NAME}: Next shows page 2, from the 51st newest, from its top`, page2 && page2.rows.slice(0, 2));
    await press('last');
    const page7 = await wait((r) => r.where === 'Page 7 of 7');
    check(!!page7 && page7.rows.length === 20 && page7.rows[19].summary.startsWith('Run 1 ') && page7.buttons.slice(0, 4).map((b) => `${b.text}${b.disabled ? '-' : ''}`).join() === 'First,Previous,Next-,Last-',
      `${NAME}: Last shows page 7, the 20 oldest runs, the first run last, with Next and Last greyed`, page7 && { rows: page7.rows.slice(-2), buttons: page7.buttons });
    await shot('scheduled-history-02-last', { on: w.page, features: ['scheduled-tasks', 'scheduled-history'], part: EDITOR,
      expect: `The tab "${TAB}" on its last page: "Page 7 of 7 · 320 runs", Next and Last greyed, and runs from September 2026, their dates with the year. Nothing cut off or overlapping.` });
    await press('first');
    check(!!await wait((r) => r.where === 'Page 1 of 7'), `${NAME}: First shows page 1 again`, await read());

    // H4. A run that comes while page 2 is shown, then on page 1.
    await press('next');
    const before = await wait((r) => r.where === 'Page 2 of 7');
    await k.act(f, task.id, 'run');
    const ran = await until(() => { const r = store.runs(task.id).filter((x) => x.outcome === 'done' && x.summary === REPLY); return r.length === 1 ? r[0] : null; }, 90000, 500);
    check(!!ran, `${NAME}: Run now runs the task, its record done`, store.runs(task.id).slice(-2));
    await sleep(3000);
    const stayed = await read();
    check(!!before && !!stayed && stayed.where === 'Page 2 of 7' && stayed.count === '320 runs' && JSON.stringify(stayed.rows) === JSON.stringify(before.rows),
      `${NAME}: on page 2 the new run leaves the page as it was`, { before: before && before.rows.slice(0, 2), stayed: stayed && { where: stayed.where, count: stayed.count, rows: stayed.rows.slice(0, 2) } });
    await press('first');
    const first = await wait((r) => r.where === 'Page 1 of 7' && r.count === '321 runs' && r.rows[0].summary === REPLY);
    check(!!first, `${NAME}: First shows it at the top, of 321 runs`, await read());
    await k.act(f, task.id, 'run');
    const again = await wait((r) => r.count === '322 runs' && r.rows[0].summary === REPLY && r.rows[1].summary === REPLY, 90000);
    check(!!again && again.where === 'Page 1 of 7', `${NAME}: on page 1 the next run comes in at the top by itself, of 322 runs`, again || await read());
    check(fs.readdirSync(path.join(store.root, 'tasks', `${task.id}.runs`)).length === 200 && fs.readdirSync(path.join(store.root, 'tasks', `${task.id}.history`)).sort().join() === '2026-09.jsonl,2026-10.jsonl,2026-11.jsonl',
      `${NAME}: the host keeps 200 record files, the two runs having pushed the oldest two into the month file of November 2026`, fs.readdirSync(path.join(store.root, 'tasks', `${task.id}.history`)));

    // H5. Narrow.
    /* Two groups side by side, the one that holds the tab the narrow one, whichever of the two VS Code put it in. */
    await w.call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: 0.5 }, { size: 0.5 }] }); return true;').catch(() => false);
    const group = await w.call('return vscode.window.tabGroups.all.findIndex((g) => g.tabs.some((x) => x.label === arg));', TAB).catch(() => -1);
    await w.call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: arg === 1 ? [{ size: 0.78 }, { size: 0.22 }] : [{ size: 0.22 }, { size: 0.78 }] }); return true;', group).catch(() => false);
    const narrow = await wait((r) => r.width > 0 && r.width < 440, 15000);
    check(!!narrow, `${NAME}: the tab narrowed to a fifth of the editor area, under 440 pixels`, await read());
    await sleep(500);
    const roughNarrow = await frame.evaluate(problems, LOOK).catch((e) => [e.message]);
    check(roughNarrow.length === 0, `${NAME}: narrow, nothing is cut off, overlaps or reaches past its edge`, roughNarrow);
    await shot('scheduled-history-03-narrow', { on: w.page, features: ['scheduled-tasks', 'scheduled-history'], part: EDITOR,
      expect: `The tab "${TAB}" in a narrow editor group at the left: the heading, the grey line under it wrapped, the buttons and "Page 1 of 7 · 322 runs" wrapped over two or three lines, `
        + 'and the runs, a run\'s reason and summary wrapped under its time and result. Nothing cut off or overlapping.' });
    await w.call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => false);

    // H6. Open Conversation, from a task that starts new conversations.
    const { machineId } = require(path.join(ROOT, 'src', 'schedules', 'machine.js'));
    const nid = 'abcabcabc001';
    const at = Date.UTC(2026, 11, 1, 9);
    store.put({ id: nid, revision: 1, name: 'New each time', machine: machineId(), machineLabel: 'here', prompt: 'Look.', schedule: { type: 'cron', cron: '0 9 * * *' }, tz: 'UTC',
      target: { kind: 'new', engine: 'opencode', cwd: prof.folder, settings: {} }, catchUp: true, whenClosed: false, expiresAt: null, maxRunMinutes: 120, permission: { recorded: '' },
      createdBy: { kind: 'user' }, approval: { state: 'approved', revision: 1, at: 1 }, trust: null, createdAt: 1, updatedAt: 1 },
    { status: 'active', pausedReason: null, nextDueAt: 0, offsetMs: 0, lastRun: null, failures: { class: null, count: 0 } });
    const { FORMAT, writerStamp } = require(path.join(ROOT, 'src', 'schedules', 'format.js'));
    fs.mkdirSync(path.join(store.root, 'tasks', `${nid}.runs`), { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(store.root, 'tasks', `${nid}.runs`, `${at}-1.json`), JSON.stringify({ runId: `${nid}-${at}`, slot: at, catchUp: false, claimedAt: at + 1000, dispatchedAt: at + 2000,
      endedAt: at + 60e3, outcome: 'done', reason: null, conversationKey: `opencode:${c.id}`, summary: 'Started a conversation.', seen: true, format: FORMAT, writer: writerStamp() }), { mode: 0o600 });
    await c.close();
    /* The view reads the list again once shown again. */
    const g = (await k.again()) || f;
    const newRow = await k.until(g, (r) => !!k.row(r, nid), 40000);
    if (check(!!newRow, `${NAME}: the view lists the task that starts new conversations`, newRow)) {
      await k.act(g, nid, 'history');
      const other = await until(async () => {
        for (const fr of w.page.frames()) { try { if ((await fr.evaluate(readHistory)).name === 'New each time') return fr; } catch (_) { /* detached */ } }
        return null;
      }, 20000, 250);
      const shown = other ? await until(async () => { const r = await other.evaluate(readHistory).catch(() => null); return r && r.rows.length === 1 ? r : null; }, 20000) : null;
      check(!!shown && shown.rows[0].open && shown.count === '1 run' && shown.number === '#2', `${NAME}: its tab, headed #2, the host having numbered the task it found without one, shows its run with Open Conversation`, shown);
      if (other) await other.click('a.open-run', { timeout: 5000 }).catch(() => other.evaluate(() => { const a = document.querySelector('a.open-run'); if (a) a.click(); }));
      const opened = await until(() => w.call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).some((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg && x.isActive);`, c.id).then((x) => x || null, () => null), 30000, 500);
      check(!!opened, `${NAME}: Open Conversation opens the conversation the run started`, await k.tabs());
    }
  } finally {
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run, readHistory, seed };
