// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-command-run of test/vscode/chat/run.js: a scheduled task that runs a command, made through the form
 * and run from the Scheduled tasks view, in a window of its own (lib/scheduled-kit.js) with agentTower.chat.scheduledTasks
 * on and agentTower.chat.scheduledCommands at its default (on).
 *
 * - The form offers Type; Run a command shows Command, Folder, Time limit (30) and Wake (Don't wake a conversation,
 *   then, with no conversation of its own, the two choices of a new one under Each time) in place of Conversation and
 *   Prompt, with the two sentences on how it runs; a folder that is not
 *   there is not saved ("That folder does not exist."). Create makes a task of kind command that wakes nobody, its
 *   folder this window's.
 * - Its row shows the command and "wakes nobody"; Open Log is greyed out before it ran.
 * - agentTower.chat.scheduledCommands off: enabled.json says so, its rows are shown only (Show All Runs, Open Log and
 *   Delete stay), and the form has no Type; on again, they can be used again.
 * - Run now: the command runs in its folder with the window's environment, the task's name in AGENT_TOWER_TASK_NAME;
 *   its record ends done, exit code 0, with its output's last lines as its summary and a log of the bytes it wrote. The
 *   row says "Exit 0" and how long it ran; the run under the arrow says the same, its output's end in a fixed font, with
 *   Open Log, which opens the log in an editor.
 * - A second task whose command exits with 3: "Failed: exit code 3", in red.
 * - Show All Runs: the tab says the command it runs, and its run has Open Log.
 * - The view wide and about 260 pixels wide: nothing cut off or overlapping; pictures of both, of the form and of the
 *   history tab.
 */
const fs = require('fs');
const path = require('path');
const { windowFor, storeOf, kit, PANEL, EDITOR, FORM_LOOK } = require('./scheduled-kit');

const NAME = 'scheduled-command-run';
const OK_TASK = 'Build check';
const BAD_TASK = 'Lint check';
const WIN = process.platform === 'win32';
/* What each command prints: two lines, then the task's name as its environment gives it. */
const OK_LINE = WIN ? 'echo one& echo two& echo task %AGENT_TOWER_TASK_NAME%' : "printf 'one\\ntwo\\n'; echo \"task $AGENT_TOWER_TASK_NAME\"";
const BAD_LINE = WIN ? 'echo lint failed& exit /b 3' : 'echo lint failed; exit 3';
const FEATURES = ['scheduled-commands'];

