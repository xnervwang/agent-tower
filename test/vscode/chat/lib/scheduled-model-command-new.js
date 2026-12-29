// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-model-command-new of test/vscode/chat/run.js: a scheduled task that runs a command and wakes a new
 * conversation each time, asked for by a model, in a window of its own (lib/scheduled-kit.js) with
 * agentTower.chat.scheduledTasks on, on the run's fake backend, whose agent is OpenCode, with
 * agentTower.chat.opencode.askPermissions left off, as by default: OpenCode's new conversations then run every tool without
 * asking. The step writes a script in the window's folder (check.sh, or check.cmd on Windows); a conversation's model asks,
 * with the plugin's schedule_create tool, for a task that runs it every hour and wakes a new conversation in that folder
 * each time (`new_in`).
 *
 * - The request is submitted and waits for approval; the host keeps the new conversations as running every tool without
 *   asking, which the task does not refuse.
 * - The conversation's chat page shows its card, with the warning that the new conversations run every tool without
 *   asking first, what runs, each part as given, its result going to a new conversation in the folder each time, and the
 *   script whole; Approve on the card approves it, as the host's command view showed it, and the task is active, with the
 *   files' fingerprint.
 * - Run now runs the script, and its result starts a new conversation in the folder that gets its output.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { windowFor, storeOf, kit, EDITOR } = require('./scheduled-kit');
const { cardsOnPage } = require('./scheduled-model-command');
const { scheduledPrefix } = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'timer-line'));
const { WAKE_NEW_UNASKED_APPROVE } = require(path.join(__dirname, '..', '..', '..', '..', 'src', 'scheduled-tasks', 'view'));

