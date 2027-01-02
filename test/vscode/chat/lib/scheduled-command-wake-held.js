// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-command-wake-held of test/vscode/chat/run.js: the results of a command task wait while the
 * conversation they wake waits for the user, in a window of its own (lib/scheduled-kit.js), on an OpenCode conversation
 * of the run's fake backend.
 *
 * - The conversation's turn asks to run a command and waits for the answer. A task that wakes it when its command fails
 *   is run now twice: neither result goes, each run's record waits (pending, waiting for the user), and the row says
 *   "Result not delivered yet: …" in the warning colour, each run under the arrow "Not delivered yet: …".
 * - The request answered, its turn ends; the two results then go as one message: the newer run is the one sent, the
 *   older merged into it; the page has one Scheduled task line, which names the two runs; the runs under the arrow say
 *   it woke the conversation and that the older was merged into the newer.
 * - The view wide and about 260 pixels wide while the results wait, and after: nothing cut off or overlapping; pictures.
 */
const { windowFor, storeOf, kit, PANEL, EDITOR } = require('./scheduled-kit');
const { linesOnPage, openLast, readOpened } = require('./scheduled-command-wake');

const NAME = 'scheduled-command-wake-held';
const TASK = 'Deploy watch';
const NOTE = 'The deploy check failed. Look at it.';
const WIN = process.platform === 'win32';
const LINE = WIN ? 'echo deploy broke& exit /b 3' : 'echo deploy broke; exit 3';
const ASK = 'Run the command `echo hold` with the shell tool, then reply with only the word held.';
const FEATURES = ['scheduled-commands'];

