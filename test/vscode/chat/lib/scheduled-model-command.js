// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-model-command of test/vscode/chat/run.js: a scheduled task that runs a command, asked for by a model,
 * in a window of its own (lib/scheduled-kit.js) with agentTower.chat.scheduledTasks and scheduledCommands on, on the run's
 * fake backend, whose agent is OpenCode. The step writes a script in the window's folder (check.sh, or check.cmd on
 * Windows). Two conversations, B and then A, whose tab stays open. A's model asks, with the plugin's schedule_create tool
 * (which the fake backend plays as a call and answers with the plugin's own script, chat/test/vscode/fake-backend.js), for
 * a task that runs `./check.sh --since 1d` every hour and wakes B every time.
 *
 * - The request is submitted and waits for approval: the host keeps the command as the model's, needing a build that runs
 *   a model's command and wakes a conversation, and B as running every tool without asking (permission.unasked). It
 *   names no end (expires_in_days) and has none.
 * - A's chat page shows a card for it: the warning that B runs every tool without asking; what runs, each part as given,
 *   the program the script's #! names first (cmd.exe on Windows), then the script and its arguments; its folder, time
 *   limit and files; where its result goes; Expires Never; the script whole; the notes on what an approval holds;
 *   Approve live once those were read. Pictures of the card.
 * - Approve… in the view shows a warning's dialog naming the task, with the warning first, what runs and where its result
 *   goes, its words kept to a few lines (src/long-dialog.js) that end in no heading left over nothing, and the buttons
 *   Approve, Show Script and Show Details; Show Details opens the
 *   whole of it (its folder and files, the notes and `Expires: Never`) in an editor and the dialog comes back; Show Script
 *   opens the script whole in an editor, and the dialog comes back; Approve makes the task active, the host keeping the program by its real path, the files'
 *   fingerprint (the script by its SHA-256, the program as a file of the system) and the command's hash, and a copy of
 *   the script beside the task.
 * - Run now runs the script through no shell: the run ends done with its output, and B gets it under the task's line.
 * - The script changed, Run now runs nothing: the run is skipped as the script changed, and the task waits for the
 *   approval again, its row saying which file changed. A's page shows the card again, saying the script changed, with the
 *   lines that changed. Approve… shows the dialog asking again, with the buttons Show Script, Show Changes and Show
 *   Details, what changed right after its warning, and whose whole text says what changed; Show Changes opens the changed lines, and Approve makes it active again with the new script's fingerprint.
 *   Run now then runs the changed script, and B gets its new output.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { windowFor, storeOf, kit, PANEL, EDITOR } = require('./scheduled-kit');
const { widthTo } = require('./editor-room');
const { scheduledPrefix } = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'timer-line'));
const { WAKE_UNASKED_APPROVE } = require(path.join(__dirname, '..', '..', '..', '..', 'src', 'scheduled-tasks', 'view'));
const { NOTES } = require(path.join(__dirname, '..', '..', '..', '..', 'src', 'scheduled-tasks', 'approval'));

const NAME = 'scheduled-model-command';
const TASK = 'Build check';
const NOTE = 'Look at what the check found.';
const WIN = process.platform === 'win32';
const FILE = WIN ? 'check.cmd' : 'check.sh';
const LINE = `./${FILE} --since 1d`;
const SCRIPT = WIN ? '@echo off\r\necho checked %~1 %~2\r\n' : '#!/bin/sh\necho "checked $1 $2"\n';
const MORE = WIN ? 'echo and the logs\r\n' : 'echo "and the logs"\n';
const FEATURES = ['scheduled-commands'];
/* About a side bar's width, for the narrow picture. */
const NARROW = 300;

