// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-approve-native of test/vscode/chat/run.js: the approval dialog of a task with a prompt of some
 * hundreds of lines, as the system draws it. Its window has window.dialogStyle "native", VS Code's default, where a
 * modal message is the system's own dialog (macOS's alert, Windows' task dialog, GTK's message dialog), which grows
 * with its text and does not scroll; the other steps' windows draw VS Code's own dialog, which a page can read and
 * click. The dialog is outside every page, so the step takes a picture of the whole screen (lib/screen-shot.js), for
 * the look of the run to show whether the dialog's buttons are on the screen. The dialog is left open and goes with
 * the window; what its buttons do is step scheduled-approve's, on VS Code's own dialog.
 */
const crypto = require('crypto');
const path = require('path');
const { windowFor, storeOf, kit, ROOT } = require('./scheduled-kit');

const NAME = 'scheduled-approve-native';
/* 300 lines, every tenth of them some 200 characters long. */
const PROMPT = Array.from({ length: 300 }, (_, i) => (i % 10 === 9
  ? `Step ${i + 1}. Upload the probe file to the test bucket, read it back, and compare its size, its checksum and its last modified time with the ones the test wrote down before the upload; say which of the three differ and by how much.`
  : `Step ${i + 1}. Upload the probe file to the test bucket and check that it reads back the same.`)).join('\n');
/* How long the system takes to draw its dialog, which no page of the window tells: none of its events reach one. */
const DRAWN_MS = 2500;

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until, sleep } = T;
  const prof = windowFor(T, 'sched-native', { settings: { 'window.dialogStyle': 'native' } });
  const store = storeOf(prof.base);
  let w = null;
  let id = '';
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    const c = await k.conversation();
    if (!c) return;
    const cwd = await w.call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;');
    const { machineId, machineLabel } = require(path.join(ROOT, 'src', 'schedules', 'machine.js'));
    const at = Date.now();
    id = crypto.randomBytes(6).toString('hex');
    store.put({ id, revision: 1, name: 'Upload probe', machine: machineId(), machineLabel: machineLabel(),
      target: { kind: 'conversation', key: `opencode:${c.id}`, engine: 'opencode', sessionId: c.id, cwd, title: 'Uploads' }, prompt: PROMPT,
      schedule: { type: 'cron', cron: '3 9 1 1 *' }, tz: 'UTC', catchUp: true, expiresAt: at + 7 * 86400e3, whenClosed: false, permission: { recorded: '' },
      maxRunMinutes: 120, createdBy: { kind: 'model', key: `opencode:${c.id}` }, approval: { state: 'pending', revision: 1, at: 0 },
      trust: { trusted: false, realPath: require('fs').realpathSync(cwd), at }, createdAt: at, updatedAt: at });
    const f = await k.again();
    const listed = f ? await k.until(f, (r) => !!k.row(r, id), 45000) : null;
    if (!check(!!listed, `${NAME}: the view lists the task the conversation's model asked for`, listed || (f && await k.read(f)))) return;
    await k.toastsAway();
    await k.away();
    await k.act(f, id, 'approve');
    /* VS Code's own dialog, which this window does not draw, would show in the page. */
    const own = await until(() => k.dialog(), 3000, 300);
    check(!own, `${NAME}: with window.dialogStyle "native", Approve… asks in the system's dialog and not in one of VS Code's own`, own);
    await sleep(DRAWN_MS);
    const display = process.platform === 'linux' ? await w.call('return process.env.DISPLAY || "";').catch(() => '') : '';
    const took = await shot('scheduled-approve-native-00-screen', { screen: { display }, settle: 0, features: ['scheduled-tasks', 'scheduled-tasks-setting'],
      expect: 'The whole screen: VS Code\'s window and over it the system\'s own dialog (on macOS an alert sheet below the title bar, on Windows a task dialog, on Linux a GTK dialog) "Approve the scheduled task #1 "Upload probe"?", '
        + 'its detail the task\'s facts (Sends to, When, Ends, Asked for by, Revision), "Prompt:" and the first lines of the prompt ("Step 1. Upload the probe file…"), then a line that says how many more lines there are; '
        + 'its buttons Approve, Show Details and Cancel all on the screen, none of them cut off by its edge.' });
    check(!took || took.ok !== false, `${NAME}: a picture of the whole screen is taken`, took);
  } finally {
    if (id) store.drop(id);
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run, PROMPT };