/* In the history tab: its sub line and its runs. */
function readHistory() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  return { sub: text(document.querySelector('.sub')), runs: [...document.querySelectorAll('li.run')].map((x) => ({ what: text(x.querySelector('.what')), log: !!x.querySelector('a.open-log') })) };
}

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until, sleep } = T;
  const prof = windowFor(T, 'sched-cmd-run');
  const store = storeOf(prof.base);
  let w = null;
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    if (!check(!!await k.hostReady(), `${NAME}: the view reads the list from the background process`)) return;
    const cwd = await w.call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;');
    if (!check(!!cwd, `${NAME}: the window has a folder`, cwd)) return;

    // C1. The form.
    await k.exec('agentTower.newScheduledTask');
    const form = await k.form('New Scheduled Task');
    if (!check(!!form, `${NAME}: New Scheduled Task opens its form`, await k.tabs())) return;
    const first = await k.readForm(form);
    check(!!first && first.kinds.map((x) => `${x.value}:${x.checked}`).join() === 'prompt:true,command:false' && first.kind === 'prompt',
      `${NAME}: the form offers Type, Send a prompt chosen`, first);
    await k.fill(form, { kind: 'command' });
    const cmdForm = await until(async () => { const r = await k.readForm(form); return r && r.kind === 'command' ? r : null; }, 10000);
    check(!!cmdForm && cmdForm.shown.includes('Command') && cmdForm.shown.includes('Folder') && cmdForm.shown.includes('Time limit') && cmdForm.shown.includes('Wake')
      && !cmdForm.shown.includes('Conversation') && !cmdForm.shown.includes('Prompt') && cmdForm.timeout === '30' && cmdForm.wake.join() === "Don't wake a conversation,Start a new conversation,Start a new temporary conversation"
      && cmdForm.cwd === fs.realpathSync(cwd) && cmdForm.hints.some((h) => h.startsWith('Runs as you, with your permissions, in a shell')) && cmdForm.hints.some((h) => h.startsWith('While a VS Code window has its folder open')),
    `${NAME}: Run a command shows Command, Folder (this window's), Time limit (30) and Wake (Don't wake a conversation, then a new one each time) in place of Conversation and Prompt, with how it runs`, cmdForm);
    await k.fill(form, { name: OK_TASK, line: OK_LINE, cwd: path.join(cwd, 'not-there'), preset: 'daily', time: '06:00', tz: 'UTC', whenClosed: false });
    await form.click('#save');
    const refused = await until(async () => { const r = await k.readForm(form); return r && r.error ? r : null; }, 10000);
    check(!!refused && refused.error === 'That folder does not exist.', `${NAME}: a folder that is not there is not saved, and the form says so`, refused);
    await k.fill(form, { cwd });
    await form.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
    await sleep(200);
    const rough = await k.look(form, FORM_LOOK);
    check(rough.length === 0, `${NAME}: nothing of the form is cut off, overlaps or reaches past its edge`, rough);
    await shot('scheduled-command-run-00-form', { on: w.page, features: FEATURES, part: EDITOR,
      expect: 'The New Scheduled Task form in an editor tab: Name "Build check", Type with "Run a command" chosen, Command with the printf line in a fixed font and two grey sentences under it '
        + '(runs as you in a shell; where its environment comes from), Folder with this window\'s folder, Time limit 30 with "Time while the machine sleeps does not count.", Wake with '
        + '"Don\'t wake a conversation", then When, Time zone, the two boxes and Next runs. No Conversation or Prompt field. Nothing cut off or overlapping.' });
    const closed = await k.save(form, 'New Scheduled Task');
    const task = closed ? await until(() => store.named(OK_TASK), 15000) : null;
    check(!!task && task.kind === 'command' && task.target && task.target.kind === 'none' && task.command.line === OK_LINE && task.command.timeoutMinutes === 30
      && task.command.origin === 'user' && task.format === 2, `${NAME}: Create makes a task of kind command that wakes nobody, in format 2`, task || await k.readForm(form));
    if (!task) return;

    // C2. Its row.
    let f = await k.view();
    const listed = f ? await k.until(f, (r) => !!k.row(r, task.id), 30000) : null;
    const row0 = listed ? k.row(listed, task.id) : null;
    check(!!row0 && row0.cmd === OK_LINE && row0.target === 'wakes nobody' && row0.cmdTitle.startsWith(OK_LINE) && row0.cmdTitle.includes(`in ${task.command.cwd}`),
      `${NAME}: the row shows the command, its whole line and folder on hover, and that it wakes nobody`, row0);
    const over = await k.hovered(f, task.id);
    check(!!over && over.acts.map((b) => b.act).join() === 'run,pause,history,log,edit,remove' && over.acts.find((b) => b.act === 'log').disabled,
      `${NAME}: Run now, Pause, Show All Runs, Open Log (greyed out, no run yet), Edit and Delete`, over);

    // C3. Run now.
    await k.act(f, task.id, 'run');
    const ran = await until(() => store.runs(task.id).find((x) => x.outcome && x.outcome !== 'dispatched') || null, 90000, 500);
    const log = ran && ran.command && ran.command.log;
    const logText = log ? (() => { try { return fs.readFileSync(log, 'utf8'); } catch (_) { return ''; } })() : '';
    check(!!ran && ran.outcome === 'done' && ran.command.exitCode === 0 && /^window: /.test(ran.command.env) && /one\s+two\s+task Build check/.test(ran.summary)
      && /one\r?\ntwo\r?\ntask Build check/.test(logText), `${NAME}: Run now runs the command in its folder with the window's environment, the task's name in AGENT_TOWER_TASK_NAME; its record ends done, exit code 0, its output's end as its summary and the bytes in its log`,
    { ran, logText });
    const done = await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && x.last === 'Exit 0' && x.lastTone === 'ok' && /^(<1|\d+) s$/.test(x.took); }, 30000);
    check(!!done, `${NAME}: the row says Exit 0 in green and how long it ran`, done ? k.row(done, task.id) : k.row(await k.read(f), task.id));
    await k.toggle(f, task.id);
    const opened = await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && x.open && x.runs.length === 1; }, 15000);
    const run1 = opened ? k.row(opened, task.id).runs[0] : null;
    check(!!run1 && run1.what === 'Exit 0' && run1.mono && /task Build check/.test(run1.summary) && run1.log === ran.runId && /^(<1|\d+) s$/.test(run1.took),
      `${NAME}: the run under the arrow says Exit 0, how long it ran, its output's end in a fixed font, with Open Log`, run1);
    const tabsBefore = await k.tabs();
    await f.evaluate((id) => { const a = document.querySelector(`a.open-log[data-log="${id}"]`); if (a) a.click(); }, ran.runId).catch(() => {});
    const logTab = await until(async () => { const x = await k.tabs(); return x.find((l) => l === path.basename(log) && !tabsBefore.includes(l)) || null; }, 15000);
    const shownText = logTab ? await w.call('const e = vscode.window.activeTextEditor; return e ? e.document.getText() : "";').catch(() => '') : '';
    check(!!logTab && /task Build check/.test(shownText), `${NAME}: Open Log opens the run's log in an editor`, { tabs: await k.tabs(), shownText });

    // C4. A command that fails.
    const bad = await k.makeTask({ kind: 'command', name: BAD_TASK, line: BAD_LINE, cwd, preset: 'daily', time: '07:00', tz: 'UTC', whenClosed: false });
    if (!bad) return;
    f = (await k.view()) || f;
    await k.until(f, (r) => !!k.row(r, bad.id), 30000);
    await k.act(f, bad.id, 'run');
    const failed = await until(() => store.runs(bad.id).find((x) => x.outcome && x.outcome !== 'dispatched') || null, 90000, 500);
    check(!!failed && failed.outcome === 'failed' && failed.reason === 'exit: code 3' && failed.command.exitCode === 3, `${NAME}: a command that exits with 3 fails, its record says so`, failed);
    const red = await k.until(f, (r) => { const x = k.row(r, bad.id); return !!x && x.last === 'Failed: exit code 3' && x.lastTone === 'bad'; }, 30000);
    check(!!red, `${NAME}: its row says Failed: exit code 3, in red`, red ? k.row(red, bad.id) : k.row(await k.read(f), bad.id));

    // C5. The view, wide and narrow.
    await k.toastsAway();
    await k.away();
    const wide = await k.look(f);
    check(wide.length === 0, `${NAME}: nothing of the two rows and the run is cut off, overlaps or reaches past its edge`, wide);
    await shot('scheduled-command-run-01-view', { on: w.page, features: FEATURES, part: PANEL,
      expect: 'The bottom panel on its Scheduled tasks tab: under "ws" (this window) two tasks. "Build check": a terminal icon and its printf line, "→ wakes nobody", then "Exit 0" in green, "· <n> s" '
        + 'and how long ago; its arrow open on one run: its time, "Exit 0", "<n> s", the output\'s last lines "one two task Build check" in a fixed font and an Open Log link. "Lint check": its line, '
        + '"→ wakes nobody", "Failed: exit code 3" in red. Nothing cut off or overlapping.' });
    const narrowAt = await k.panelWidth(260);
    await k.toastsAway();
    await k.away();
    /* A name may be cut short there, as scheduled-run.js allows: its number stays whole. */
    const narrow = narrowAt ? (await k.look(f)).filter((x) => !x.startsWith('li.task .name ')) : ['the panel could not be made narrow'];
    check(narrow.length === 0, `${NAME}: in a view about 260 pixels wide (${narrowAt}) nothing but a long name is cut off, overlaps or reaches past its edge`, narrow);
    await k.toastsAway();
    await shot('scheduled-command-run-02-narrow', { on: w.page, features: FEATURES, part: PANEL,
      expect: 'The Scheduled tasks view about 260 pixels wide at the right of the editor: the two command tasks, their numbers whole and a name cut short with an ellipsis where it does not fit, each '
        + 'command cut short with an ellipsis on one line, the results and the open run wrapped inside the view. Nothing reaches past the edge or overlaps.' });
    await k.panelBottom();

    // C6. Show All Runs.
    f = (await k.view()) || f;
    await k.act(f, task.id, 'history');
    const hist = await until(async () => {
      for (const fr of w.page.frames()) {
        const r = await fr.evaluate(readHistory).catch(() => null);
        if (r && r.sub.startsWith('Runs ') && r.runs.length) return r;
      }
      return null;
    }, 30000);
    check(!!hist && hist.sub.startsWith(`Runs ${OK_LINE}.`) && hist.runs[0].what === 'Exit 0' && hist.runs[0].log,
      `${NAME}: Show All Runs says the command it runs, and its run has Open Log`, hist);
    await shot('scheduled-command-run-03-history', { on: w.page, features: FEATURES, part: EDITOR,
      expect: `The tab Runs of #1 "${OK_TASK}": its heading, a line "Runs <the printf line in a fixed font>. Every run of this task, newest first.", the pager, and one run: its time, "Exit 0", `
        + '"<n> s", the output\'s last lines in a fixed font and an Open Log link. Nothing cut off or overlapping.' });

    // C7. Command tasks turned off, then on again.
    await k.setting('agentTower.chat.scheduledCommands', false);
    const offFile = await until(() => { const e = store.enabled(); return e && e.commands === false ? e : null; }, 15000, 500);
    check(!!offFile, `${NAME}: turned off, agentTower.chat.scheduledCommands goes to enabled.json as commands false`, store.enabled());
    f = (await k.view()) || f;
    /* The host reads the switch at its next pass, at most 30 s on, and tells the windows then. */
    const ro = await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && x.ro === 'It runs a command, which runs only while agentTower.chat.scheduledCommands is on'; }, 75000);
    const roRow = ro ? await k.hovered(f, task.id) : null;
    /* What changes nothing stays: Show All Runs and Open Log; and Delete. */
    check(!!roRow && roRow.acts.filter((b) => !b.disabled).map((b) => b.act).sort().join() === 'history,log,remove',
      `${NAME}: its rows say they run only while the setting is on, and only Show All Runs, Open Log and Delete can be used`, roRow || k.row(await k.read(f), task.id));
    await k.exec('agentTower.newScheduledTask');
    const offForm = await k.form('New Scheduled Task');
    const offRead = offForm ? await k.readForm(offForm) : null;
    check(!!offRead && offRead.kinds.length === 0, `${NAME}: and the form has no Type`, offRead);
    await w.call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;').catch(() => {});
    await k.setting('agentTower.chat.scheduledCommands', true);
    f = (await k.view()) || f;
    const back = await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && !x.ro && x.acts.find((b) => b.act === 'run') && !x.acts.find((b) => b.act === 'run').disabled; }, 75000);
    check(!!back && (store.enabled() || {}).commands === true, `${NAME}: turned on again, the tasks can be used again`, { row: k.row(await k.read(f), task.id), enabled: store.enabled() });
    await sleep(200);
  } finally {
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