const NAME = 'scheduled-model-command-new';
const TASK = 'Fresh check';
const NOTE = 'Say what the check found.';
const WIN = process.platform === 'win32';
const FILE = WIN ? 'fresh.cmd' : 'fresh.sh';
const LINE = `./${FILE} --since 1d`;
const SCRIPT = WIN ? '@echo off\r\necho fresh %~1 %~2\r\n' : '#!/bin/sh\necho "fresh $1 $2"\n';
const FEATURES = ['scheduled-commands'];

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until } = T;
  const prof = windowFor(T, 'sched-model-cmd-new');
  const store = storeOf(prof.base);
  let w = null, script = '';
  const ids = [];
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    const a = await k.conversation();
    if (!a) return;
    const cwd = await w.call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;');
    if (!check(!!cwd, `${NAME}: the window has a folder`, cwd)) return;
    const sw = await until(() => { const e = store.enabled(); return e && e.newConversations === true && e.commands === true ? e : null; }, 15000);
    if (!check(!!sw, `${NAME}: the window tells the host that tasks may run commands and start new conversations`, store.enabled())) return;
    script = path.join(cwd, FILE);
    fs.writeFileSync(script, SCRIPT);
    const real = fs.realpathSync.native(script);
    const sha = crypto.createHash('sha256').update(SCRIPT).digest('hex');

    const db = path.join(prof.env.AGENT_TOWER_CHAT_HOME, 'fake-backend.json');
    const sessions = () => { try { return JSON.parse(fs.readFileSync(db, 'utf8')).sessions || {}; } catch (_) { return {}; } };
    const answers = () => ((sessions()[a.id] || {}).events || []).filter((e) => e && e.type === 'toolResult' && /^(Submitted|Not done|Unclear)/.test(String(e.content || ''))).map((e) => String(e.content));
    const idle = () => until(async () => { const s = await a.state().catch(() => null); return s && s.status === 'idle' ? s : null; }, 30000, 300);

    // N1. The model asks.
    await a.send(`Use the schedule_create tool with ${JSON.stringify({ name: TASK, every_minutes: 60, command: LINE, prompt: NOTE, wake_when: 'always', new_in: cwd })}.`);
    const said = await until(() => { const l = answers(); return l.length ? l[0] : null; }, 70000, 300);
    await idle();
    const m = /\(id ([0-9a-f]{12})\)/.exec(String(said || ''));
    if (m) ids.push(m[1]);
    if (!check(!!m && /^Submitted: /.test(said), `${NAME}: the request for a task that runs a script and wakes a new conversation each time is submitted`, said)) return;
    const id = m[1];
    const task = store.task(id) || {};
    check(task.kind === 'command' && task.command && task.command.origin === 'model' && task.target && task.target.kind === 'new' && task.target.cwd === cwd && task.target.temporary !== true
      && Array.isArray(task.needs) && task.needs.includes('model-command') && task.needs.includes('wake-new') && task.approval && task.approval.state === 'pending'
      && JSON.stringify(task.permission) === JSON.stringify({ recorded: '', unasked: true }),
    `${NAME}: the host keeps it waiting for approval, its new conversations in the folder running every tool without asking, which it does not refuse`, task);

    // N2. The card, and Approve on it.
    const cardOf = async (want) => until(async () => {
      const page = await a.again(15000);
      const l = page ? await page.evaluate(cardsOnPage).catch(() => null) : null;
      const c = l ? l.find((x) => x.id === id) : null;
      return c && want(c) ? c : null;
    }, 45000, 500);
    const card = await cardOf((c) => c.argv.length > 0 && c.approve && !c.approve.disabled);
    check(!!card && card.warn === WAKE_NEW_UNASKED_APPROVE && card.argv.includes(real) && card.argv.slice(-2).join(' ') === '--since 1d'
      && card.facts['Its result goes to'] === `A new conversation in ${cwd} each time (OpenCode)` && card.facts['Allowed without asking'] === 'Every tool'
      && card.scripts.length === 1 && card.scripts[0].text === SCRIPT.replace(/\r\n/g, '\n'),
    `${NAME}: the card warns first that the new conversations run every tool without asking, and shows what runs, where its result goes and the script whole`, card);
    await k.toastsAway();
    await shot('scheduled-model-command-new-00-card', { on: w.page, features: FEATURES, part: EDITOR,
      expect: `An OpenCode chat tab; over its message box the card "Approve the scheduled task #1 "${TASK}"?", under its first line a box tinted with the theme's warning colour reading `
        + '"Its new conversations run every tool without asking: ...", the message, then When, Next runs, "Runs, each part as given" with the numbered parts, Folder, Time limit, Its files, '
        + '"Its result goes to: A new conversation in <the folder> each time (OpenCode)", Wakes it "every time", Runs with, Allowed without asking "Every tool", "Its script" over the script, the notes, '
        + 'and Approve (filled) and Reject. Nothing cut off or overlapping.' });
    const page = await a.again(15000);
    const clicked = page ? await page.evaluate((x) => { const c = [...document.querySelectorAll('#dock > .task-ask-wrap')].find((e) => e.dataset.id === x);
      const b = c && c.querySelector('.task-ask-approve'); if (!b || b.disabled) return false; b.click(); return true; }, id).catch(() => false) : false;
    check(clicked, `${NAME}: Approve on the card can be pressed`, card);
    const active = await until(() => ((store.state(id) || {}).status === 'active' ? store.task(id) : null), 30000, 500);
    const fp = (active && active.approval && active.approval.fingerprint) || [];
    check(!!active && active.approval.state === 'approved' && /^[0-9a-f]{64}$/.test(String(active.approval.command || '')) && fp.some((x) => x.real === real && x.sha256 === sha),
      `${NAME}: approved from the card as the host's command view showed it, the task is active with the files' fingerprint`, active ? active.approval : { task: store.task(id), state: store.state(id) });

    // N3. Run now: a new conversation in the folder gets the output.
    const f = await k.again();
    const listed = f ? await k.until(f, (r) => { const x = k.row(r, id); return !!x && !x.decide.length; }, 45000) : null;
    if (!check(!!listed, `${NAME}: the view lists the task, approved`, listed || (f && await k.read(f)))) return;
    await k.act(f, id, 'run');
    const ran = await until(() => { const r = store.runs(id).find((x) => x.outcome && x.outcome !== 'dispatched'); return r && r.wake && r.wake.state === 'sent' && r.wake.outcome ? r : null; }, 150000, 500);
    const made = ran ? String(ran.conversationKey || '').slice('opencode:'.length) : '';
    const all = sessions();
    const got = ((all[made] || {}).events || []).some((e) => e && e.type === 'userMessage' && String(e.text || '').replace(/\r\n/g, '\n').startsWith(scheduledPrefix(TASK)) && String(e.text || '').includes('fresh --since 1d'));
    check(!!ran && ran.outcome === 'done' && !!made && made !== a.id && (all[made] || {}).cwd === cwd && got,
      `${NAME}: Run now runs the script, and its result starts a new conversation in the folder that gets its output`, { run: ran || store.runs(id), made, cwd: (all[made] || {}).cwd, got });
    await a.close();
  } finally {
    for (const x of ids) store.drop(x);
    if (script) { try { fs.unlinkSync(script); } catch (_) { /* not written */ } }
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
