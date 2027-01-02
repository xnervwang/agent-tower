// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-approve of test/vscode/chat/run.js: tasks a model asked for wait in the Scheduled tasks view for the
 * user's approval, in a window of its own (lib/scheduled-kit.js) with agentTower.chat.scheduledTasks on. The window
 * test's agents play recorded turns and call no tools, so the step puts two such tasks in the host's files as a model's
 * request leaves them (made by the model of a conversation of the window, pending, at revision 1), and has the view read
 * the list again.
 *
 * - The tasks carry no number, as a build before numbers writes them: the host numbers them 1 and 2, made at one time
 *   and so by id, and each row shows its number before its name.
 * - Each waits for approval: Approve… and Reject under it, Run now and Pause greyed out. The dialogs below name the
 *   task by its number and its name (#1 "Review watch").
 * - Approve… shows a modal dialog with the whole of the task (its conversation by its title and agent, its times and
 *   zone, when it ends, the conversation that asked for it, its revision and its prompt); approved, the task is active, with its next run and its buttons live,
 *   and the host keeps the approval of that revision.
 * - Reject asks too; rejected, the task is cancelled and its buttons to decide go.
 * - A task whose prompt has 500 lines of 200 characters: its dialog keeps to what fits on the screen, with Show Details,
 *   which opens the whole of it in a read-only editor and shows the same dialog again, its buttons in the window;
 *   Approve there approves it (src/long-dialog.js).
 */
const crypto = require('crypto');
const path = require('path');
const { windowFor, storeOf, kit, PANEL, ROOT } = require('./scheduled-kit');

const NAME = 'scheduled-approve';
const PROMPT = 'Look at the open pull requests.\nSay which wait for a review.';

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until } = T;
  const prof = windowFor(T, 'sched-approve');
  const store = storeOf(prof.base);
  let w = null;
  const ids = [];
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    const c = await k.conversation();
    if (!c) return;
    const cwd = await w.call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;');
    const { machineId, machineLabel } = require(path.join(ROOT, 'src', 'schedules', 'machine.js'));
    const real = require('fs').realpathSync(cwd);
    const at = Date.now();
    const asked = (name) => {
      const id = crypto.randomBytes(6).toString('hex');
      ids.push(id);
      store.put({ id, revision: 1, name, machine: machineId(), machineLabel: machineLabel(),
        target: { kind: 'conversation', key: `opencode:${c.id}`, engine: 'opencode', sessionId: c.id, cwd, title: 'Pull requests' }, prompt: PROMPT,
        schedule: { type: 'cron', cron: '3 9 1 1 *' }, tz: 'UTC', catchUp: true, expiresAt: at + 7 * 86400e3, whenClosed: false, permission: { recorded: '' },
        maxRunMinutes: 120, createdBy: { kind: 'model', key: `opencode:${c.id}` }, approval: { state: 'pending', revision: 1, at: 0 },
        trust: { trusted: false, realPath: real, at }, createdAt: at, updatedAt: at });
      return id;
    };
    const yes = asked('Review watch');
    const no = asked('Nightly sweep');

    const f = await k.again();
    const listed = f ? await k.until(f, (r) => !!k.row(r, yes) && !!k.row(r, no), 45000) : null;
    if (!check(!!listed, `${NAME}: the view lists both tasks the conversation's model asked for`, listed || (f && await k.read(f)))) return;
    /* Written as a build before numbers writes them, at one time: the host numbers them 1 and 2, the lesser id first. */
    const nums = await until(() => { const a = (store.task(yes) || {}).number, b = (store.task(no) || {}).number; return a && b ? { [yes]: a, [no]: b } : null; }, 30000, 500);
    const want = [yes, no].sort();
    check(!!nums && nums[want[0]] === 1 && nums[want[1]] === 2, `${NAME}: the host numbers the two tasks it found without a number 1 and 2, made at one time and so by id`, nums);
    const numbered = nums ? await k.until(f, (r) => (k.row(r, yes) || {}).number === `#${nums[yes]}` && (k.row(r, no) || {}).number === `#${nums[no]}`, 30000) : null;
    check(!!numbered, `${NAME}: and each row shows its number before its name`, numbered ? [k.row(numbered, yes), k.row(numbered, no)] : await k.read(f));
    const label = (id, name) => `#${(nums || {})[id]} "${name}"`;

    // A1. Each waits for approval.
    const waiting = (x) => !!x && x.status === 'Waiting for your approval' && x.decide.map((b) => b.text).join() === 'Approve…,Reject'
      && x.acts.find((b) => b.act === 'run').disabled && x.acts.find((b) => b.act === 'pause').disabled && !x.next;
    check(waiting(k.row(listed, yes)) && waiting(k.row(listed, no)), `${NAME}: each waits for approval, with Approve… and Reject, Run now and Pause greyed out`,
      [k.row(listed, yes), k.row(listed, no)]);
    await k.toastsAway();
    await k.away();
    const rough = await k.look(f);
    check(rough.length === 0, `${NAME}: nothing of the two rows is cut off, overlaps or reaches past its edge`, rough);
    await shot('scheduled-approve-00-pending', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANEL,
      expect: 'The bottom panel on its Scheduled tasks tab, the view across it: under "ws" (this window) the tasks "Nightly sweep" and "Review watch", each with its number (#1 or #2, lighter) before its name, its conversation, "Waiting for your '
        + 'approval" in yellow, and on the line under it Approve… (filled) and Reject side by side. Nothing cut off or overlapping.' });

    // A2. Approve.
    await k.act(f, yes, 'approve');
    const shown = await until(() => k.dialog(), 10000);
    const detail = shown ? shown.detail : '';
    check(!!shown && shown.message === `Approve the scheduled task ${label(yes, 'Review watch')}?` && shown.buttons.includes('Approve') && detail.includes('When: cron 3 9 1 1 * (UTC)')
      && /^Sends to: ".+" \(OpenCode\)$/m.test(detail) && /^Asked for by: the model of ".+" \(OpenCode\), the conversation it sends to$/m.test(detail) && !/^Revision: /m.test(detail) && detail.includes(PROMPT) && /^Expires: [A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}, (\d{4}, )?\d\d:\d\d UTC$/m.test(detail),
    `${NAME}: Approve… shows the whole task in a modal dialog, named by its number and name: its conversation by title and agent, its times and zone, when it expires, in the card's words, the conversation that asked for it and its prompt`, shown);
    if (shown) await k.pressDialog('Approve');
    const approved = await k.until(f, (r) => { const x = k.row(r, yes); return !!x && !x.status && !x.decide.length && !!x.next && x.acts.every((b) => !b.disabled); }, 30000);
    const kept = store.task(yes) || {};
    check(!!approved && kept.approval && kept.approval.state === 'approved' && kept.approval.revision === 1 && (store.state(yes) || {}).status === 'active',
      `${NAME}: approved, it is active, with its next run and its buttons live, and the host keeps the approval of revision 1`, { row: approved && k.row(approved, yes), task: kept.approval });

    // A2b. A long prompt.
    const LONG = Array.from({ length: 500 }, (_, i) => `Step ${i + 1}: ${'upload the probe file and read it back, then compare what came back with what went up; '.repeat(3)}`.slice(0, 200)).join('\n');
    const big = asked('Upload probe');
    store.put(Object.assign(store.task(big), { prompt: LONG }));
    const f2 = await k.again();
    const bigListed = f2 ? await k.until(f2, (r) => !!k.row(r, big), 45000) : null;
    check(!!bigListed, `${NAME}: the view lists a task with a prompt of 500 lines`, bigListed || (f2 && await k.read(f2)));
    await k.act(f2, big, 'approve');
    const cut = await until(() => k.dialog(), 10000);
    const fits = (d) => !!d && d.detail.split('\n').length <= 18 && d.detail.length <= 1000;
    check(fits(cut) && cut.buttons.includes('Show Details') && /… and \d+ more lines$/.test(cut.detail),
      `${NAME}: a prompt of 500 lines: the dialog keeps to a few lines, says how many more there are, and has Show Details`, cut && { lines: cut.detail.split('\n').length, chars: cut.detail.length, buttons: cut.buttons });
    const room = await w.page.evaluate(() => { const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); if (!b) return null;
      return [...b.querySelectorAll('.dialog-buttons .monaco-button')].map((x) => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth; }); }).catch(() => null);
    check(!!room && room.length >= 3 && room.every(Boolean), `${NAME}: and its buttons are all in the window`, room);
    if (cut) await k.pressDialog('Show Details');
    const doc = await until(() => w.call('const e = vscode.window.activeTextEditor; return e ? { scheme: e.document.uri.scheme, text: e.document.getText() } : null;').catch(() => null)
      .then((d) => (d && d.scheme === 'agent-tower-content' ? d : null)), 15000);
    check(!!doc && doc.text.includes(LONG), `${NAME}: Show Details opens the whole of it in a read-only editor`, doc && { scheme: doc.scheme, chars: doc.text.length });
    const again = await until(() => k.dialog(), 10000);
    check(!!again && !!cut && again.message === cut.message && again.detail === cut.detail, `${NAME}: then the same dialog is shown again`, again);
    if (again) await k.pressDialog('Approve');
    const bigDone = await k.until(f2, (r) => { const x = k.row(r, big); return !!x && !x.status && !x.decide.length; }, 30000);
    check(!!bigDone && (store.task(big) || { approval: {} }).approval.state === 'approved', `${NAME}: and Approve there approves it`, store.task(big) && store.task(big).approval);

    // A3. Reject.
    await k.act(f2, no, 'reject');
    const sure = await until(() => k.dialog(), 10000);
    check(!!sure && sure.message === `Reject the scheduled task ${label(no, 'Nightly sweep')}?` && sure.buttons.includes('Reject'), `${NAME}: Reject asks first, naming the task by its number and name`, sure);
    if (sure) await k.pressDialog('Reject');
    const rejected = await k.until(f2, (r) => { const x = k.row(r, no); return !!x && x.status === 'Cancelled' && !x.decide.length; }, 30000);
    check(!!rejected && (store.task(no) || { approval: {} }).approval.state === 'rejected' && (store.state(no) || {}).status === 'cancelled',
      `${NAME}: rejected, it is cancelled and its buttons to decide go`, rejected ? k.row(rejected, no) : { task: store.task(no), state: store.state(no) });
    await c.close();
  } finally {
    for (const id of ids) store.drop(id);
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