/* In a chat page: the cards over its message box of the tasks waiting for approval. */
function cardsOnPage() {
  return [...document.querySelectorAll('#dock > .task-ask-wrap')].map((c) => ({ id: c.dataset.id,
    title: (c.querySelector('.task-ask-title') || {}).textContent || '', warn: (c.querySelector('.task-ask-warn') || {}).textContent || '',
    facts: Object.fromEntries([...c.querySelectorAll('.task-ask-fact')].map((f) => [(f.querySelector('.task-ask-key') || {}).textContent || '', (f.querySelector('.task-ask-val') || {}).textContent || ''])),
    argv: [...c.querySelectorAll('.task-ask-argv li')].map((li) => li.textContent),
    files: [...c.querySelectorAll('.task-ask-files li')].map((li) => li.textContent),
    scripts: [...c.querySelectorAll('pre.task-ask-script')].map((p) => ({ changes: p.classList.contains('task-ask-changes'), text: p.textContent })),
    notes: [...c.querySelectorAll('.task-ask-note')].map((n) => n.textContent),
    approve: (() => { const b = c.querySelector('.task-ask-approve'); return b ? { disabled: b.disabled } : null; })() }));
}

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until } = T;
  const prof = windowFor(T, 'sched-model-cmd');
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
    const real = fs.realpathSync.native(script);
    const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');

    const db = path.join(prof.env.AGENT_TOWER_CHAT_HOME, 'fake-backend.json');
    const sessions = () => { try { return JSON.parse(fs.readFileSync(db, 'utf8')).sessions || {}; } catch (_) { return {}; } };
    const answers = () => ((sessions()[a.id] || {}).events || []).filter((e) => e && e.type === 'toolResult' && /^(Submitted|Not done|Unclear)/.test(String(e.content || ''))).map((e) => String(e.content));
    const idle = () => until(async () => { const s = await a.state().catch(() => null); return s && s.status === 'idle' ? s : null; }, 30000, 300);

    // C1. A's model asks.
    await a.send(`Use the schedule_create tool with ${JSON.stringify({ name: TASK, every_minutes: 60, command: LINE, prompt: NOTE, wake_when: 'always', to: `opencode:${b.id}` })}.`);
    const said = await until(() => { const l = answers(); return l.length ? l[0] : null; }, 70000, 300);
    await idle();
    const m = /\(id ([0-9a-f]{12})\)/.exec(String(said || ''));
    if (m) ids.push(m[1]);
    if (!check(!!m && /^Submitted: /.test(said), `${NAME}: A's request for a task that runs a script and wakes B is submitted`, said)) return;
    const id = m[1];
    const task = store.task(id) || {};
    check(task.kind === 'command' && task.command && task.command.origin === 'model' && task.command.line === LINE && [cwd, path.dirname(real)].includes(task.command.cwd)
      && task.target && task.target.kind === 'conversation' && task.target.key === `opencode:${b.id}` && task.wake && task.wake.when === 'always' && task.prompt === NOTE
      && Array.isArray(task.needs) && task.needs.includes('model-command') && task.needs.includes('wake-conversation') && task.approval && task.approval.state === 'pending'
      && task.createdBy && task.createdBy.key === `opencode:${a.id}`,
    `${NAME}: the host keeps the command as the model's, waking B every time, needing a build that runs a model's command, waiting for approval`, task);
    check(!!task.permission && task.permission.unasked === true, `${NAME}: B runs every tool without asking, which the task keeps`, task.permission);
    check(task.expiresAt === null, `${NAME}: asked for with no expires_in_days, the task has no end`, task.expiresAt);

    // C2. A's card.
    const program = WIN ? '' : fs.realpathSync.native('/bin/sh');
    const argvOk = (argv) => (WIN ? argv.length === 7 && /cmd\.exe$/i.test(argv[0]) && argv.slice(1, 4).join(' ') === '/d /s /c' && argv[4] === real && argv.slice(5).join(' ') === '--since 1d'
      : JSON.stringify(argv) === JSON.stringify([program, real, '--since', '1d']));
    const cardOf = async (want) => until(async () => {
      const page = await a.again(15000);
      const l = page ? await page.evaluate(cardsOnPage).catch(() => null) : null;
      const c = l ? l.find((x) => x.id === id) : null;
      return c && want(c) ? c : null;
    }, 45000, 500);
    const card = await cardOf((c) => c.argv.length > 0 && c.approve && !c.approve.disabled);
    check(!!card && card.warn === WAKE_UNASKED_APPROVE && argvOk(card.argv) && card.facts.Folder === task.command.cwd && card.facts['Time limit'] === '30 minutes'
      && card.files.some((f) => f.startsWith(`${real}: ${Buffer.byteLength(SCRIPT)} bytes`) && f.includes(`SHA-256 ${sha(SCRIPT).slice(0, 12)}`))
      && card.files.some((f) => f.endsWith(': a file of the system, kept by its path')) && card.facts['Wakes it'] === 'every time',
    `${NAME}: A's card warns that B runs every tool without asking, and shows what runs, each part as given, the program first, its folder, time limit and files`, card);
    check(!!card && card.scripts.length === 1 && !card.scripts[0].changes && card.scripts[0].text === SCRIPT.replace(/\r\n/g, '\n'),
      `${NAME}: and the script whole, its line ends as such`, card && card.scripts);
    check(!!card && card.notes.includes(NOTES.limits) && card.notes.includes(WIN ? NOTES.envWin : NOTES.env) && !!card.facts['Its result goes to'],
      `${NAME}: with the notes on what an approval holds, and where its result goes`, card && { notes: card.notes, to: card.facts['Its result goes to'] });
    check(!!card && card.facts.Expires === 'Never', `${NAME}: Expires on the card says Never`, card && card.facts.Expires);
    await k.toastsAway();
    await shot('scheduled-model-command-00-card', { on: w.page, features: FEATURES, part: EDITOR,
      expect: `An OpenCode chat tab; over its message box a card like a permission request: "Approve the scheduled task #1 "${TASK}"?", "This conversation's agent made it. It runs only once you approve it.", `
        + 'a box tinted with the theme\'s warning colour reading "The conversation it wakes runs every tool without asking: ...", the message in a box, then its facts: When, Next runs, '
        + `"Runs, each part as given" with a numbered list (${WIN ? 'cmd.exe, /d, /s, /c, the script' : 'the shell /bin/sh names, the script'}, --since, 1d) in a fixed font, Folder, Time limit 30 minutes, Its files with the script's size, time and hash and the program as a file of the system, `
        + 'Its result goes to with B\'s title, Wakes it "every time", then "Its script" over the whole script in a fixed font, the grey notes on what an approval holds, and Approve (filled) and Reject. '
        + 'Nothing cut off or overlapping; long paths wrap inside the card.' });
    const laid = await widthTo({ ...T, page: w.page, call: w.call }, () => a.f, NARROW);
    check(!!laid.width, `${NAME}: A's page is laid out about a side bar wide`, laid);
    await shot('scheduled-model-command-01-card-narrow', { on: w.page, features: FEATURES, part: EDITOR,
      expect: 'The same chat page about as narrow as a side bar, its card narrower: each part of what runs, the folder, the files and the notes wrap inside the card, the script\'s lines '
        + 'wrap or scroll inside its box; no words cut off, nothing running past the card\'s edge, Approve and Reject whole.' });
    await w.call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});

    // C3. Approve… in the view, with Show Script.
    const f = await k.again();
    const listed = f ? await k.until(f, (r) => { const x = k.row(r, id); return !!x && x.decide.length > 0; }, 45000) : null;
    if (!check(!!listed, `${NAME}: the view lists the task, waiting for approval`, listed || (f && await k.read(f)))) return;
    const label = `#${String((store.task(id) || {}).number || 1)} "${TASK}"`;
    const editor = () => w.call('const e = vscode.window.activeTextEditor; return e ? { uri: e.document.uri.toString(), text: e.document.getText() } : null;').catch(() => null);
    const shownDoc = (want) => until(async () => { const e = await editor(); return e && e.uri.startsWith('agent-tower-approval:') && want(e) ? e : null; }, 15000, 300);
    await k.act(f, id, 'approve');
    const d1 = await until(() => k.dialog(), 15000);
    const lines = d1 ? d1.detail.split('\n') : [];
    /* The dialog's buttons, Cancel left out, in no order: VS Code puts the first last on Linux. */
    const buttons = (d) => JSON.stringify(d.buttons.filter((x) => x !== 'Cancel').sort());
    check(!!d1 && d1.message === `Approve the scheduled task ${label}?` && buttons(d1) === '["Approve","Show Details","Show Script"]'
      && lines[0] === WAKE_UNASKED_APPROVE && lines.includes('Runs, each part as given, through no shell:') && /^… and \d+ more lines$/.test(lines[lines.length - 1]),
    `${NAME}: Approve… shows a dialog naming the task, the warning first and what runs, each part as given, kept to a few lines, with Approve, Show Script and Show Details`, d1);
    /* Kept to its first lines, it says where the result goes before the files, and its last line before the cut is no
       heading over nothing ("Its files:"). */
    check(!!d1 && lines.some((l) => l.startsWith('Its result goes to: ')) && !/:$/.test(lines[lines.length - 2] || ''),
      `${NAME}: and before its cut where the result goes, no heading left with nothing under it`, lines);
    if (d1) {
      await shot('scheduled-model-command-02-dialog', { on: w.page, features: FEATURES,
        expect: `A modal dialog over the window with a warning icon: "Approve the scheduled task ${label}?", then "The conversation it wakes runs every tool without asking: ...", `
          + '"Runs, each part as given, through no shell:" with the numbered parts in quotes, "In:" and the folder, "Its result goes to:" and B\'s title, then the next lines and a last line "… and <n> more lines"; '
          + 'the buttons Approve, Show Script, Show Details and Cancel. Nothing cut off, and no heading such as "Its files:" right over the last line.' });
      await k.pressDialog('Show Details');
    }
    const whole = await until(async () => { const e = await editor(); return e && e.uri.startsWith('agent-tower-content:') ? e : null; }, 15000, 300);
    const all = whole ? whole.text.split('\n') : [];
    check(!!whole && all.includes(`  4. ${JSON.stringify(WIN ? '/c' : '1d')}`) && all.includes(`  ${WIN ? 5 : 2}. "${real}"`) && all.includes(`In: ${task.command.cwd}`) && all.includes('Its files:') && all.some((l) => l.startsWith(`  ${real}: `))
      && all.includes(NOTES.limits) && all.includes('Message before the result:') && all.includes(NOTE) && all.includes('Expires: Never'),
    `${NAME}: Show Details opens the whole of it in an editor: each part as given, its folder, files and notes, that it never ends, and the message`, whole);
    const d1b = await until(async () => { const d = await k.dialog(); return d && d.message === `Approve the scheduled task ${label}?` ? d : null; }, 15000);
    check(!!d1b && !!d1 && d1b.detail === d1.detail, `${NAME}: and the same dialog comes back`, d1b);
    if (d1b) await k.pressDialog('Show Script');
    const doc = await shownDoc((e) => e.text.replace(/\r\n/g, '\n') === SCRIPT.replace(/\r\n/g, '\n'));
    /* What the dialog showed of it, which a Windows script's CR LF line ends leave free of escapes. */
    check(!!doc && !doc.text.includes('\\u000d'), `${NAME}: with no escapes for its line ends`, doc);
    check(!!doc, `${NAME}: Show Script opens the script whole in an editor`, await editor());
    const d2 = await until(async () => { const d = await k.dialog(); return d && d.message === `Approve the scheduled task ${label}?` ? d : null; }, 15000);
    check(!!d2, `${NAME}: and the dialog comes back`, await k.dialog());
    if (d2) await k.pressDialog('Approve');
    const approved = await k.until(f, (r) => { const x = k.row(r, id); return !!x && !x.decide.length && !!x.next; }, 30000);
    const kept = store.task(id) || {};
    const fp = (kept.approval && kept.approval.fingerprint) || [];
    const prog = (kept.command && kept.command.program) || {};
    check(!!approved && kept.approval.state === 'approved' && /^[0-9a-f]{64}$/.test(String(kept.approval.command || '')) && (store.state(id) || {}).status === 'active',
      `${NAME}: Approve makes the task active, the host keeping the approval with the command's hash`, { row: approved && k.row(approved, id), approval: kept.approval });
    check(prog.script === real && (WIN ? /cmd\.exe$/i.test(prog.interpreter || '') : prog.interpreter === program) && fp.some((x) => x.real === real && x.sha256 === sha(SCRIPT) && !x.exempt)
      && fp.some((x) => x.exempt === true && x.real === prog.interpreter),
    `${NAME}: the program is kept by its real path, and the files' fingerprint: the script by its SHA-256, the program as a file of the system`, { program: prog, fingerprint: fp });
    const copies = path.join(prof.base, 'schedules', 'tasks', `${id}.approved`);
    check(fs.existsSync(path.join(copies, 'meta.json')), `${NAME}: a copy of the files as approved is kept beside the task`, fs.existsSync(copies) ? fs.readdirSync(copies) : 'no folder');
    await w.call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;').catch(() => {});

    // C4. Run now: B gets the output.
    const gotIn = (sid, text) => ((sessions()[sid] || {}).events || []).some((e) => e && e.type === 'userMessage' && String(e.text || '').replace(/\r\n/g, '\n').startsWith(scheduledPrefix(TASK)) && String(e.text || '').includes(text));
    const ranOnce = async (n, test) => until(() => { const l = store.runs(id).filter((x) => x.outcome && x.outcome !== 'dispatched'); return l.length >= n && test(l[n - 1]) ? l[n - 1] : null; }, 120000, 500);
    await k.act(f, id, 'run');
    const r1 = await ranOnce(1, (r) => !!r.wake && r.wake.state === 'sent' && !!r.wake.outcome);
    check(!!r1 && r1.outcome === 'done' && r1.wake.payload.target === `opencode:${b.id}`, `${NAME}: Run now runs the script through no shell, and its result goes to B`, r1 || store.runs(id));
    check(gotIn(b.id, 'checked --since 1d') && !gotIn(a.id, 'checked'), `${NAME}: B gets its output under the task's line, and A nothing`, { b: gotIn(b.id, 'checked'), a: gotIn(a.id, 'checked') });

    // C5. The script changed: nothing runs, and the task waits for the approval again.
    fs.writeFileSync(script, SCRIPT + MORE);
    await k.act(f, id, 'run');
    const r2 = await ranOnce(2, () => true);
    check(!!r2 && r2.outcome === 'skipped' && String(r2.reason || '').startsWith('script-changed: ') && !r2.wake, `${NAME}: the script changed, Run now runs nothing: the run is skipped as the script changed`, r2 || store.runs(id));
    const waits = await k.until(f, (r) => { const x = k.row(r, id); return !!x && x.status.startsWith('Waiting for your approval: ') && x.decide.length > 0; }, 30000);
    const wrow = waits ? k.row(waits, id) : null;
    const st = store.state(id) || {}, again = (store.task(id) || {}).approval || {};
    check(!!wrow && wrow.status.includes(FILE) && st.status === 'pending' && String(st.pausedReason || '').startsWith('script-changed') && again.state === 'pending' && again.again === true,
      `${NAME}: the task waits for the approval again, its row saying which file changed`, { row: wrow, state: st, approval: again });
    await k.toastsAway();
    await k.away();
    await shot('scheduled-model-command-03-changed', { on: w.page, features: FEATURES, part: PANEL,
      expect: `The bottom panel on its Scheduled tasks tab: the task "${TASK}" with its terminal icon and "${LINE}", "→" B's title and ", every time", then in yellow `
        + `"Waiting for your approval: <the path of ${FILE}> changed…", and Approve… (filled) and Reject under it. Nothing cut off or overlapping.` });
    const card2 = await cardOf((c) => c.scripts.some((s) => s.changes) && c.approve && !c.approve.disabled);
    const plus = WIN ? '+ echo and the logs' : '+ echo "and the logs"';
    check(!!card2 && card2.title === `Approve the scheduled task ${label} again? Its script changed.` && card2.scripts.find((s) => s.changes).text.includes(plus)
      && card2.scripts.some((x) => !x.changes && x.text === (SCRIPT + MORE).replace(/\r\n/g, '\n')),
    `${NAME}: A's page shows the card again, saying the script changed, with the lines that changed and the new script whole`, card2);
    await w.call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    const f2 = (await k.again()) || f;
    await k.until(f2, (r) => { const x = k.row(r, id); return !!x && x.decide.length > 0; }, 30000);
    await k.act(f2, id, 'approve');
    const d3 = await until(() => k.dialog(), 15000);
    const lines3 = d3 ? d3.detail.split('\n') : [];
    check(!!d3 && d3.message === `Approve the scheduled task ${label} again? Its script changed.` && buttons(d3) === '["Approve","Show Changes","Show Details","Show Script"]'
      && lines3[0] === WAKE_UNASKED_APPROVE && /^… and \d+ more lines$/.test(lines3[lines3.length - 1]),
    `${NAME}: Approve… asks again, kept to a few lines, with the buttons Show Script, Show Changes and Show Details`, d3);
    /* What changed, which it asks about, comes right after the warning, within what the dialog keeps. */
    check(!!d3 && lines3[2] === 'Changed since you approved it:' && lines3.includes(`  ${plus}`),
      `${NAME}: and right after the warning what changed, with the line "${plus}"`, lines3);
    if (d3) {
      await shot('scheduled-model-command-04-again', { on: w.page, features: FEATURES,
        expect: `A modal dialog over the window with a warning icon: "Approve the scheduled task ${label} again? Its script changed.", the warning, then "Changed since you approved it:" with the script's path `
          + `and its changed lines, among them "${plus}", then the start of what runs and a last line "… and <n> more lines"; the buttons Approve, Show Script, Show Changes, Show Details and Cancel. Nothing cut off.` });
      await k.pressDialog('Show Details');
    }
    const whole3 = await until(async () => { const e = await editor(); return e && e.uri.startsWith('agent-tower-content:') && e.text.includes('Changed since you approved it:') ? e : null; }, 15000, 300);
    check(!!whole3 && whole3.text.split('\n').includes(`  ${plus}`), `${NAME}: and its whole text says what changed, with the line "${plus}"`, whole3);
    const d3b = await until(async () => { const d = await k.dialog(); return d && d.message.endsWith('again? Its script changed.') ? d : null; }, 15000);
    if (d3b) await k.pressDialog('Show Changes');
    const diff = await shownDoc((e) => e.text.includes(plus));
    check(!!diff, `${NAME}: Show Changes opens the lines that changed`, await editor());
    const d4 = await until(async () => { const d = await k.dialog(); return d && d.message.endsWith('again? Its script changed.') ? d : null; }, 15000);
    if (d4) await k.pressDialog('Approve');
    const back = await k.until(f2, (r) => { const x = k.row(r, id); return !!x && !x.decide.length && !!x.next; }, 30000);
    const fp2 = ((store.task(id) || {}).approval || {}).fingerprint || [];
    check(!!back && (store.state(id) || {}).status === 'active' && fp2.some((x) => x.real === real && x.sha256 === sha(SCRIPT + MORE)),
      `${NAME}: Approve makes it active again, with the changed script's fingerprint`, { row: back && k.row(back, id), fingerprint: fp2 });
    await w.call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;').catch(() => {});
    await k.act(f2, id, 'run');
    const r3 = await ranOnce(3, (r) => !!r.wake && r.wake.state === 'sent' && !!r.wake.outcome);
    check(!!r3 && r3.outcome === 'done' && gotIn(b.id, 'and the logs'), `${NAME}: Run now then runs the changed script, and B gets its new output`, r3 || store.runs(id));
    await a.close();
  } finally {
    for (const x of ids) store.drop(x);
    if (script) { try { fs.unlinkSync(script); } catch (_) { /* not written */ } }
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run, cardsOnPage };
