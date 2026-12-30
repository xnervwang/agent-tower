// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-command-again-native of test/vscode/chat/run.js: the approval dialog with the most buttons, as the
 * system draws it. A model's command task whose script changed after its approval asks again with Approve, Show
 * Changes, Show Script, Show Details and Cancel, its words kept to the most a dialog shows (src/long-dialog.js); the
 * script gains 60 lines, so that what changed fills it. The window has window.dialogStyle "native", VS Code's default,
 * whose dialog is the system's own and outside every page (step scheduled-approve-native, lib/screen-shot.js), so the
 * step takes a picture of the whole screen for the look of the run to show whether the five buttons are on it.
 *
 * The task is approved the first time from A's card, a button of the page; Run now then finds the script changed and
 * the task waits for the approval again; Approve… in the view asks in the system's dialog, which is left open and goes
 * with the window. What the dialog's buttons do is step scheduled-model-command's, on VS Code's own dialog.
 */
const fs = require('fs');
const path = require('path');
const { windowFor, storeOf, kit } = require('./scheduled-kit');
const { cardsOnPage } = require('./scheduled-model-command');

const NAME = 'scheduled-command-again-native';
const TASK = 'Build check';
const NOTE = 'Look at what the check found.';
const WIN = process.platform === 'win32';
const FILE = WIN ? 'check.cmd' : 'check.sh';
const LINE = `./${FILE} --since 1d`;
const SCRIPT = WIN ? '@echo off\r\necho checked %~1 %~2\r\n' : '#!/bin/sh\necho "checked $1 $2"\n';
/* What the script gains after its approval: 60 lines, more than the dialog holds. */
const MORE = Array.from({ length: 60 }, (_, i) => (WIN ? `echo step ${i + 1} of the logs\r\n` : `echo "step ${i + 1} of the logs"\n`)).join('');
/* How long the system takes to draw its dialog, which no page of the window tells. */
const DRAWN_MS = 2500;

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until, sleep } = T;
  const prof = windowFor(T, 'sched-cmd-native', { settings: { 'window.dialogStyle': 'native' } });
  const store = storeOf(prof.base);
  let w = null, script = '';
  const ids = [];
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    const b = await k.conversation();
    if (!b) return;
    const a = await k.conversation();
    if (!a) return;
    const cwd = await w.call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;');
    if (!check(!!cwd, `${NAME}: the window has a folder`, cwd)) return;
    script = path.join(cwd, FILE);
    fs.writeFileSync(script, SCRIPT);
    const db = path.join(prof.env.AGENT_TOWER_CHAT_HOME, 'fake-backend.json');
    const sessions = () => { try { return JSON.parse(fs.readFileSync(db, 'utf8')).sessions || {}; } catch (_) { return {}; } };
    const answers = () => ((sessions()[a.id] || {}).events || []).filter((e) => e && e.type === 'toolResult' && /^(Submitted|Not done|Unclear)/.test(String(e.content || ''))).map((e) => String(e.content));

    // A's model asks for a task that runs the script and wakes B.
    await a.send(`Use the schedule_create tool with ${JSON.stringify({ name: TASK, every_minutes: 60, command: LINE, prompt: NOTE, wake_when: 'always', to: `opencode:${b.id}` })}.`);
    const said = await until(() => { const l = answers(); return l.length ? l[0] : null; }, 70000, 300);
    const m = /\(id ([0-9a-f]{12})\)/.exec(String(said || ''));
    if (m) ids.push(m[1]);
    if (!check(!!m && /^Submitted: /.test(said), `${NAME}: A's request for a task that runs a script and wakes B is submitted`, said)) return;
    const id = m[1];

    // Approved from A's card.
    const clicked = await until(async () => {
      const page = await a.again(15000);
      const l = page ? await page.evaluate(cardsOnPage).catch(() => null) : null;
      const c = l ? l.find((x) => x.id === id) : null;
      if (!c || !c.approve || c.approve.disabled) return null;
      return page.evaluate((x) => { const e = [...document.querySelectorAll('#dock > .task-ask-wrap')].find((n) => n.dataset.id === x);
        const btn = e && e.querySelector('.task-ask-approve'); if (!btn || btn.disabled) return null; btn.click(); return true; }, id).catch(() => null);
    }, 45000, 500);
    check(!!clicked, `${NAME}: Approve on A's card can be pressed`, clicked);
    const active = await until(() => ((store.state(id) || {}).status === 'active' ? store.task(id) : null), 30000, 500);
    if (!check(!!active, `${NAME}: approved from the card, the task is active`, { task: store.task(id), state: store.state(id) })) return;

    // The script gains 60 lines; Run now finds it changed, and the task waits for the approval again.
    fs.writeFileSync(script, SCRIPT + MORE);
    const f = await k.again();
    const listed = f ? await k.until(f, (r) => !!k.row(r, id), 45000) : null;
    if (!check(!!listed, `${NAME}: the view lists the task`, listed || (f && await k.read(f)))) return;
    await k.act(f, id, 'run');
    const waits = await k.until(f, (r) => { const x = k.row(r, id); return !!x && x.status.startsWith('Waiting for your approval: ') && x.decide.length > 0; }, 60000);
    if (!check(!!waits, `${NAME}: the script changed, the task waits for the approval again`, waits ? k.row(waits, id) : await k.read(f))) return;

    // Approve… asks in the system's dialog: a picture of the whole screen.
    await k.toastsAway();
    await k.away();
    await k.act(f, id, 'approve');
    const own = await until(() => k.dialog(), 3000, 300);
    check(!own, `${NAME}: with window.dialogStyle "native", Approve… asks in the system's dialog and not in one of VS Code's own`, own);
    await sleep(DRAWN_MS);
    const display = process.platform === 'linux' ? await w.call('return process.env.DISPLAY || "";').catch(() => '') : '';
    const took = await shot('scheduled-command-again-native-00-screen', { screen: { display }, settle: 0, features: ['scheduled-commands'],
      expect: `The whole screen: VS Code's window and over it the system's own warning dialog (on macOS an alert, on Windows a task dialog, on Linux a GTK dialog) "Approve the scheduled task #1 "${TASK}" again? Its script changed.", `
        + 'its detail the warning that the conversation it wakes runs every tool without asking, "Runs, each part as given, through no shell:" and the first lines of the rest, then a line "… and <n> more lines"; '
        + 'its five buttons Approve, Show Changes, Show Script, Show Details and Cancel all on the screen, none of them cut off by its edge or under the Dock.' });
    check(!took || took.ok !== false, `${NAME}: a picture of the whole screen is taken`, took);
  } finally {
    for (const x of ids) store.drop(x);
    if (script) { try { fs.unlinkSync(script); } catch (_) { /* not written */ } }
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