/* In a chat page: whether a request waits for its answer. */
const asking = () => !!document.querySelector('#log .permission:not(.settled)');

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until, sleep } = T;
  const prof = windowFor(T, 'sched-cmd-held');
  const store = storeOf(prof.base);
  let w = null;
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    if (!check(!!await k.hostReady(), `${NAME}: the view reads the list from the background process`)) return;
    const cwd = await w.call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;');
    const c = await k.conversation();
    if (!c) return;
    /* The conversation runs every tool without asking: Create Anyway in the dialog that says so. */
    await k.exec('agentTower.newScheduledTask');
    const form = await k.form('New Scheduled Task');
    if (!check(!!form, `${NAME}: New Scheduled Task opens its form`, await k.tabs())) return;
    await k.fill(form, { kind: 'command' });
    await k.fill(form, { name: TASK, line: LINE, cwd, wake: c.id, note: NOTE, preset: 'daily', time: '06:00', tz: 'UTC', whenClosed: false });
    const saved = await k.saveWake(form, 'New Scheduled Task');
    const task = saved.closed ? await until(() => store.named(TASK), 15000) : null;
    if (!check(!!task && !!saved.asked && task.target.key === `opencode:${c.id}`, `${NAME}: the task is made, its conversation's mode confirmed`, task || saved)) return;

    // H1. The conversation waits for an answer.
    let page = await c.again(15000);
    await c.send(ASK);
    const waits = page ? await until(() => page.evaluate(asking).catch(() => false), 30000, 300) : false;
    if (!check(!!waits, `${NAME}: the conversation's turn asks to run a command and waits for the answer`)) return;

    // H2. Two runs, neither sent.
    let f = await k.view();
    await k.until(f, (r) => !!k.row(r, task.id), 30000);
    const pending = (n) => until(() => { const rs = store.runs(task.id).filter((x) => x.wake && x.wake.state === 'pending'); return rs.length >= n ? rs : null; }, 60000, 500);
    await k.act(f, task.id, 'run');
    const one = await pending(1);
    check(!!one && one[0].wake.reason.split(':')[0] === 'waiting-approval', `${NAME}: the first run's result waits, its conversation waiting for the user`, store.runs(task.id));
    await until(() => (store.runs(task.id).every((x) => x.outcome !== 'dispatched') ? true : null), 30000, 300);
    await k.act(f, task.id, 'run');
    const two = await pending(2);
    check(!!two, `${NAME}: so does the second's`, store.runs(task.id));
    const yellow = await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && x.wakeRow.startsWith('Result not delivered yet: the conversation was waiting for you') && x.wakeTone === 'warn'; }, 30000);
    check(!!yellow, `${NAME}: the row says the result is not delivered yet, and why, in the warning colour`, k.row(await k.read(f), task.id));
    await k.toggle(f, task.id);
    const opened = await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && x.open && x.runs.length === 2; }, 15000);
    const runs0 = opened ? k.row(opened, task.id).runs : [];
    check(runs0.length === 2 && runs0.every((x) => x.wake.startsWith('Not delivered yet: the conversation was waiting for you') && x.wakeTone === 'warn'),
      `${NAME}: each run under the arrow says its result is not delivered yet`, runs0);
    await k.toastsAway();
    await k.away();
    const wide = await k.look(f);
    check(wide.length === 0, `${NAME}: nothing of the row and its runs is cut off, overlaps or reaches past its edge`, wide);
    await shot('scheduled-command-wake-held-00-waiting', { on: w.page, features: FEATURES, part: PANEL,
      expect: `The bottom panel on its Scheduled tasks tab: the task "${TASK}" with its echo line, "→ <the conversation> , when it fails", "Failed: exit code 3" in red, and a line in the warning `
        + 'colour "Result not delivered yet: the conversation was waiting for you to approve or answer something …"; its arrow open on two runs, each "Failed: exit code 3" with a warning-coloured '
        + '"Not delivered yet: …" line. Nothing cut off or overlapping.' });
    const narrowAt = await k.panelWidth(260);
    await k.toastsAway();
    await k.away();
    const narrow = narrowAt ? (await k.look(f)).filter((x) => !x.startsWith('li.task .name ')) : ['the panel could not be made narrow'];
    check(narrow.length === 0, `${NAME}: in a view about 260 pixels wide (${narrowAt}) nothing but a long name is cut off, overlaps or reaches past its edge`, narrow);
    await shot('scheduled-command-wake-held-01-narrow', { on: w.page, features: FEATURES, part: PANEL,
      expect: 'The Scheduled tasks view about 260 pixels wide: the command task, its lines wrapped inside the view, the warning-coloured "Result not delivered yet: …" line wrapped, the two runs with '
        + 'their "Not delivered yet: …" lines wrapped. Nothing reaches past the edge or overlaps.' });
    await k.panelBottom();

    // H3. The request answered: one message for the two.
    page = await c.again(15000);
    const before = page ? (await page.evaluate(linesOnPage).catch(() => [])).filter((x) => x.label === `Scheduled task "${TASK}"`).length : -1;
    check(before === 0, `${NAME}: no result reached the page while the conversation waited`, before);
    if (page) await page.locator('#log .permission:not(.settled) .perm-actions > button[data-decision]').first().click({ timeout: 10000 }).catch(() => {});
    const merged = await until(() => {
      const rs = store.runs(task.id).filter((x) => x.wake);
      return rs.length === 2 && rs[0].wake.state === 'merged' && rs[1].wake.state === 'sent' && rs[1].wake.outcome ? rs : null;
    }, 120000, 500);
    check(!!merged && merged[0].wake.mergedInto === merged[1].runId && merged[1].wake.outcome === 'done',
      `${NAME}: once its turn has ended, the two go as one message: the newer sent, the older merged into it`, store.runs(task.id).map((x) => x.wake));
    page = await c.again(15000);
    const label = `Scheduled task "${TASK}"`;
    const lines = page ? await until(async () => { const l = await page.evaluate(linesOnPage).catch(() => null); return l && l.some((x) => x.label === label) ? l : null; }, 30000) : null;
    check(!!lines && lines.filter((x) => x.label === label).length === 1, `${NAME}: the page has one Scheduled task line for the two`, lines);
    if (page) await page.evaluate(openLast, label).catch(() => null);
    const text = page ? await until(async () => { const r = await page.evaluate(readOpened, label).catch(() => null); return r && r.open ? r : null; }, 10000) : null;
    check(!!text && text.text.includes('Its command ran 2 times before this message could be sent, newest first:') && (text.text.match(/: failed: exit code 3/g) || []).length === 2,
      `${NAME}: it names the two runs, newest first`, text);
    /* Opened, the message is whole in its well: no height cap and no scroll of its own, which would keep the wheel. */
    const well = page ? await page.evaluate((l) => {
      const h = [...document.querySelectorAll('#log .line-head')].filter((x) => ((x.querySelector('.line-label') || {}).textContent || '').trim() === l).pop();
      const b = h && h.parentElement.querySelector('.user-box');
      return b ? { scroll: b.scrollHeight, client: b.clientHeight, overflow: getComputedStyle(b).overflowY, max: getComputedStyle(b).maxHeight } : null;
    }, label).catch(() => null) : null;
    check(!!well && well.scroll <= well.client + 1 && !/auto|scroll/.test(well.overflow) && well.max === 'none',
      `${NAME}: opened, the message shows whole under its line, with no scroll of its own`, well);
    await shot('scheduled-command-wake-held-02-merged', { on: w.page, features: FEATURES, part: EDITOR,
      expect: `The OpenCode chat tab: the request answered and the reply "held", then a message folded to a line "${label}" opened: "${NOTE}", "Its command ran 2 times before this message could `
        + 'be sent, newest first:", two lines each "- <a time>: failed: exit code 3, after <n> s. Full output …", the command in a code block, the folder, and "deploy broke" in a code block; '
        + 'the reply "OK." after it. Nothing cut off or overlapping.' });
    f = (await k.view()) || f;
    const after = await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && x.open && x.runs.length === 2 && /^Woke /.test(x.runs[0].wake) && /^Merged into the run at /.test(x.runs[1].wake); }, 30000);
    const runs1 = after ? k.row(after, task.id).runs : k.row(await k.read(f), task.id).runs;
    check(!!after && runs1[0].wake.endsWith(': done — OK.') && !k.row(after, task.id).wakeRow,
      `${NAME}: the runs say it woke the conversation and that the older was merged into the newer, and the row no longer says a result waits`, runs1);
    await sleep(200);
  } finally {
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
